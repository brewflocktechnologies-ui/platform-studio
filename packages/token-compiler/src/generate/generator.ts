/**
 * Mode generator. Four rules, each recording its provenance on every token it makes:
 *   seed-*           brand basics → every colour role in both modes, radius, density, font
 *   dark-from-light  each light colour → the dark-role tone on its own palette (shadows carry over);
 *   light-from-dark  and symmetrically for colours only the dark mode authors
 *   brand-state      an authored brand fill → hover/pressed one and two steps away from on-brand
 * The compiler only applies generated values to tokens that are not authored, so
 * regenerating never overwrites an authored value.
 */
import { canonicalTokens, colorModes, type CanonicalTokenName, type ColorMode, type GeneratorProvenance } from '@ds/tokens';
import type { Issue } from '../importers/types';
import { sanitizeValue } from '../values/sanitize';
import { hctOf, mcuSpecVersion, paletteFrom, paletteOf, round2, toneHex } from './palette';
import { colorRoles, cornerRadii, densities, NEUTRAL_CHROMA, spacingSteps, statusSeeds, type PaletteRole } from './roles';

export interface Seed {
  primary: string;
  secondary?: string;
  neutral?: string;
  fontFamily?: string;
  corner: keyof typeof cornerRadii;
  density: keyof typeof densities;
}

export interface GeneratedToken {
  value: string;
  provenance: GeneratorProvenance;
}

export type GeneratedMode = Partial<Record<CanonicalTokenName, GeneratedToken>>;

const generated = (value: string, rule: string, inputs: GeneratorProvenance['inputs']): GeneratedToken => ({
  value,
  provenance: { rule, inputs, mcuSpecVersion },
});

const roleEntries = Object.entries(colorRoles) as [CanonicalTokenName, NonNullable<(typeof colorRoles)[CanonicalTokenName]>][];
const shadowTokenNames = canonicalTokens.filter((d) => d.type === 'shadow').map((d) => d.name);

/** Brand basics → generated tokens for both modes, or the reasons the seed was rejected. */
export function generateFromSeed(seed: Seed): { modes: Record<ColorMode, GeneratedMode>; errors: Issue[] } {
  const errors: Issue[] = [];
  const color = (field: 'primary' | 'secondary' | 'neutral') => {
    const raw = seed[field];
    if (raw === undefined) return undefined;
    const sanitized = sanitizeValue('color', raw);
    if (!sanitized.ok) errors.push({ token: `seed.${field}`, value: String(raw), reason: sanitized.reason });
    return sanitized.ok ? sanitized.value : undefined;
  };
  const [primary, secondary, neutral] = [color('primary'), color('secondary'), color('neutral')];
  if (seed.primary === undefined) errors.push({ token: 'seed.primary', reason: 'a primary colour is required' });
  for (const [field, options] of [['corner', cornerRadii], ['density', densities]] as const) {
    if (!Object.hasOwn(options, seed[field])) {
      errors.push({ token: `seed.${field}`, value: String(seed[field]), reason: `use one of ${Object.keys(options).join(', ')}` });
    }
  }
  const font = seed.fontFamily === undefined ? undefined : sanitizeValue('fontFamily', seed.fontFamily);
  if (font && !font.ok) errors.push({ token: 'seed.fontFamily', value: String(seed.fontFamily), reason: font.reason });
  if (errors.length || !primary) return { modes: { light: {}, dark: {} }, errors };

  const brand = paletteOf(primary);
  const sources: Record<PaletteRole, { palette: ReturnType<typeof paletteOf>; source: string }> = {
    brand: { palette: brand, source: primary },
    secondary: { palette: secondary ? paletteOf(secondary) : brand, source: secondary ?? primary },
    neutral: {
      palette: neutral ? paletteOf(neutral) : paletteFrom(brand.hue, Math.min(NEUTRAL_CHROMA, brand.chroma)),
      source: neutral ?? primary,
    },
    danger: { palette: paletteOf(statusSeeds.danger), source: statusSeeds.danger },
    success: { palette: paletteOf(statusSeeds.success), source: statusSeeds.success },
    warning: { palette: paletteOf(statusSeeds.warning), source: statusSeeds.warning },
  };

  const shared: GeneratedMode = {};
  for (const [name, value] of Object.entries(cornerRadii[seed.corner])) {
    shared[name as CanonicalTokenName] = generated(value!, 'seed-corner', { corner: seed.corner });
  }
  const density = densities[seed.density];
  const px = (n: number) => `${Math.round(n)}px`;
  const densityToken = (value: string) => generated(value, 'seed-density', { density: seed.density, unit: density.unit });
  shared['size.unit'] = densityToken(px(density.unit));
  for (const [name, step] of Object.entries(spacingSteps)) shared[name as CanonicalTokenName] = densityToken(px(density.unit * step!));
  shared['size.control-height'] = densityToken(px(density.controlHeight));
  shared['size.input-height'] = densityToken(px(density.controlHeight));
  shared['spacing.control-padding-x'] = densityToken(px(density.controlPaddingX));
  if (font?.ok) shared['font.family.base'] = generated(font.value, 'seed-font', { fontFamily: font.value });

  const modes = Object.fromEntries(
    colorModes.map((mode) => {
      const tokens: GeneratedMode = { ...shared };
      for (const [name, role] of roleEntries) {
        const { palette, source } = sources[role.palette];
        const tone = role.tone[mode];
        tokens[name] = generated(toneHex(palette, tone), 'seed-role', {
          palette: role.palette,
          source,
          hue: round2(palette.hue),
          chroma: round2(palette.chroma),
          tone,
        });
      }
      return [mode, tokens];
    }),
  ) as Record<ColorMode, GeneratedMode>;
  return { modes, errors };
}

