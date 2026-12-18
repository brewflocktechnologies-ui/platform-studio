/**
 * Vendor export converters: a zip (or folder) of a design tool's tokens in, the platform's canonical
 * `light.tokens.json` / `dark.tokens.json` out. One engine (`rules.ts`), one rule table per vendor
 * (`rulesets/`), one registry (here). Adding a vendor means writing a rule table and registering it.
 */
import type { ExportReader } from './archive.ts';
import { convertFluent2, mappingTableFluent2, type Fluent2Result } from './rulesets/fluent2.ts';
import { convertM3, mappingTableM3, type M3Result } from './rulesets/m3.ts';
import { signOff, type ConvertedRow } from './rules.ts';

export { exportReader, readZip, archiveLimits } from './archive.ts';
export type { ArchiveLimits } from './archive.ts';
export { listSchemes } from './rulesets/m3.ts';
export type { SchemeSummary } from './rulesets/m3.ts';
export { signOff };
export type { ExportReader, ConvertedRow, M3Result, Fluent2Result };
export { contrast } from './colour.ts';
export { convertM3, mappingTableM3, defaultPair, modeOfSurface, pairAdvice, pairWarnings } from './rulesets/m3.ts';
export type { DarkSuggestion, PairAdvice, SchemeMode } from './rulesets/m3.ts';
export { convertFluent2, mappingTableFluent2 } from './rulesets/fluent2.ts';

/** What every converter takes. `light` / `dark` name scheme folders for vendors that ship several. */
export interface ConvertRequest {
  read: ExportReader;
  light?: string;
  dark?: string;
  label?: string;
}

/** What every converter returns. */
export interface ConvertOutput {
  light: Record<string, any>;
  dark: Record<string, any>;
  rows: { light: ConvertedRow[]; dark: ConvertedRow[] };
  warnings: string[];
}

export interface Converter {
  id: string;
  label: string;
  /** True when the export looks like this vendor's (needs `read.names`). */
  detect: (read: ExportReader) => boolean;
  convert: (request: ConvertRequest) => ConvertOutput & Record<string, any>;
  mappingTable: (result: any, label?: string) => string;
  /** The line the CLI prints after writing. */
  summary: (result: any, request: ConvertRequest) => string;
}

const names = (read: ExportReader) => read.names?.() ?? [];

export const converters: Converter[] = [
  {
    id: 'm3',
    label: 'Material Theme Builder export (Token Press, DTCG)',
    detect: (read) => names(read).includes('shared/shape.json') && names(read).some((n) => /^[^/]+\/m3\.json$/.test(n)),
    convert: ({ read, light = 'light', dark = 'dark', label }) => convertM3({ read, light, dark, label }),
    mappingTable: (result: M3Result, label) => mappingTableM3(result, label),
    summary: (result: M3Result, { light = 'light', dark = 'dark' }) => `${result.rows.light.length} tokens authored per mode (${light} + ${dark})`,
  },
  {
    id: 'fluent2',
    label: 'Fluent 2 export (Figma variables, DTCG, Token Press)',
    detect: (read) => names(read).includes('primitive-primitive.json'),
    convert: ({ read, label }) => convertFluent2({ read, label }),
    mappingTable: (result: Fluent2Result) => mappingTableFluent2(result),
    summary: (result: Fluent2Result) => {
      const pending = signOff(result);
      const count = new Map<string, number>();
      for (const p of pending) count.set(p.kind, (count.get(p.kind) ?? 0) + 1);
      const byKind = [...count].map(([k, n]) => `${n} ${k}`).join(', ');
      return `${result.rows.light.length} tokens authored per mode; ${pending.length} values are not from the export (${byKind})`;
    },
  },
];

export const converterById = (id: string): Converter | undefined => converters.find((c) => c.id === id);

/** The converter whose layout the export matches, if exactly one does. */
export function detectConverter(read: ExportReader): Converter | undefined {
  const found = converters.filter((c) => c.detect(read));
  return found.length === 1 ? found[0] : undefined;
}
