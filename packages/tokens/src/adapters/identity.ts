/** Identity adapter: for themes authored directly in canonical DTCG (the Default theme). */
import type { CanonicalTokenMap } from '../canonical';
import { completeCanonical, flattenDtcg, type DtcgTree } from './dtcg';

export function identityMap(source: DtcgTree): Record<string, string> {
  return Object.fromEntries(Object.entries(flattenDtcg(source)).map(([k, v]) => [k, String(v)]));
}

export function identityAdapter(source: DtcgTree): CanonicalTokenMap {
  return completeCanonical(identityMap(source), 'identity');
}