/**
 * Cross-mode generation: each colour of the `from` mode (hex) → the `to` mode's role tone
 * on the palette with the same hue and chroma. Shadows carry over unchanged: elevation
 * geometry does not depend on the mode. Rule id: `dark-from-light` or `light-from-dark`.
 */
export function generateModeFrom(to: ColorMode, from: Partial<Record<CanonicalTokenName, string>>): GeneratedMode {
  const source = to === 'dark' ? 'light' : 'dark';
  const rule = `${to}-from-${source}`;
  const out: GeneratedMode = {};
  for (const name of shadowTokenNames) {
    const value = from[name];
    if (value !== undefined) out[name] = generated(value, rule, { source: name, [source]: value });
  }
  for (const [name, role] of roleEntries) {
    const hex = from[name];
    if (hex === undefined) continue;
    const { hue, chroma } = hctOf(hex);
    const tone = role.tone[to];
    out[name] = generated(toneHex(paletteFrom(hue, chroma), tone), rule, {
      source: name,
      [source]: hex,
      hue: round2(hue),
      chroma: round2(chroma),
      tone,
    });
  }
  return out;
}


/** Hover and pressed steps (in tones) from the brand fill, away from the on-brand text. */
export const BRAND_STATE_STEPS = { 'color.brand.background-hover': 5, 'color.brand.background-pressed': 10 } as const;

/** An authored brand fill → hover/pressed on its palette, stepping away from `onBrand` so text contrast only grows. */
export function generateBrandStates(fill: string, onBrand: string): GeneratedMode {
  const { hue, chroma, tone } = hctOf(fill);
  const direction = hctOf(onBrand).tone > tone ? -1 : 1;
  const palette = paletteFrom(hue, chroma);
  const states: GeneratedMode = {};
  for (const [name, step] of Object.entries(BRAND_STATE_STEPS)) {
    const stateTone = Math.min(100, Math.max(0, round2(tone + direction * step)));
    states[name as CanonicalTokenName] = generated(toneHex(palette, stateTone), 'brand-state', {
      source: 'color.brand.background',
      fill,
      hue: round2(hue),
      chroma: round2(chroma),
      tone: stateTone,
    });
  }
  return states;
}
