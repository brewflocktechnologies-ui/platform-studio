/**
 * Tone by role (proposal 001 §2.2), as data: which palette each canonical colour
 * is drawn from and its HCT tone in each mode.
 *   light: a strong brand fill (tone 40) on near-white neutral surfaces;
 *   dark:  lighter brand tones (80) for brand text and strokes, a fill that still
 *          holds white on-brand text (tone 40 ≈ 6.5:1), and dark neutral surfaces.
 * Tone gaps of gated pairs: text pairs are ≥ 55 tones apart (worst case danger text 40 on
 * its tint 95 ≈ 5.7:1) and stroke pairs ≥ 50 (stroke.accessible 50 on card 100 ≈ 4.5:1),
 * in both modes. HCT tone is CIE L*, so contrast depends only on tone (up to sRGB rounding
 * and gamut clipping) and these hold for any seed;
 * the 200-seed corpus test verifies it rather than this comment.
 */
import type { CanonicalTokenName, ColorMode } from '@ds/tokens';

export type PaletteRole = 'brand' | 'secondary' | 'neutral' | 'danger' | 'success' | 'warning';

export interface ColorRole {
  palette: PaletteRole;
  tone: Record<ColorMode, number>;
}

const role = (palette: PaletteRole, light: number, dark: number): ColorRole => ({ palette, tone: { light, dark } });

export const colorRoles: Partial<Record<CanonicalTokenName, ColorRole>> = {
  'color.brand.background': role('brand', 40, 40),
  'color.brand.background-hover': role('brand', 35, 35),
  'color.brand.background-pressed': role('brand', 30, 30),
  'color.brand.foreground': role('brand', 40, 80),
  'color.brand.stroke': role('brand', 40, 80),

  'color.foreground.1': role('neutral', 10, 90),
  'color.foreground.2': role('neutral', 30, 80),
  'color.foreground.3': role('neutral', 45, 65),
  'color.foreground.disabled': role('neutral', 70, 40),
  'color.foreground.on-brand': role('neutral', 100, 100),

  'color.background.1': role('neutral', 100, 10),
  'color.background.1-hover': role('neutral', 95, 17),
  'color.background.1-pressed': role('neutral', 90, 22),
  'color.background.2': role('neutral', 98, 12),
  'color.background.3': role('neutral', 95, 15),
  'color.background.disabled': role('neutral', 94, 17),
  'color.background.subtle-hover': role('brand', 95, 20),

  'color.surface.canvas': role('neutral', 96, 6),
  'color.surface.card': role('neutral', 100, 10),
  'color.surface.raised': role('neutral', 100, 12),

  'color.status.danger.foreground': role('danger', 40, 80),
  'color.status.danger.background': role('danger', 95, 20),
  'color.status.danger.border': role('danger', 50, 60),
  'color.status.success.foreground': role('success', 40, 80),
  'color.status.success.background': role('success', 95, 20),
  'color.status.success.border': role('success', 50, 60),
  'color.status.warning.foreground': role('warning', 40, 80),
  'color.status.warning.background': role('warning', 95, 20),
  'color.status.warning.border': role('warning', 50, 60),

  'color.stroke.1': role('neutral', 75, 35),
  'color.stroke.2': role('neutral', 90, 20),
  'color.stroke.accessible': role('neutral', 50, 60),
  'color.stroke.disabled': role('neutral', 90, 20),

  'color.focus.stroke-outer': role('secondary', 40, 80),
  'color.focus.stroke-inner': role('neutral', 100, 10),

  // Canonical 1.2.0: each matches the role of the token its derive rule aliases, so a
  // generated system looks the same as a derived one (the scrim is neutral tone 0, black).
  'color.brand.background-gradient-end': role('brand', 40, 40),
  'color.overlay.scrim': role('neutral', 0, 0),
  'color.status.info.foreground': role('brand', 40, 80),
  'color.status.info.background': role('neutral', 98, 12),
  'color.status.info.border': role('brand', 40, 80),
  'color.status.presence': role('success', 40, 80),
  'color.message.own.background': role('brand', 40, 40),
  'color.message.own.foreground': role('neutral', 100, 100),
  'color.message.other.background': role('neutral', 98, 12),
  'color.message.other.foreground': role('neutral', 10, 90),

  // Canonical 1.3.0: as above, the role of the token each one aliases.
  'color.brand.background-gradient-mid': role('brand', 40, 40),
  'color.brand.ring': role('brand', 40, 80),
};

/** Status hues when a seed names none (Material 3 error, and success/warning custom colours). */
export const statusSeeds: Record<'danger' | 'success' | 'warning', string> = {
  danger: '#BA1A1A',
  success: '#146C2E',
  warning: '#7D5700',
};

/** Neutral chroma when the seed names no neutral: a hint of the brand hue, as Material's neutral palette. */
export const NEUTRAL_CHROMA = 4;

/** Corner style → radius tokens (`radius.circular` stays with the base). */
export const cornerRadii: Record<'sharp' | 'rounded' | 'pill', Partial<Record<CanonicalTokenName, string>>> = {
  sharp: {
    'radius.small': '0px', 'radius.medium': '2px', 'radius.large': '2px', 'radius.xlarge': '4px',
    'radius.control': '2px', 'radius.input': '2px', 'radius.surface': '2px',
  },
  rounded: {
    'radius.small': '4px', 'radius.medium': '8px', 'radius.large': '12px', 'radius.xlarge': '16px',
    'radius.control': '8px', 'radius.input': '8px', 'radius.surface': '12px',
  },
  pill: {
    'radius.small': '8px', 'radius.medium': '12px', 'radius.large': '16px', 'radius.xlarge': '28px',
    'radius.control': '9999px', 'radius.input': '12px', 'radius.surface': '16px',
  },
};

/** Density → base unit (`size.unit`, Tailwind `--spacing`), spacing scale and control sizes. */
export const densities: Record<'compact' | 'comfortable', { unit: number; controlHeight: number; controlPaddingX: number }> = {
  compact: { unit: 4, controlHeight: 32, controlPaddingX: 12 },
  comfortable: { unit: 5, controlHeight: 40, controlPaddingX: 16 },
};

/** Spacing steps as multiples of the density unit, rounded to whole px. */
export const spacingSteps: Partial<Record<CanonicalTokenName, number>> = {
  'spacing.xxs': 0.5,
  'spacing.xs': 1,
  'spacing.s': 2,
  'spacing.m': 3,
  'spacing.l': 4,
  'spacing.xl': 5,
  'spacing.xxl': 6,
  'spacing.xxxl': 8,
};
