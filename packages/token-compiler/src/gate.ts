/**
 * Contrast step of the publish gate: WCAG AA on every `contrastPairs` entry in every
 * mode (with the shared vendor-exception rule from `@ds/tokens`), plus, for each
 * failure, the nearest passing tone on the same HCT palette.
 */
import {
  colorModes,
  contrastRatio,
  evaluateContrast,
  type CanonicalTokenName,
  type ColorMode,
  type ContrastResult,
  type DesignSystem,
  type VendorTrust,
} from '@ds/tokens';
import { modeRecord } from '@ds/tokens/compile';
import { generateBrandStates } from './generate/generator';
import { hctOf, paletteFrom, round2, toneHex } from './generate/palette';

export interface Suggestion {
  mode: ColorMode;
  fg: CanonicalTokenName;
  bg: CanonicalTokenName;
  min: number;
  /** The failing ratio. */
  ratio: number;
  /** The token to change: the foreground, or the background when that is nearer. */
  token: CanonicalTokenName;
  current: string;
  suggested: string;
  /** Contrast after the change. */
  suggestedRatio: number;
  palette: { hue: number; chroma: number };
  tone: { from: number; to: number };
}

/** Nearest tone (by distance from `hex`'s own tone) on `hex`'s palette that reaches `min` against `other`. */
function nearestPassingTone(hex: string, other: string, min: number) {
  const { hue, chroma, tone } = hctOf(hex);
  const palette = paletteFrom(hue, chroma);
  const start = Math.round(tone);
  for (let distance = 0; distance <= 100; distance++) {
    for (const candidate of [start - distance, start + distance]) {
      if (candidate < 0 || candidate > 100) continue;
      const suggested = toneHex(palette, candidate);
      const ratio = contrastRatio(suggested, other);
      if (ratio >= min) return { suggested, ratio, distance, hue: round2(hue), chroma: round2(chroma), from: round2(tone), to: candidate };
    }
  }
  return undefined; // unreachable: tone 0 or 100 (black or white) clears 4.5:1 against any colour
}

/**
 * The nearest passing tone for a failing pair. By default the side that moves least
 * (the foreground on a tie); `side` forces one side.
 */
export function suggestFix(tokens: Record<CanonicalTokenName, string>, failure: ContrastResult, side?: 'fg' | 'bg'): Suggestion | undefined {
  const { mode, fg, bg, min, ratio } = failure;
  const options = [
    ...(side !== 'bg' ? [{ token: fg, fix: nearestPassingTone(tokens[fg], tokens[bg], min) }] : []),
    ...(side !== 'fg' ? [{ token: bg, fix: nearestPassingTone(tokens[bg], tokens[fg], min) }] : []),
  ].filter((o) => o.fix !== undefined);
  const best = options.reduce((a, b) => (b.fix!.distance < a.fix!.distance ? b : a), options[0]);
  if (!best) return undefined;
  const fix = best.fix!;
  return {
    mode,
    fg,
    bg,
    min,
    ratio,
    token: best.token,
    current: tokens[best.token],
    suggested: fix.suggested,
    suggestedRatio: fix.ratio,
    palette: { hue: fix.hue, chroma: fix.chroma },
    tone: { from: fix.from, to: fix.to },
  };
}

export interface ContrastGate {
  results: ContrastResult[];
  suggestions: Suggestion[];
  passed: boolean;
}

/** Runs the contrast gate. `trust` comes from trusted code only (see `VendorTrust`). */
export function contrastGate(system: DesignSystem, trust?: VendorTrust): ContrastGate {
  const results = colorModes.flatMap((mode) => evaluateContrast(system, mode, trust));
  const suggestions = results
    .filter((r) => !r.pass)
    .map((r) => suggestFix(system.tokens[r.mode], r))
    .filter((s): s is Suggestion => s !== undefined);
  return { results, suggestions, passed: results.every((r) => r.pass) };
}

