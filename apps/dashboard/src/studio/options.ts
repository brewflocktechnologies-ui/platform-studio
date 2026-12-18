/**
 * Choices the Studio offers, shared by the forms (client) and the server-side
 * validation, so both accept exactly the same values. Pure data.
 */
import type { Seed } from '@brewflocktechnologies-ui/design-tokens/compile';

/**
 * System font stacks: for the seed wizard's font family, and as the fallback
 * behind an uploaded web font. Fonts that ship with the OS need no licence or download.
 */
export const fontStacks = {
  system: { label: 'System UI', stack: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
  humanist: { label: 'Humanist sans', stack: 'Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", sans-serif' },
  geometric: { label: 'Geometric sans', stack: 'Avenir, Montserrat, Corbel, "URW Gothic", sans-serif' },
  serif: { label: 'Transitional serif', stack: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, serif' },
} as const;

export type FontStackId = keyof typeof fontStacks;
export const fontStackIds = Object.keys(fontStacks) as FontStackId[];

export const cornerOptions = {
  sharp: 'Sharp',
  rounded: 'Rounded',
  pill: 'Pill',
} as const satisfies Record<Seed['corner'], string>;

export const densityOptions = {
  compact: 'Compact',
  comfortable: 'Comfortable',
} as const satisfies Record<Seed['density'], string>;

/** `value` is an own key of `options` (never a prototype key). */
export const isOption = <T extends object>(options: T, value: unknown): value is keyof T & string =>
  typeof value === 'string' && Object.hasOwn(options, value);
