/**
 * `@ds/tokens/catalog`: the built-in design systems (presets + fixture tenants),
 * from `dist/systems.json`. Kept out of the root entry so runtimes that load
 * systems from the store (dashboard, embeds) don't bundle every built-in.
 */
import type { CanonicalTokenMap, ColorMode } from './canonical';
import type { DesignSystem } from './system';
import { presetList } from './index';
import catalog from '../dist/systems.json';

/** Every built-in design system: the presets, then fixture tenants over each preset. */
export const builtInSystems = (catalog as unknown as { systems: DesignSystem[] }).systems;

export function findSystem(id: string, systems: DesignSystem[] = builtInSystems): DesignSystem | undefined {
  return systems.find((s) => s.manifest.id === id);
}

/** Preset token maps per mode (convenience view over `builtInSystems`). */
export const presetTokens: Record<string, Record<ColorMode, CanonicalTokenMap>> = Object.fromEntries(
  presetList.map((p) => [p.id, findSystem(p.id)!.tokens]),
);
