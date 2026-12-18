/**
 * Allow-list sanitizer: tenant values are parsed into typed values and re-serialised
 * by us (proposal 001 §3.3). Raw tenant CSS never reaches an artifact.
 *
 * Allowed, per type:
 *   color        hex, rgb[a](), hsl[a](), oklch(), oklab(), named → opaque `#RRGGBB`
 *   dimension    px lengths (or 0); rem/em/% are rejected (they resolve against the host page)
 *   number       a plain number
 *   fontWeight   a number from 1 to 1000
 *   fontFamily   quoted names from a safe character set, or unquoted identifiers
 *   shadow       [inset] 2–4 px lengths and one colour per layer, comma-separated
 *   duration     ms or s
 *   cubicBezier  cubic-bezier(x1, y1, x2, y2), x in [0, 1]
 * Numbers keep their validated decimal spelling, so canonical input round-trips byte for byte.
 *
 * Always rejected, whatever the type: url(), @import and other @-rules, expression(),
 * var() (references are resolved at import), escapes, comments, control and invisible
 * formatting characters, and the characters ; { } < >.
 */
import type { CanonicalType } from '@ds/tokens';
import { serialize, significant, splitTopLevelCommas, tokenize, type CssToken } from '../css/tokenizer';
import { own } from '../util';
import { allowedColorFunctions, parseColor, toHex, type Rgba } from './color';

export type ValueType = CanonicalType | 'duration' | 'cubicBezier';
export const valueTypes: readonly ValueType[] = ['color', 'dimension', 'fontFamily', 'fontWeight', 'number', 'shadow', 'duration', 'cubicBezier'];

export type Sanitized = { ok: true; value: string } | { ok: false; reason: string };

const MAX_LENGTH = 512;