/** A joint fix: values to apply together, and whether the patched system passes. */
export interface FixPlan {
  passed: boolean;
  /** Rounds of suggest → apply → re-gate it took (or ran before giving up). */
  rounds: number;
  /** Per mode, every token to change, with its new value. */
  patches: Record<ColorMode, Partial<Record<CanonicalTokenName, string>>>;
}

const MAX_FIX_ROUNDS = 10;
const FILL = 'color.brand.background';
const BRAND_STATES = ['color.brand.background-hover', 'color.brand.background-pressed'] as const;

const BRAND_FILLS = new Set<string>([FILL, ...BRAND_STATES]);

/** One suggestion per (mode, token) for the failures: the largest tone move wins, as it satisfies the stricter pair. */
function mergeSuggestions(current: DesignSystem, failures: ContrastResult[]): Suggestion[] {
  const merged = new Map<string, Suggestion>();
  const move = (x: Suggestion) => Math.abs(x.tone.to - x.tone.from);
  for (const failure of failures) {
    const s = suggestFix(current.tokens[failure.mode], failure, BRAND_FILLS.has(failure.bg) ? 'bg' : 'fg');
    if (!s) continue;
    const key = `${s.mode}|${s.token}`;
    const prev = merged.get(key);
    if (!prev || move(s) > move(prev)) merged.set(key, s);
  }
  return [...merged.values()];
}

/** Re-derives the brand hover/pressed states for a patched fill, unless the tenant authored them. */
function regenerateBrandStates(system: DesignSystem, current: DesignSystem, patches: FixPlan['patches'], fill: Suggestion): void {
  const origins = system.manifest.origins[fill.mode];
  const onBrand = patches[fill.mode]['color.foreground.on-brand'] ?? current.tokens[fill.mode]['color.foreground.on-brand'];
  const states = generateBrandStates(fill.suggested, onBrand);
  for (const name of BRAND_STATES) if (origins[name] !== 'authored') patches[fill.mode][name] = states[name]!.value;
}

/**
 * Suggestions are computed pair by pair, so applying them one at a time can break
 * another pair. This plans them jointly: per round, suggest a fix for every failure,
 * merge them per token (the largest tone move wins, as it satisfies the stricter pair),
 * apply them all, regenerate the brand hover/pressed states when the fill changes
 * (unless those are authored), and re-run the gate on the patched system, until it
 * passes or `MAX_FIX_ROUNDS`.
 *
 * To converge, the planner moves the foreground of every pair (a foreground can always
 * reach black or white), except on brand fills, where it moves the fill: on-brand text
 * stays put and the brand colour shifts tone on its own palette. Surfaces never move,
 * since one surface change would ripple through every pair on it.
 */
export function planFixes(system: DesignSystem, trust?: VendorTrust): FixPlan {
  const patches = modeRecord((): Partial<Record<CanonicalTokenName, string>> => ({}));
  let current = system;
  for (let round = 0; round < MAX_FIX_ROUNDS; round++) {
    const gate = contrastGate(current, trust);
    if (gate.passed) return { passed: true, rounds: round, patches };
    const merged = mergeSuggestions(current, gate.results.filter((r) => !r.pass));
    for (const s of merged) patches[s.mode][s.token] = s.suggested;
    for (const s of merged) if (s.token === FILL) regenerateBrandStates(system, current, patches, s);
    current = patched(system, patches);
  }
  return { passed: contrastGate(current, trust).passed, rounds: MAX_FIX_ROUNDS, patches };
}

/** `system` with `patches` applied; patched tokens count as authored (the tenant accepts them). */
function patched(system: DesignSystem, patches: FixPlan['patches']): DesignSystem {
  return {
    manifest: {
      ...system.manifest,
      origins: modeRecord((m) => ({ ...system.manifest.origins[m], ...Object.fromEntries(Object.keys(patches[m]).map((n) => [n, 'authored'])) })),
    },
    tokens: modeRecord((m) => ({ ...system.tokens[m], ...patches[m] }) as DesignSystem['tokens'][ColorMode]),
  };
}

