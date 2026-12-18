/**
 * HCT tonal palettes (`@material/material-color-utilities`). Tone is CIE L*, so
 * WCAG contrast between two tones is (up to sRGB rounding) independent of hue and
 * chroma: picking tones by role is what makes generated modes pass the gate.
 */
import { Hct, TonalPalette, argbFromHex, hexFromArgb, type DynamicScheme } from '@material/material-color-utilities';

type SpecVersion = DynamicScheme['specVersion'];

/**
 * Pinned MCU spec version, recorded in every generated token's provenance.
 * 0.4.0 ships `'2021' | '2025'`; `'2025'` is the newest it offers.
 */
export const mcuSpecVersion: SpecVersion = '2025';

export interface HctColor {
  hue: number;
  chroma: number;
  tone: number;
}

export function hctOf(hex: string): HctColor {
  const { hue, chroma, tone } = Hct.fromInt(argbFromHex(hex));
  return { hue, chroma, tone };
}

/** The palette with `hex`'s hue and chroma. */
export const paletteOf = (hex: string) => TonalPalette.fromInt(argbFromHex(hex));

export const paletteFrom = (hue: number, chroma: number) => TonalPalette.fromHueAndChroma(hue, chroma);

/** `#RRGGBB` of `tone` on `palette`. */
export const toneHex = (palette: TonalPalette, tone: number) => hexFromArgb(palette.tone(tone)).toUpperCase();

/** Rounds for provenance records (stable, readable JSON). */
export const round2 = (n: number) => Math.round(n * 100) / 100;
