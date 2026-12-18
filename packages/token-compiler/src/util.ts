/** Small helpers shared across the compiler (one definition each). */
import { canonicalTokens, type CanonicalType } from '@ds/tokens';

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `record[key]` only when `key` is the record's own property: tenant strings never reach a prototype. */
export const own = <T>(record: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** Canonical name → canonical type. */
export const canonicalTypes: ReadonlyMap<string, CanonicalType> = new Map(canonicalTokens.map((d) => [d.name, d.type]));

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
