/**
 * A small CSS tokenizer (a subset of CSS Syntax Level 3, §4), shared by the
 * value sanitizer and the shadcn stylesheet importer.
 *
 * It never decodes escapes: a backslash becomes an `escape` token, so callers can
 * reject it rather than risk an escaped `url(` or `}` slipping through. Comments
 * and `url(` are tokens of their own for the same reason. Every token keeps its
 * exact source slice (`raw`) so callers can re-serialise validated input.
 */

export type CssToken =
  | { type: 'ident'; value: string; raw: string }
  | { type: 'function'; value: string; raw: string }
  | { type: 'at-keyword'; value: string; raw: string }
  | { type: 'hash'; value: string; raw: string }
  | { type: 'string'; value: string; raw: string }
  | { type: 'number'; value: number; raw: string }
  | { type: 'percentage'; value: number; raw: string }
  | { type: 'dimension'; value: number; unit: string; raw: string }
  | { type: 'url'; raw: string }
  | { type: 'comment'; raw: string }
  | { type: 'escape'; raw: string }
  | { type: 'whitespace'; raw: string }
  | { type: 'delim'; raw: string }
  | { type: ',' | ':' | ';' | '(' | ')' | '{' | '}' | '[' | ']'; raw: string };

const PUNCTUATION = new Set([',', ':', ';', '(', ')', '{', '}', '[', ']']);
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
const NAME_CHAR = /[A-Za-z0-9_\-\u0080-￿]/;
const NAME_START = /[A-Za-z_\u0080-￿]/;
const WHITESPACE = /^[ \t\n\r\f]+/;

/** True if `css[i…]` starts an identifier (`-`, `--`, or a name-start character). */
function startsIdent(css: string, i: number): boolean {
  const [a, b] = [css[i], css[i + 1]];
  if (a === '-') return b === '-' || (b !== undefined && NAME_START.test(b));
  return a !== undefined && NAME_START.test(a);
}

function readName(css: string, i: number): number {
  while (i < css.length && NAME_CHAR.test(css[i])) i++;
  return i;
}

/** A token and the index just past it. */
type Step = { token: CssToken; next: number };

function readWhitespace(rest: string, i: number): Step | undefined {
  const ws = WHITESPACE.exec(rest);
  return ws ? { token: { type: 'whitespace', raw: ws[0] }, next: i + ws[0].length } : undefined;
}

function readComment(css: string, i: number): Step | undefined {
  if (!css.startsWith('/*', i)) return undefined;
  const end = css.indexOf('*/', i + 2);
  const stop = end === -1 ? css.length : end + 2;
  return { token: { type: 'comment', raw: css.slice(i, stop) }, next: stop };
}

function readString(css: string, i: number): Step {
  const quote = css[i];
  let j = i + 1;
  while (j < css.length && css[j] !== quote && css[j] !== '\n' && css[j] !== '\\') j++;
  // Unterminated, multi-line or escaped strings are not part of the allowed subset.
  if (css[j] !== quote) return { token: { type: 'escape', raw: css.slice(i, j + 1) }, next: j + 1 };
  return { token: { type: 'string', value: css.slice(i + 1, j), raw: css.slice(i, j + 1) }, next: j + 1 };
}

function readNumeric(css: string, rest: string, i: number): Step | undefined {
  const num = NUMBER.exec(rest);
  if (!num || (css[i] === '-' && startsIdent(css, i))) return undefined;
  const numberText = num[0];
  const value = Number(numberText);
  const j = i + numberText.length;
  if (css[j] === '%') return { token: { type: 'percentage', value, raw: css.slice(i, j + 1) }, next: j + 1 };
  if (startsIdent(css, j)) {
    const end = readName(css, j);
    return { token: { type: 'dimension', value, unit: css.slice(j, end).toLowerCase(), raw: css.slice(i, end) }, next: end };
  }
  return { token: { type: 'number', value, raw: numberText }, next: j };
}

function readIdentLike(css: string, i: number): Step | undefined {
  if (!startsIdent(css, i)) return undefined;
  const end = readName(css, i);
  const name = css.slice(i, end);
  if (css[end] !== '(') return { token: { type: 'ident', value: name, raw: name }, next: end };
  if (name.toLowerCase() !== 'url') {
    return { token: { type: 'function', value: name.toLowerCase(), raw: css.slice(i, end + 1) }, next: end + 1 };
  }
  const close = css.indexOf(')', end);
  const stop = close === -1 ? css.length : close + 1;
  return { token: { type: 'url', raw: css.slice(i, stop) }, next: stop };
}

function readHashOrAt(css: string, i: number): Step | undefined {
  const c = css[i];
  if (c === '#' && i + 1 < css.length && NAME_CHAR.test(css[i + 1])) {
    const end = readName(css, i + 1);
    return { token: { type: 'hash', value: css.slice(i + 1, end), raw: css.slice(i, end) }, next: end };
  }
  if (c === '@' && startsIdent(css, i + 1)) {
    const end = readName(css, i + 1);
    return { token: { type: 'at-keyword', value: css.slice(i + 1, end).toLowerCase(), raw: css.slice(i, end) }, next: end };
  }
  return undefined;
}

/** The token starting at `i` (always one: anything unrecognised is a one-character delimiter). */
function readToken(css: string, i: number): Step {
  const rest = css.slice(i);
  const c = css[i];
  if (c === '\\') return { token: { type: 'escape', raw: css.slice(i, i + 2) }, next: i + 2 };
  if (c === '"' || c === "'") return readString(css, i);
  const step = readWhitespace(rest, i) ?? readComment(css, i) ?? readNumeric(css, rest, i) ?? readIdentLike(css, i) ?? readHashOrAt(css, i);
  if (step) return step;
  const token: CssToken = PUNCTUATION.has(c) ? ({ type: c, raw: c } as CssToken) : { type: 'delim', raw: c };
  return { token, next: i + 1 };
}

export function tokenize(css: string): CssToken[] {
  const tokens: CssToken[] = [];
  let i = 0;
  while (i < css.length) {
    const { token, next } = readToken(css, i);
    tokens.push(token);
    i = next;
  }
  return tokens;
}

/** Concatenates token sources back into text. */
export const serialize = (tokens: CssToken[]) => tokens.map((t) => t.raw).join('');

/** Drops whitespace tokens (callers that care about separation check it before). */
export const significant = (tokens: CssToken[]) => tokens.filter((t) => t.type !== 'whitespace');

/**
 * Splits a token list at top-level commas (commas inside a function are kept).
 * Returns the raw groups; `)` without a matching function is left for callers to reject.
 */
export function splitTopLevelCommas(tokens: CssToken[]): CssToken[][] {
  const groups: CssToken[][] = [[]];
  let depth = 0;
  for (const t of tokens) {
    if (t.type === 'function' || t.type === '(') depth++;
    if (t.type === ')') depth = Math.max(0, depth - 1);
    if (t.type === ',' && depth === 0) groups.push([]);
    else groups.at(-1)!.push(t);
  }
  return groups;
}
