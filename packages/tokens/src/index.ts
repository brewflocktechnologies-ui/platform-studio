/**
 * @ds/tokens public API (browser-safe, data-free).
 *
 * Runtime code treats design systems as data (`DesignSystem`) with open string
 * ids, so tenant systems loaded from the store work exactly like built-ins.
 * The built-in catalog (the Default system) is `@ds/tokens/catalog`, generated into
 * `dist/systems.json` by `pnpm --filter @ds/tokens build`. Tenant systems come from the store.
 */
import type { ColorMode } from './canonical';

export * from './canonical';
export * from './contrast';
export * from './derive';
export * from './system';

/** A user's mode choice: an explicit mode, or follow the OS (`prefers-color-scheme`). */
export type ColorModePreference = ColorMode | 'system';

export interface ColorModeMeta {
  id: ColorModePreference;
  label: string;
  description: string;
}

export const colorModeList: ColorModeMeta[] = [
  { id: 'light', label: 'Light', description: 'Always use light mode.' },
  { id: 'dark', label: 'Dark', description: 'Always use dark mode.' },
  { id: 'system', label: 'System', description: 'Follow the operating system setting.' },
];
export const colorModePreferences: ColorModePreference[] = colorModeList.map((m) => m.id);

// ---------------------------------------------------------------------------
// Presets (the Studio's "extends" bases). Ids are plain strings.
// ---------------------------------------------------------------------------

export interface PresetMeta {
  id: string;
  label: string;
  description: string;
  /** Which adapter produced the canonical values. */
  adapter: string;
}

export const presetList: PresetMeta[] = [
  { id: 'default', label: 'Default', description: 'Platform default theme, authored directly in canonical tokens.', adapter: 'identity' },
];
