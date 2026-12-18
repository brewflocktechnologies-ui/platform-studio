/**
 * DTCG Format 2025.10 importer. Supported subset:
 *   - groups (nested objects), tokens (objects with `$value`), `$`-prefixed metadata ignored;
 *   - `$type` on a token or inherited from the nearest group that declares one;
 *   - aliases: a `$value` (or a member of a composite value) that is exactly `{group.token}`,
 *     resolved once per token (memoised) with cycle detection and depth / expansion caps;
 *     an alias without `$type` takes its target's;
 *   - value types color, dimension, duration, fontFamily, fontWeight, number, shadow and
 *     cubicBezier, as strings or as the 2025.10 structured objects (see dtcg-values.ts).
 * Not supported: `$extends` group inheritance, JSON-pointer `$ref` aliases, composite types
 * with no canonical slot (typography, border, transition, gradient, strokeStyle).
 *
 * Modes come from one document (or a list deep-merged in order) per mode, or from a
 * Resolver document (resolver.ts). Mapping: source paths that ARE canonical names map
 * directly; a user mapping `{ canonicalName: sourcePath }` replaces that.
 */
import { canonicalTokenNames, colorModes, type ColorMode } from '@ds/tokens';
import { isPrototypeKey, isTokenNode, mergeDtcg, type DtcgTree } from '@ds/tokens/adapters';
import { inputLimits } from '../limits';
import { canonicalTypes, errorMessage, isObject } from '../util';
import { dtcgValueToCss } from './dtcg-values';
import { emptyImport, unmappedOf, type ImportedMode, type ImportResult, type Issue } from './types';

/** A DTCG document: nested groups and tokens. */
export type DtcgDocument = { [key: string]: unknown };

/** One document, or several deep-merged in order (e.g. a base set then a mode set). */
export type DtcgModeSource = DtcgDocument | DtcgDocument[];

/** `{ canonical name: source token path }` */
export type TokenMapping = Record<string, string>;

interface RawToken {
  path: string;
  type?: string;
  value: unknown;
}

const ALIAS = /^\{([^{}]+)\}$/;

/** Flattens a document into `path → token`, applying `$type` inheritance. Depth is bounded by `checkDocuments`. */
function collectTokens(doc: DtcgDocument, errors: Issue[]): Map<string, RawToken> {
  const tokens = new Map<string, RawToken>();
  const walk = (node: DtcgDocument, path: string[], inherited: string | undefined) => {
    const groupType = typeof node.$type === 'string' ? node.$type : inherited;
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$')) continue;
      const childPath = [...path, key];
      if (/[{}.]/.test(key) || isPrototypeKey(key)) {
        errors.push({ token: childPath.join('.'), reason: 'DTCG names must not contain "{", "}" or "." or be a prototype key' });
        continue;
      }
      if (!isObject(child)) {
        errors.push({ token: childPath.join('.'), reason: 'expected a group or a token object' });
        continue;
      }
      if (isTokenNode(child)) {
        const type = typeof child.$type === 'string' ? child.$type : groupType;
        tokens.set(childPath.join('.'), { path: childPath.join('.'), type, value: child.$value });
      } else {
        walk(child, childPath, groupType);
      }
    }
  };
  walk(doc, [], undefined);
  return tokens;
}

interface Resolved {
  value: unknown;
  type?: string;
  /** Characters the value expands to (strings, keys, ~8 per number). */
  size: number;
}

/**
 * Resolves aliases (whole value, or members of a composite) for one document.
 * Each token is resolved once (memoised), so shared aliases cost linear time; a
 * chain longer than `aliasDepth`, a cycle, or an expansion beyond `expandedLength`
 * fails with a specific reason.
 */
