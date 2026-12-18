import type { ColorMode } from '@ds/tokens';

/** A specific problem with one token: which token, which value, and why. */
export interface Issue {
  /** Canonical name, source path (`brand.primary`, `--primary`) or input field (`seed.primary`). */
  token: string;
  value?: string;
  reason: string;
  mode?: ColorMode;
}

/** One imported value, still untrusted: the compiler sanitizes it against the canonical type. */
export interface ImportedToken {
  value: string | number;
  /** Where it came from in the source, for diagnostics. */
  source: string;
  /** The source's own declared type (DTCG `$type`), checked against the canonical type. */
  sourceType?: string;
}

/** Canonical name → imported value. */
export type ImportedMode = Record<string, ImportedToken>;

export interface ImportResult {
  /** A partial canonical map per mode the source provides. */
  modes: Partial<Record<ColorMode, ImportedMode>>;
  /** Source tokens with no canonical slot (sorted, unique). */
  unmapped: string[];
  errors: Issue[];
  warnings: Issue[];
}

export const emptyImport = (): ImportResult => ({ modes: {}, unmapped: [], errors: [], warnings: [] });

/** Keys of `seen` minus keys of `used`, sorted. */
export const unmappedOf = (seen: Iterable<string>, used: Set<string>) => [...new Set(seen)].filter((s) => !used.has(s)).sort((a, b) => Number(a > b) - Number(a < b));
