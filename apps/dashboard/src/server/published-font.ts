import 'server-only';
import { fontFaceRule, parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import type { PublishedSystem } from './published';
import { store } from './storage';

/** Published artifacts are immutable, so the rules of a version that was read are kept for the process. */
const faces = new Map<string, string>();

/**
 * The `@font-face` rules of a published version, from its manifest's `fonts` (the
 * one source of truth, shared with embeds). Empty when it has none. Nothing is
 * cached unless the version's artifacts were actually read.
 */
export async function publishedFontFaces({ systemId, version }: PublishedSystem): Promise<string> {
  const key = `${systemId}@${version}`;
  const cached = faces.get(key);
  if (cached !== undefined) return cached;
  try {
    const artifacts = await store.getVersion(systemId, version);
    if (!artifacts) return '';
    const css = (parseArtifacts(artifacts).manifest.fonts ?? []).map((font) => fontFaceRule(systemId, font)).join('\n');
    faces.set(key, css);
    return css;
  } catch (error) {
    // The page still renders with the fallback stack; the next request tries again.
    console.error(`[ds] cannot read the fonts of ${key}`, error);
    return '';
  }
}
