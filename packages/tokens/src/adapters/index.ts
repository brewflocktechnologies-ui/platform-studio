import type { CanonicalTokenMap } from '../canonical';
import type { DtcgTree } from './dtcg';
import { identityMap } from './identity';

export type Adapter = (source: DtcgTree) => CanonicalTokenMap;
/** The part of an adapter that maps vendor values; derivable tokens may be omitted. */
export type AdapterMap = (source: DtcgTree) => Record<string, string>;

/**
 * The one built-in theme source: Default, authored directly in canonical tokens.
 * `sources/default` holds `base.tokens.json` (mode-independent) plus `light.tokens.json` /
 * `dark.tokens.json`; the build merges base + mode, runs the adapter map once per mode, then
 * fills derivable gaps. Tenants are not sources: they are Studio data that `extends` Default.
 * A vendor adapter (Carbon, Primer…) would be added here, see ROADMAP.md.
 */
export const themeSources: { id: string; label: string; dir: string; map: AdapterMap }[] = [
  { id: 'default', label: 'Default', dir: 'sources/default', map: identityMap },
];

export { identityAdapter } from './identity';
export { identityMap };
export * from './dtcg';