/** Checked on the raw text before tokenizing, in order; the first match is the reason. */
const forbidden: [RegExp, (match: string) => string][] = [
  [/\p{Cc}/u, () => 'control characters are not allowed'],
  [/\p{Cf}/u, () => 'invisible formatting characters (bidi overrides, zero-width) are not allowed'],
  [/\p{Cs}/u, () => 'lone surrogate characters are not allowed'],
  [/\\/, () => String.raw`escapes (\) are not allowed`],
  [/\/\*|\*\//, () => 'comments are not allowed'],
  [/url\s*\(/i, () => 'url() is not allowed'],
  [/@import/i, () => '@import is not allowed'],
  [/@/, () => '@-rules are not allowed'],
  [/expression\s*\(/i, () => 'expression() is not allowed'],
  [/var\s*\(/i, () => 'var() is not allowed: references must resolve to canonical tokens at import'],
  [/[;{}<>]/, (c) => `the character "${c}" is not allowed`],
];

const ok = (value: string): Sanitized => ({ ok: true, value });
const fail = (reason: string): Sanitized => ({ ok: false, reason });

/** The checks every value passes before typed parsing; returns its tokens or why it was rejected. */
function precheck(raw: unknown): { tokens: CssToken[] } | { reason: string } {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { reason: 'number is not finite' };
    raw = String(raw);
  }
  if (typeof raw !== 'string') return { reason: `expected a string or number, got ${raw === null ? 'null' : typeof raw}` };
  if (raw.length > MAX_LENGTH) return { reason: `value is longer than ${MAX_LENGTH} characters` };
  for (const [pattern, reason] of forbidden) {
    const match = pattern.exec(raw);
    if (match) return { reason: reason(match[0]) };
  }
  const tokens = tokenize(raw.trim());
  if (tokens.length === 0) return { reason: 'value is empty' };
  const badNumber = tokens.find((t) => !isPlainNumber(t));
  if (badNumber) return { reason: `"${badNumber.raw}": numbers must be finite plain decimals (no exponent, no trailing dot)` };
  return { tokens };
}

const PLAIN_DECIMAL = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

/** Numeric tokens must be finite plain decimals; other tokens pass. */
function isPlainNumber(t: CssToken): boolean {
  if (t.type !== 'number' && t.type !== 'percentage' && t.type !== 'dimension') return true;
  let digits = t.raw;
  if (t.type === 'percentage') digits = t.raw.slice(0, -1);
  else if (t.type === 'dimension') digits = t.raw.slice(0, t.raw.length - t.unit.length);
  return PLAIN_DECIMAL.test(digits) && Number.isFinite(t.value);
}

/** Sanitizes one value as `type`: the normalised value, or the reason it was rejected. */
export function sanitizeValue(type: ValueType, raw: unknown): Sanitized {
  const checked = precheck(raw);
  return 'reason' in checked ? fail(checked.reason) : parsers[type](checked.tokens);
}

/** Parses one allow-listed colour, keeping its alpha (importers composite translucent colours). */
export function parseColorValue(raw: unknown): { ok: true; rgba: Rgba } | { ok: false; reason: string } {
  const checked = precheck(raw);
  if ('reason' in checked) return { ok: false, reason: checked.reason };
  const read = readSingleColor(checked.tokens);
  return 'reason' in read ? { ok: false, reason: read.reason } : { ok: true, rgba: read.rgba };
}

const parsers: Record<ValueType, (tokens: CssToken[]) => Sanitized> = {
  color: parseOpaqueColor,
  dimension: (tokens) => single(tokens, parseLength('dimension', { negative: false })),
  number: (tokens) => single(tokens, (t) => (t.type === 'number' ? ok(t.raw) : fail('expected a plain number'))),
  fontWeight: (tokens) =>
    single(tokens, (t) =>
      t.type === 'number' && t.value >= 1 && t.value <= 1000 ? ok(t.raw) : fail('font weight must be a number from 1 to 1000'),
    ),
  fontFamily: parseFontFamily,
  shadow: parseShadow,
  duration: (tokens) =>
    single(tokens, (t) =>
      t.type === 'dimension' && (t.unit === 'ms' || t.unit === 's') && t.value >= 0
        ? ok(t.raw.toLowerCase())
        : fail('duration must be a non-negative number of ms or s'),
    ),
  cubicBezier: parseCubicBezier,
};

function single(tokens: CssToken[], parse: (t: CssToken) => Sanitized): Sanitized {
  const parts = significant(tokens);
  if (parts.length !== 1) return fail(`expected a single value, got "${serialize(tokens)}"`);
  return parse(parts[0]);
}

const lengthUnitReason: Record<string, string> = {
  rem: 'only px lengths are allowed: rem resolves against the host page',
  em: 'only px lengths are allowed: em resolves against the host page',
};

/** `0` or `<n>px`, re-emitted with its source spelling. */
function parseLength(what: string, { negative }: { negative: boolean }) {
  return (t: CssToken): Sanitized => {
    if (t.type === 'number' && t.value === 0) return ok(t.raw);
    if (t.type === 'percentage') return fail('only px lengths are allowed: % resolves against the host page');
    if (t.type === 'number') return fail(`${what} needs a px unit`);
    if (t.type !== 'dimension') return fail(`expected a px length, got "${t.raw}"`);
    if (t.unit !== 'px') return fail(own(lengthUnitReason, t.unit) ?? `unsupported unit "${t.unit}" (only px is allowed)`);
    if (!negative && t.value < 0) return fail(`${what} must not be negative`);
    return ok(`${t.raw.slice(0, -2)}px`);
  };
}

// ---------------------------------------------------------------------------- colour

interface ParsedColor {
  rgba: Rgba;
  /** Source spelling of a plain-number alpha in rgb()/rgba(), kept so shadows round-trip. */
  alphaRaw?: string;
}

const ANGLE_UNITS = new Set(['deg', 'rad', 'grad', 'turn']);

/** True for the tokens a colour function may contain: numbers, percentages, angles, commas, `/` and `none`. */
function isColorArgument(a: CssToken): boolean {
  switch (a.type) {
    case 'number':
    case 'percentage':
    case ',':
      return true;
    case 'delim':
      return a.raw === '/';
    case 'ident':
      return a.value.toLowerCase() === 'none';
    case 'dimension':
      return ANGLE_UNITS.has(a.unit);
    default:
      return false;
  }
}

/** The source spelling of a plain-number alpha in an rgb()/rgba() call, if it has one. */
function plainAlpha(fn: string, args: CssToken[]): string | undefined {
  const last = args.at(-1);
  const alphaGiven = args.length > 1 && ['/', ','].includes(args.at(-2)!.raw) && last?.type === 'number';
  return fn.startsWith('rgb') && alphaGiven ? last.raw : undefined;
}

/** Reads one colour starting at `parts[i]` (significant tokens). */
function readColor(parts: CssToken[], i: number): { color: ParsedColor; end: number } | { reason: string } {
  const t = parts[i];
  if (t.type === 'hash') {
    if (!/^(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(t.value)) return { reason: `"${t.raw}" is not a hex colour` };
    return { color: { rgba: parseColor(t.raw)! }, end: i + 1 };
  }
  if (t.type === 'ident') {
    const rgba = parseColor(t.value.toLowerCase());
    return rgba ? { color: { rgba }, end: i + 1 } : { reason: `"${t.value}" is not a colour name` };
  }
  if (t.type !== 'function') return { reason: `expected a colour, got "${t.raw}"` };
  if (!(allowedColorFunctions as readonly string[]).includes(t.value)) return { reason: `${t.value}() is not an allowed colour function` };
  const close = parts.findIndex((p, j) => j > i && p.type === ')');
  if (close === -1) return { reason: `${t.value}() is not closed` };
  const args = parts.slice(i + 1, close);
  const unexpected = args.find((a) => !isColorArgument(a));
  if (unexpected) return { reason: `unexpected "${unexpected.raw}" in ${t.value}()` };
  const text = `${t.value}(${args.map((a) => a.raw).join(' ').replaceAll(' ,', ',')})`;
  const rgba = parseColor(text);
  if (!rgba) return { reason: `"${serialize(parts.slice(i, close + 1))}" is not a valid colour` };
  const alphaRaw = plainAlpha(t.value, args);
  return { color: { rgba, ...(alphaRaw ? { alphaRaw } : {}) }, end: close + 1 };
}

function readSingleColor(tokens: CssToken[]): { rgba: Rgba } | { reason: string } {
  const parts = significant(tokens);
  const read = readColor(parts, 0);
  if ('reason' in read) return read;
  if (read.end !== parts.length) return { reason: `unexpected "${serialize(parts.slice(read.end))}" after the colour` };
  return { rgba: read.color.rgba };
}

function parseOpaqueColor(tokens: CssToken[]): Sanitized {
  const read = readSingleColor(tokens);
  if ('reason' in read) return fail(read.reason);
  if (read.rgba.alpha < 1) return fail(`colour tokens must be opaque (alpha ${read.rgba.alpha})`);
  return ok(toHex(read.rgba));
}

/** Opaque colours as `#RRGGBB`; translucent ones as `rgba(r, g, b, a)`. */
function formatShadowColor({ rgba, alphaRaw }: ParsedColor): string {
  if (rgba.alpha >= 1) return toHex(rgba);
  const alpha = alphaRaw ?? String(Number(rgba.alpha.toFixed(3)));
  return `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${alpha})`;
}

// ---------------------------------------------------------------------------- shadow

type Layer = { css: string } | { reason: string };

interface ShadowLayerParts {
  inset: boolean;
  color?: string;
  lengths: string[];
}

/** Reads the part at `i` (inset, a length or the colour) into `layer`; returns the index after it. */
function readShadowPart(parts: CssToken[], i: number, layer: ShadowLayerParts): { end: number } | { reason: string } {
  const t = parts[i];
  if (t.type === 'ident' && t.value.toLowerCase() === 'inset') {
    if (layer.inset) return { reason: '"inset" given twice' };
    layer.inset = true;
    return { end: i + 1 };
  }
  if (t.type === 'number' || t.type === 'dimension' || t.type === 'percentage') {
    // Offsets and spread may be negative; the blur radius (third length) may not.
    const blur = layer.lengths.length === 2;
    const length = parseLength(blur ? 'shadow blur' : 'shadow length', { negative: !blur })(t);
    if (!length.ok) return { reason: length.reason };
    layer.lengths.push(length.value);
    return { end: i + 1 };
  }
  if (layer.color) return { reason: `shadow layer has more than one colour ("${t.raw}")` };
  const read = readColor(parts, i);
  if ('reason' in read) return read;
  layer.color = formatShadowColor(read.color);
  return { end: read.end };
}

function parseShadowLayer(parts: CssToken[]): Layer {
  const layer: ShadowLayerParts = { inset: false, lengths: [] };
  for (let i = 0; i < parts.length; ) {
    const step = readShadowPart(parts, i, layer);
    if ('reason' in step) return step;
    i = step.end;
  }
  const { inset, color, lengths } = layer;
  if (lengths.length < 2 || lengths.length > 4) return { reason: `shadow layer needs 2 to 4 lengths, got ${lengths.length}` };
  if (!color) return { reason: 'shadow layer needs an explicit colour' };
  return { css: [...(inset ? ['inset'] : []), ...lengths, color].join(' ') };
}

function parseShadow(tokens: CssToken[]): Sanitized {
  const layers: string[] = [];
  for (const group of splitTopLevelCommas(tokens)) {
    const parts = significant(group);
    if (parts.length === 0) return fail('empty shadow layer');
    const layer = parseShadowLayer(parts);
    if ('reason' in layer) return fail(layer.reason);
    layers.push(layer.css);
  }
  return ok(layers.join(', '));
}

// ---------------------------------------------------------------------------- fonts

const SAFE_QUOTED_FAMILY = /^[\p{L}\p{N} _.\-()&+]+$/u;
const CSS_WIDE_KEYWORDS = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer', 'default']);

function parseFontFamily(tokens: CssToken[]): Sanitized {
  const families: string[] = [];
  for (const group of splitTopLevelCommas(tokens)) {
    const parts = significant(group);
    if (parts.length === 0) return fail('empty font family name');
    if (parts.length === 1 && parts[0].type === 'string') {
      const name = parts[0].value.trim();
      if (!SAFE_QUOTED_FAMILY.test(name)) return fail(`font family "${parts[0].value}" contains characters outside the safe set`);
      families.push(`'${name}'`);
      continue;
    }
    const nonIdent = parts.find((p) => p.type !== 'ident');
    if (nonIdent) return fail(`unexpected "${nonIdent.raw}" in a font family (quote names that are not plain words)`);
    const words = parts.map((p) => p.raw);
    const keyword = words.find((w) => CSS_WIDE_KEYWORDS.has(w.toLowerCase()));
    if (keyword) return fail(`"${keyword}" is a CSS-wide keyword, not a font family`);
    families.push(words.join(' '));
  }
  return ok(families.join(', '));
}

// ---------------------------------------------------------------------------- easing

function parseCubicBezier(tokens: CssToken[]): Sanitized {
  const parts = significant(tokens);
  const [fn, ...rest] = parts;
  if (fn?.type !== 'function' || fn.value !== 'cubic-bezier' || rest.at(-1)?.type !== ')') {
    return fail('expected cubic-bezier(x1, y1, x2, y2)');
  }
  const args = splitTopLevelCommas(rest.slice(0, -1));
  const numbers = args.map((a) => (a.length === 1 && a[0].type === 'number' ? a[0] : undefined));
  if (numbers.length !== 4 || numbers.some((n) => !n)) return fail('cubic-bezier() needs four numbers');
  const [x1, , x2] = numbers.map((n) => n!.value);
  if ([x1, x2].some((x) => x < 0 || x > 1)) return fail('cubic-bezier() x values must be between 0 and 1');
  return ok(`cubic-bezier(${numbers.map((n) => n!.raw).join(', ')})`);
}