function aliasResolver(tokens: Map<string, RawToken>) {
  const done = new Map<string, Resolved | Error>();
  const visiting: string[] = [];

  const resolveToken = (token: RawToken): Resolved => {
    const cached = done.get(token.path);
    if (cached instanceof Error) throw cached;
    if (cached) return cached;
    if (visiting.includes(token.path)) throw new Error(`alias cycle: ${[...visiting.slice(visiting.indexOf(token.path)), token.path].join(' → ')}`);
    if (visiting.length >= inputLimits.aliasDepth) throw new Error(`alias chain is deeper than ${inputLimits.aliasDepth}`);
    visiting.push(token.path);
    try {
      const inner = resolveValue(token.value);
      const resolved = { ...inner, type: token.type ?? inner.type };
      done.set(token.path, resolved);
      return resolved;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      done.set(token.path, error);
      throw error;
    } finally {
      visiting.pop();
    }
  };

  const resolveValue = (value: unknown): Resolved => {
    let result: Resolved;
    if (typeof value === 'string') {
      const alias = ALIAS.exec(value);
      if (!alias) result = { value, size: value.length };
      else {
        const target = tokens.get(alias[1]);
        if (!target) throw new Error(`alias {${alias[1]}} points at no token`);
        result = resolveToken(target);
      }
    } else if (Array.isArray(value)) {
      const items = value.map(resolveValue);
      result = { value: items.map((i) => i.value), size: items.reduce((n, i) => n + i.size, 0) };
    } else if (isObject(value)) {
      const entries = Object.entries(value).map(([k, v]) => [k, resolveValue(v)] as const);
      result = { value: Object.fromEntries(entries.map(([k, r]) => [k, r.value])), size: entries.reduce((n, [k, r]) => n + k.length + r.size, 0) };
    } else {
      result = { value, size: 8 };
    }
    if (result.size > inputLimits.expandedLength) throw new Error(`value expands beyond ${inputLimits.expandedLength} characters`);
    return result;
  };

  return (token: RawToken) => {
    const { value, type } = resolveToken(token);
    return { value, type };
  };
}

const asList = (source: DtcgModeSource) => (Array.isArray(source) ? source : [source]);

/** The (canonical name, source path) pairs to import: the mapping's valid entries, else every canonical token under its own name. */
function mappingPairs(mapping: TokenMapping | undefined, result: ImportResult): [string, string][] {
  if (!mapping) return canonicalTokenNames.map((n) => [n, n]);
  const known = new Set<string>(canonicalTokenNames);
  for (const name of Object.keys(mapping)) if (!known.has(name)) result.errors.push({ token: name, reason: 'mapping targets an unknown canonical token' });
  return Object.entries(mapping).filter((entry): entry is [string, string] => known.has(entry[0]) && typeof entry[1] === 'string');
}

/** Imports one mode's tokens by `pairs`, recording the source paths it used. */
function importMode(
  mode: ColorMode,
  tokens: Map<string, RawToken>,
  pairs: [string, string][],
  result: ImportResult,
  used: Set<string>,
): ImportedMode {
  const resolve = aliasResolver(tokens);
  const imported: ImportedMode = {};
  for (const [canonical, path] of pairs) {
    const token = tokens.get(path);
    if (!token) continue;
    used.add(path);
    try {
      const { value, type } = resolve(token);
      // A token without a declared type is read as the canonical slot's type.
      const css = dtcgValueToCss(type ?? canonicalTypes.get(canonical)!, value);
      if (css.ok) imported[canonical] = { value: css.css, source: path, ...(type ? { sourceType: type } : {}) };
      else result.errors.push({ token: path, mode, reason: css.reason });
    } catch (err) {
      result.errors.push({ token: path, mode, reason: errorMessage(err) });
    }
  }
  return imported;
}

/** Imports DTCG documents per mode. */
export function importDtcg(modes: Partial<Record<ColorMode, DtcgModeSource>>, mapping?: TokenMapping): ImportResult {
  const result = emptyImport();
  const pairs = mappingPairs(mapping, result);
  const seen: string[] = [];
  const used = new Set<string>();

  for (const mode of colorModes) {
    const source = modes[mode];
    if (!source) continue;
    const docErrors: Issue[] = [];
    const tokens = collectTokens(mergeDtcg(...(asList(source) as DtcgTree[])) as DtcgDocument, docErrors);
    result.errors.push(...docErrors.map((e) => ({ ...e, mode })));
    seen.push(...tokens.keys());
    result.modes[mode] = importMode(mode, tokens, pairs, result, used);
  }

  if (mapping) {
    for (const [canonical, path] of pairs) {
      if (!used.has(path)) result.errors.push({ token: canonical, value: path, reason: `mapping points at "${path}", which no mode defines` });
    }
  }
  result.unmapped = unmappedOf(seen, used);
  return result;
}
