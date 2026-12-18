/**
 * Colour parsing and conversion (culori). Accepts CSS hex, rgb[a](), hsl[a](),
 * oklch(), oklab() and named colours; everything is normalised to sRGB, with
 * out-of-gamut colours (wide oklch) mapped into sRGB along OKLCH chroma, as CSS
 * Color 4 recommends.
 */
import { formatHex, parse, toGamut } from 'culori';

export const allowedColorFunctions = ['rgb', 'rgba', 'hsl', 'hsla', 'oklch', 'oklab'] as const;

export interface Rgba {
  /** 0–255 integers. */
  r: number;
  g: number;
  b: number;
  /** 0–1. */
  alpha: number;
}

const toSrgb = toGamut('rgb', 'oklch');

/** Parses one CSS colour (already checked to be hex, a named colour or an allowed function). */
export function parseColor(text: string): Rgba | undefined {
  const parsed = parse(text);
  if (!parsed) return undefined;
  const hex = formatHex(toSrgb(parsed));
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return { r, g, b, alpha: parsed.alpha ?? 1 };
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();

/** `#RRGGBB` (alpha ignored). */
export const toHex = ({ r, g, b }: Rgba) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** Alpha-composites `top` over an opaque `bottom` (both sRGB), returning an opaque colour. */
export function compositeOver(top: Rgba, bottom: Rgba): Rgba {
  const mix = (a: number, b: number) => Math.round(a * top.alpha + b * (1 - top.alpha));
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), alpha: 1 };
}
