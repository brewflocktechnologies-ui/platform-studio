/**
 * Resource limits for untrusted input. Checked before any importer runs, with an
 * iterative walk (no recursion, so 20k-deep nesting cannot blow the stack), and
 * during alias / var() resolution (depth and expanded size).
 */
import type { Issue } from './importers/types';

export const inputLimits = {
  /** Total characters of all strings and keys in the source. */
  bytes: 512 * 1024,
  /** DTCG tokens (`$value` nodes) or CSS custom-property declarations. */
  tokens: 2_000,
  /** Object/array nesting depth of any one document, or `{}` nesting in CSS. */
  depth: 32,
  /** Hops in one alias or var() chain. */
  aliasDepth: 32,
  /** Characters a resolved alias or var() value may expand to. */
  expandedLength: 512,
} as const;

const issue = (reason: string): Issue => ({ token: 'source', reason });

/** Characters a scalar counts for toward the byte limit. */
function scalarSize(node: unknown): number {
  if (typeof node === 'string') return node.length;
  return typeof node === 'number' || typeof node === 'boolean' ? 8 : 0;
}

/** Queues `node`'s children for the walk; returns the characters their keys add. */
function pushChildren(stack: { node: unknown; depth: number }[], node: object, depth: number): number {
  let keyBytes = 0;
  for (const [key, child] of Object.entries(node)) {
    keyBytes += key.length;
    stack.push({ node: child, depth: depth + 1 });
  }
  return keyBytes;
}

/** Checks JSON-like documents against the size, token-count and depth limits. */
export function checkDocuments(documents: unknown[]): Issue | undefined {
  let bytes = 0;
  let tokens = 0;
  const seen = new Set<object>();
  const stack: { node: unknown; depth: number }[] = documents.map((node) => ({ node, depth: 0 }));
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    bytes += scalarSize(node);
    if (bytes > inputLimits.bytes) return issue(`source is larger than ${inputLimits.bytes} characters`);
    if (typeof node !== 'object' || node === null) continue;
    if (depth > inputLimits.depth) return issue(`nesting is deeper than ${inputLimits.depth} levels`);
    if (seen.has(node)) continue;
    seen.add(node);
    if (!Array.isArray(node) && Object.hasOwn(node, '$value')) tokens++;
    bytes += pushChildren(stack, node, depth);
    if (tokens > inputLimits.tokens) return issue(`source has more than ${inputLimits.tokens} tokens`);
  }
  return undefined;
}

/** Checks a stylesheet against the size, declaration-count and `{}` depth limits. */
export function checkStylesheet(css: unknown): Issue | undefined {
  if (typeof css !== 'string') return issue('stylesheet must be a string');
  if (css.length > inputLimits.bytes) return issue(`stylesheet is larger than ${inputLimits.bytes} characters`);
  if ((css.match(/(?<![\w-])--[\w-]*\s*:/g)?.length ?? 0) > inputLimits.tokens) return issue(`stylesheet has more than ${inputLimits.tokens} declarations`);
  let depth = 0;
  for (const c of css) {
    if (c === '{' && ++depth > inputLimits.depth) return issue(`stylesheet nesting is deeper than ${inputLimits.depth} levels`);
    if (c === '}') depth = Math.max(0, depth - 1);
  }
  return undefined;
}
