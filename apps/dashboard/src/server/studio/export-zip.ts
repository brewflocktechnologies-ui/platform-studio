/**
 * A design tool's export (a zip) to the two canonical documents the DTCG import takes. This is the Studio's front for
 * `@ds/token-compiler/converters`: it opens an UNTRUSTED upload with tight limits, finds out which vendor made it,
 * lets the user pick the scheme folders of a Material export, converts, and hands back `{ light, dark }`. Nothing is
 * written anywhere; what the Studio stores is the converted documents, whose `$description`s record where every value
 * came from.
 */
import { archiveLimits, converterById, detectConverter, exportReader, defaultPair, listSchemes, pairAdvice, type SchemeSummary, type ArchiveLimits, type ExportReader } from '@brewflocktechnologies-ui/design-tokens/compile/converters';

/** Tighter than the library's defaults: a real export is under 200 KB; the Server Action body limit is 3 MB. */
export const EXPORT_ZIP_LIMITS: ArchiveLimits = { ...archiveLimits, zipBytes: 2 * 1024 * 1024, entries: 500, entryBytes: 1024 * 1024 };

export interface ExportInspection {
  /** Why the zip cannot be used (the other fields are then empty). */
  error?: string;
  /** Where `error` arose: the upload's own checks, opening it as a zip, or reading what is in it. */
  stage?: 'upload' | 'file' | 'read';
  /** The opened zip, against its limits. */
  file?: { bytes: number; files: number; maxBytes: number; maxFiles: number };
  vendor?: { id: string; label: string };
  /** The scheme folders of a Material export, each with its primary colour and whether its surface is light or dark (empty for vendors without a choice). */
  schemes: { folder: string; primary: string; mode: 'light' | 'dark' }[];
  /** The folders to use: the user's choice when it exists, else the scheme named `light` / `dark` whose surface really is of that mode. */
  light?: string;
  dark?: string;
  /** Worth a look, never blocking (for example a light and dark scheme that are not one theme). */
  warnings: string[];
  /**
   * Dark schemes of the same export to use instead, when there is a mismatch to fix: those closest in hue to the light one (`hue`),
   * and the export's own plain dark schemes, whatever their hue (`export`).
   */
  suggestions?: { folder: string; primary: string; distance: number; group: 'hue' | 'export' }[];
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Opens the zip and finds its vendor; the reason on failure is safe to show (it names files of the upload, nothing else). */
function open(bytes: Uint8Array): { read: ExportReader; vendor: NonNullable<ReturnType<typeof detectConverter>> } | { error: string; stage: 'file' | 'read' } {
  let read: ExportReader;
  try {
    read = exportReader({ bytes }, EXPORT_ZIP_LIMITS);
    read.names?.();
  } catch (err) {
    return { error: `The file cannot be read as a zip: ${errorText(err)}.`, stage: 'file' };
  }
  const vendor = detectConverter(read);
  if (!vendor) return { error: 'This zip is not a Material Theme Builder or Fluent 2 export (its files do not match either layout).', stage: 'read' };
  return { read, vendor };
}

/** What the form shows after a zip is chosen (and after each scheme change): the vendor, the schemes, the warnings. */
export function inspectExportZip(bytes: Uint8Array, choice: { light?: string; dark?: string } = {}): ExportInspection {
  const opened = open(bytes);
  if ('error' in opened) return { error: opened.error, stage: opened.stage, schemes: [], warnings: [] };
  const { read, vendor } = opened;
  const info = { id: vendor.id, label: vendor.label };
  const file = { bytes: bytes.length, files: read.names?.().length ?? 0, maxBytes: EXPORT_ZIP_LIMITS.zipBytes, maxFiles: EXPORT_ZIP_LIMITS.entries };
  if (vendor.id !== 'm3') return { file, vendor: info, schemes: [], warnings: [] };
  try {
    const found: SchemeSummary[] = listSchemes(read);
    const schemes = found.map(({ folder, primary, mode }) => ({ folder, primary, mode }));
    const { light, dark } = defaultPair(found, choice);
    const advice = light && dark ? pairAdvice(read, light, dark) : { warnings: [], suggestions: [] };
    return { file, vendor: info, schemes, light, dark, warnings: advice.warnings, suggestions: advice.suggestions };
  } catch (err) {
    return { error: `The export cannot be read: ${errorText(err)}.`, schemes: [], warnings: [] };
  }
}

export type ExportConversion =
  | { ok: true; light: Record<string, unknown>; dark: Record<string, unknown>; vendor: string; warnings: string[] }
  | { ok: false; field: 'zip' | 'light' | 'dark'; reason: string };

/** Converts the upload with the rule table of its vendor. Every failure names the field to mark and says why. */
export function convertExportZip(bytes: Uint8Array, choice: { light?: string; dark?: string; label: string }): ExportConversion {
  const opened = open(bytes);
  if ('error' in opened) return { ok: false, field: 'zip', reason: opened.error };
  const { read, vendor } = opened;
  let light = choice.light || undefined;
  let dark = choice.dark || undefined;
  if (vendor.id === 'm3') {
    let found: SchemeSummary[];
    try {
      found = listSchemes(read);
    } catch (err) {
      return { ok: false, field: 'zip', reason: `The export cannot be read: ${errorText(err)}.` };
    }
    const folders = found.map((s) => s.folder);
    ({ light, dark } = defaultPair(found, { light, dark }));
    if (choice.light && !folders.includes(choice.light)) return { ok: false, field: 'light', reason: `"${choice.light}" is not a scheme in this export (it has ${folders.join(', ')}).` };
    if (choice.dark && !folders.includes(choice.dark)) return { ok: false, field: 'dark', reason: `"${choice.dark}" is not a scheme in this export (it has ${folders.join(', ')}).` };
    if (!light) return { ok: false, field: 'light', reason: 'This export has no light colour scheme (every scheme has a dark surface). Choose one.' };
    if (!dark) return { ok: false, field: 'dark', reason: 'This export has no dark colour scheme (every scheme has a light surface). Choose one.' };
  }
  try {
    const result = converterById(vendor.id)!.convert({ read, light, dark, label: choice.label });
    return { ok: true, light: result.light, dark: result.dark, vendor: vendor.label, warnings: result.warnings };
  } catch (err) {
    // The converters fail loudly and precisely when an export stops matching their rules: show that, it is the diagnosis.
    return { ok: false, field: 'zip', reason: errorText(err) };
  }
}
