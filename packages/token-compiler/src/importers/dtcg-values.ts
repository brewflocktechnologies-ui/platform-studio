/**
 * DTCG 2025.10 structured `$value`s → CSS text, for the sanitizer to validate.
 * String values (the pre-2025 style our own sources use) pass through unchanged.
 */
import { isObject, own } from '../util';

type Result = { ok: true; css: string | number } | { ok: false; reason: string };

const ok = (css: string | number): Result => ({ ok: true, css });
const fail = (reason: string): Result => ({ ok: false, reason });

/** DTCG font-weight aliases (Format §8.4). */
const fontWeightNames: Record<string, number> = {
  thin: 100, hairline: 100,
  'extra-light': 200, 'ultra-light': 200,
  light: 300,
  normal: 400, regular: 400, book: 400,
  medium: 500,
  'semi-bold': 600, 'demi-bold': 600,
  bold: 700,
  'extra-bold': 800, 'ultra-bold': 800,
  black: 900, heavy: 900,
  'extra-black': 950, 'ultra-black': 950,
};

function alphaSuffix(alpha: unknown): string | undefined {
  if (alpha === undefined || alpha === 1) return '';
  return typeof alpha === 'number' ? ` / ${alpha}` : undefined;
}

function component(c: unknown, scale = 1): string | undefined {
  if (c === 'none') return 'none';
  return typeof c === 'number' ? String(c * scale) : undefined;
}

/** Colour spaces the allow-list can express (Color module §4). */
const colorSpaces: Record<string, (c: string[]) => string> = {
  srgb: ([r, g, b]) => `rgb(${r} ${g} ${b}`,
  hsl: ([h, s, l]) => `hsl(${h} ${s}% ${l}%`,
  oklch: ([l, c, h]) => `oklch(${l} ${c} ${h}`,
  oklab: ([l, a, b]) => `oklab(${l} ${a} ${b}`,
};

function colorToCss(value: unknown): Result {
  if (typeof value === 'string') return ok(value);
  if (!isObject(value)) return fail('colour must be a string or a DTCG colour object');
  const { colorSpace, components, alpha, hex } = value;
  const alphaText = alphaSuffix(alpha);
  if (alphaText === undefined) return fail('colour alpha must be a number');
  const toCss = typeof colorSpace === 'string' ? own(colorSpaces, colorSpace) : undefined;
  if (!toCss) {
    // Spaces we cannot express may still carry the spec's sRGB `hex` fallback.
    if (typeof hex === 'string' && alphaText === '') return ok(hex);
    return fail(`colour space "${String(colorSpace)}" is not supported (use srgb, hsl, oklch or oklab)`);
  }
  if (!Array.isArray(components) || components.length !== 3) return fail('colour needs three components');
  const parts = components.map((c) => component(c, colorSpace === 'srgb' ? 255 : 1));
  if (parts.includes(undefined)) return fail('colour components must be numbers or "none"');
  return ok(`${toCss(parts as string[])}${alphaText})`);
}

function measureToCss(value: unknown, what: string): Result {
  if (typeof value === 'string' || typeof value === 'number') return ok(value);
  if (isObject(value) && typeof value.value === 'number' && typeof value.unit === 'string') return ok(`${value.value}${value.unit}`);
  return fail(`${what} must be a string or { value, unit }`);
}

function fontFamilyToCss(value: unknown): Result {
  if (typeof value === 'string') return ok(value);
  if (!Array.isArray(value) || value.some((f) => typeof f !== 'string')) return fail('font family must be a string or an array of names');
  return ok(value.map((f: string) => (/^[A-Za-z-]+$/.test(f) ? f : `'${f}'`)).join(', '));
}

function shadowLayerToCss(layer: unknown): Result {
  if (!isObject(layer)) return fail('shadow must be a string, a shadow object or an array of them');
  const parts: string[] = layer.inset === true ? ['inset'] : [];
  for (const key of ['offsetX', 'offsetY', 'blur', 'spread'] as const) {
    if (layer[key] === undefined) continue;
    const length = measureToCss(layer[key], `shadow ${key}`);
    if (!length.ok) return length;
    parts.push(String(length.css));
  }
  const color = colorToCss(layer.color);
  if (!color.ok) return color;
  return ok([...parts, color.css].join(' '));
}

function shadowToCss(value: unknown): Result {
  if (typeof value === 'string') return ok(value);
  const layers = Array.isArray(value) ? value : [value];
  const css: string[] = [];
  for (const layer of layers) {
    const result = shadowLayerToCss(layer);
    if (!result.ok) return result;
    css.push(String(result.css));
  }
  return ok(css.join(', '));
}

function fontWeightToCss(value: unknown): Result {
  if (typeof value === 'number') return ok(value);
  if (typeof value === 'string') return ok(own(fontWeightNames, value) ?? value);
  return fail('font weight must be a number or a DTCG weight name');
}

function cubicBezierToCss(value: unknown): Result {
  if (typeof value === 'string') return ok(value);
  if (Array.isArray(value) && value.length === 4 && value.every((n) => typeof n === 'number')) {
    return ok(`cubic-bezier(${value.join(', ')})`);
  }
  return fail('cubic bezier must be an array of four numbers');
}

const converters: Record<string, (value: unknown) => Result> = {
  color: colorToCss,
  dimension: (v) => measureToCss(v, 'dimension'),
  duration: (v) => measureToCss(v, 'duration'),
  fontFamily: fontFamilyToCss,
  fontWeight: fontWeightToCss,
  number: (v) => (typeof v === 'number' || typeof v === 'string' ? ok(v) : fail('number must be a number')),
  shadow: shadowToCss,
  cubicBezier: cubicBezierToCss,
};

/** Converts a resolved DTCG value of `type` (the canonical type when the source declares none) to CSS text. */
export function dtcgValueToCss(type: string, value: unknown): Result {
  const convert = own(converters, type);
  if (!convert) return fail(`$type "${type}" is not supported`);
  return convert(value);
}
