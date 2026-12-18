import type { ColorMode } from '@ds/tokens';
import type { Seed } from '../generate/generator';
import { importDtcg, type DtcgDocument, type DtcgModeSource, type TokenMapping } from './dtcg';
import { resolveModes, type ResolverDocument } from './resolver';
import { importShadcnCss } from './shadcn';
import { checkDocuments, checkStylesheet } from '../limits';
import { errorMessage } from '../util';
import { emptyImport, type ImportResult } from './types';

/** Everything a tenant can bring. */
export type ImportInput =
  | { format: 'dtcg'; modes: Partial<Record<ColorMode, DtcgModeSource>> }
  | { format: 'dtcg-resolver'; resolver: ResolverDocument; files?: Record<string, DtcgDocument> }
  | { format: 'shadcn-css'; css: string }
  /** Brand basics only: nothing is imported, the generator makes every value. */
  | { format: 'seed'; seed: Seed };

/**
 * Runs the importer for `source`. `mapping` applies to DTCG sources only.
 * Input limits (size, token count, nesting) are checked first, without recursion;
 * anything an importer throws becomes an Issue, never an exception.
 */
export function importSource(source: ImportInput, mapping?: TokenMapping): ImportResult {
  const limit = source?.format === 'shadcn-css' ? checkStylesheet(source.css) : checkDocuments([source, mapping]);
  if (limit) return { ...emptyImport(), errors: [limit] };
  try {
    const result = runImporter(source, mapping);
    if (mapping && source.format !== 'dtcg' && source.format !== 'dtcg-resolver') {
      result.warnings.push({ token: 'mapping', reason: `mapping is ignored for ${source.format} sources` });
    }
    return result;
  } catch (err) {
    return { ...emptyImport(), errors: [{ token: 'source', reason: `import failed: ${errorMessage(err)}` }] };
  }
}

function runImporter(source: ImportInput, mapping?: TokenMapping): ImportResult {
  switch (source.format) {
    case 'dtcg':
      return importDtcg(source.modes, mapping);
    case 'dtcg-resolver':
      try {
        return importDtcg(resolveModes(source.resolver, source.files), mapping);
      } catch (err) {
        return { ...emptyImport(), errors: [{ token: 'resolver', reason: errorMessage(err) }] };
      }
    case 'shadcn-css':
      return importShadcnCss(source.css);
    case 'seed':
      return emptyImport();
    default:
      return { ...emptyImport(), errors: [{ token: 'source', reason: `unknown source format "${String((source as { format: unknown }).format)}"` }] };
  }
}

export type { DtcgDocument, DtcgModeSource, ResolverDocument, TokenMapping };
export type { ImportedMode, ImportedToken, ImportResult, Issue } from './types';
export { importDtcg, importShadcnCss, resolveModes };
