/** WCAG 2.x contrast helpers and the contrast gate, shared by tests, the token compiler and the lab. */
import type { CanonicalTokenName, ColorMode } from './canonical';
import type { DesignSystem } from './system';

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * Parses an opaque sRGB hex colour (#RGB or #RRGGBB) into 0–255 channels.
 * Contrast is only defined for opaque sRGB, so anything else (alpha, oklch(),
 * named colours) fails with a message saying what to do: normalise it first,
 * as the token compiler does at import.
 */
export function parseOpaqueHex(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) {
    const why = /^[0-9a-fA-F]{4}$|^[0-9a-fA-F]{8}$/.test(h) ? 'it has an alpha channel' : 'it is not a hex colour';
    throw new Error(`contrast needs an opaque sRGB hex colour (#RGB or #RRGGBB), got "${hex}": ${why}. Normalise it first.`);
  }
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** Relative luminance of a #RGB / #RRGGBB colour. */
export function luminance(hex: string): number {
  const [r, g, b] = parseOpaqueHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two hex colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export interface ContrastPair {
  fg: CanonicalTokenName;
  bg: CanonicalTokenName;
  /** WCAG AA minimum: 4.5 for text, 3 for UI strokes and indicators. */
  min: number;
}

/** Foreground/background pairs the components actually render, with the minimum ratio each must meet. */
export const contrastPairs: readonly ContrastPair[] = [
  { fg: 'color.foreground.1', bg: 'color.surface.canvas', min: 4.5 },
  { fg: 'color.foreground.1', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.foreground.2', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.foreground.2', bg: 'color.surface.canvas', min: 4.5 },
  // Hint, helper and placeholder text (Input hint/placeholder use foreground.3).
  { fg: 'color.foreground.3', bg: 'color.surface.canvas', min: 4.5 },
  { fg: 'color.foreground.3', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.foreground.3', bg: 'color.background.1', min: 4.5 },
  { fg: 'color.foreground.1', bg: 'color.background.1', min: 4.5 },
  { fg: 'color.foreground.on-brand', bg: 'color.brand.background', min: 4.5 },
  { fg: 'color.foreground.on-brand', bg: 'color.brand.background-hover', min: 4.5 },
  { fg: 'color.foreground.on-brand', bg: 'color.brand.background-pressed', min: 4.5 },
  { fg: 'color.brand.foreground', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.status.danger.foreground', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.status.danger.foreground', bg: 'color.status.danger.background', min: 4.5 },
  { fg: 'color.status.success.foreground', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.status.warning.foreground', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.brand.stroke', bg: 'color.background.1', min: 3 },
  { fg: 'color.stroke.accessible', bg: 'color.surface.card', min: 3 },
  { fg: 'color.focus.stroke-outer', bg: 'color.surface.canvas', min: 3 },
  // Added in canonical 1.2.0: chat bubbles, gradients, info status and presence.
  { fg: 'color.foreground.on-brand', bg: 'color.brand.background-gradient-end', min: 4.5 },
  { fg: 'color.message.own.foreground', bg: 'color.message.own.background', min: 4.5 },
  { fg: 'color.message.other.foreground', bg: 'color.message.other.background', min: 4.5 },
  { fg: 'color.status.info.foreground', bg: 'color.surface.card', min: 4.5 },
  { fg: 'color.status.info.foreground', bg: 'color.status.info.background', min: 4.5 },
  { fg: 'color.status.presence', bg: 'color.surface.card', min: 3 },
  // Added in canonical 1.3.0: the gradient's middle stop and the launcher ring (a UI stroke on the page).
  { fg: 'color.foreground.on-brand', bg: 'color.brand.background-gradient-mid', min: 4.5 },
  { fg: 'color.brand.ring', bg: 'color.surface.canvas', min: 3 },
];

/**
 * A known shortfall inherited verbatim from a vendor's official palette. We keep
 * vendor fidelity rather than silently altering values; each entry is a documented,
 * reviewable exception with its measured ratio.
 */
export interface VendorContrastException extends ContrastPair {
  preset: string;
  mode: ColorMode;
  /** Measured ratio. A value that regresses below it still fails. */
  ratio: number;
  reason: string;
}

/** Empty: Default, the only preset, passes every pair. The mechanism stays for a future vendor preset. */
export const vendorContrastExceptions: readonly VendorContrastException[] = [];

export interface ContrastResult extends ContrastPair {
  mode: ColorMode;
  ratio: number;
  pass: boolean;
  /** Set when the pair only passes through a vendor exception. */
  exception?: VendorContrastException;
}

/**
 * Who may claim a preset's vendor exceptions. Never derived from a manifest (ids and
 * manifests are tenant-controllable data); supplied by trusted code only:
 *   `preset`   the system IS that preset, compiled from the repo's vendor sources (static build);
 *   `extends`  the system extends that preset: exceptions cover a pair only while BOTH of its
 *              tokens still have origin `base` (unmodified preset values).
 * Without a trust, no exception applies.
 */
export type VendorTrust = { kind: 'preset'; preset: string } | { kind: 'extends'; preset: string };

/** The vendor exception covering a failing pair, if any. Any regression below the documented ratio still fails. */
function coveringException(system: DesignSystem, mode: ColorMode, pair: ContrastPair, ratio: number, trust: VendorTrust | undefined) {
  if (!trust) return undefined;
  const unmodified = trust.kind === 'preset' || [pair.fg, pair.bg].every((n) => system.manifest.origins[mode][n] === 'base');
  if (!unmodified) return undefined;
  return vendorContrastExceptions.find(
    (e) => e.preset === trust.preset && e.mode === mode && e.fg === pair.fg && e.bg === pair.bg && ratio >= e.ratio - 0.01,
  );
}

/** Evaluates every contrast pair of one mode of a design system. */
export function evaluateContrast(system: DesignSystem, mode: ColorMode, trust?: VendorTrust): ContrastResult[] {
  const tokens = system.tokens[mode];
  return contrastPairs.map((pair) => {
    const ratio = contrastRatio(tokens[pair.fg], tokens[pair.bg]);
    const exception = ratio < pair.min ? coveringException(system, mode, pair, ratio, trust) : undefined;
    return { ...pair, mode, ratio, pass: ratio >= pair.min || exception !== undefined, ...(exception ? { exception } : {}) };
  });
}

/** The manifest's contrast summary for one mode: ratios rounded to 2 dp so output is byte-stable. */
export function summarizeContrast(results: readonly ContrastResult[]): ContrastSummary {
  const brief = (r: ContrastResult) => ({ fg: r.fg, bg: r.bg, min: r.min, ratio: Math.round(r.ratio * 100) / 100 });
  return {
    checked: results.length,
    failures: results.filter((r) => !r.pass).map(brief),
    exceptions: results.filter((r) => r.exception).map(brief),
  };
}

export interface ContrastSummary {
  checked: number;
  failures: { fg: CanonicalTokenName; bg: CanonicalTokenName; min: number; ratio: number }[];
  /** Pairs below the minimum that pass only through a vendor exception. */
  exceptions: { fg: CanonicalTokenName; bg: CanonicalTokenName; min: number; ratio: number }[];
}
