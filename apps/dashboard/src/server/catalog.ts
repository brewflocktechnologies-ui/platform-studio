/** Built-in data the Studio compiles against (one definition each, for the app, the CLI and tests). */
import { canonicalTokenNames, presetList } from '@brewflocktechnologies-ui/design-tokens';
import { builtInSystems } from '@brewflocktechnologies-ui/design-tokens/catalog';

/** The presets a draft may extend (today only Default). */
export const presets = builtInSystems.filter((s) => presetList.some((p) => p.id === s.manifest.id));

export const canonicalNames: ReadonlySet<string> = new Set(canonicalTokenNames);

/** Built-in system ids by kind: presets (today only Default); nothing built in is a fixture any more. */
export const builtInKinds: ReadonlyMap<string, 'preset' | 'fixture'> = new Map(
  builtInSystems.map((s) => [s.manifest.id, 'preset'] as const),
);
