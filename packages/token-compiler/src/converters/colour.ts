/**
 * Colour maths shared by every vendor converter (opaque sRGB, 0-255 channels, `#RRGGBB` strings).
 * Self-contained and extension-explicit on purpose: the converters also run as plain Node (the CLI), where
 * TypeScript is only stripped, never bundled.
 */

export const hex = (rgb: number[]): string => `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

export const parseHex = (h: string): number[] => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));

/** `t` of `b` over `a`: the opaque result of drawing `b` at opacity `t` over `a`. */
export const mix = (a: string, b: string, t: number): string => {
  const [pa, pb] = [parseHex(a), parseHex(b)];
  return hex(pa.map((c, i) => c * (1 - t) + pb[i]! * t));
};

export function luminance(h: string): number {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = parseHex(h) as [number, number, number];
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio of two `#RRGGBB` colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Hue in degrees (0-360) and saturation (0-1, HSV: chroma over the brightest channel) of a `#RRGGBB` colour. HSV, not HSL:
 * a near-white or near-black colour has almost no hue, and HSL would still call it fully saturated.
 */
export function hueSaturation(h: string): { hue: number; saturation: number } {
  const [r, g, b] = parseHex(h).map((c) => c / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return { hue: 0, saturation: 0 };
  const saturation = d / max;
  let raw: number;
  if (max === r) raw = ((g - b) / d) % 6;
  else raw = max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: (raw * 60 + 360) % 360, saturation };
}

/** Smallest angle between two hues, in degrees (0-180). */
export const hueDistance = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};
