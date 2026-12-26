/**
 * Build outputs of workspace packages, resolved through their package exports at
 * build time (next.config.ts passes them to the app as environment variables)
 * and by the CLI scripts.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

/** The built-in design systems compiled by @ds/tokens (`dist/ds`): the store used when DS_STORE_ROOT is unset. */
export function builtInStoreRoot(): string {
  return join(dirname(require.resolve('@brewflocktechnologies-ui/design-tokens/systems.json')), 'ds');
}

/**
 * A web font file a built-in preset ships: `fonts/<preset>/<sha256>.woff2` beside the built-in store (`dist/fonts`).
 * Undefined when the preset has no such file. `storeRoot` is the built-in store (`dist/ds`); the fonts sit next to it.
 */
export async function builtInFontFile(presetId: string, sha256: string, storeRoot = builtInStoreRoot()): Promise<Uint8Array | undefined> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(presetId) || !/^[0-9a-f]{64}$/.test(sha256)) return undefined;
  return readFile(join(storeRoot, '..', 'fonts', presetId, `${sha256}.woff2`)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
}

/** The embed build (`packages/embed/dist/embed`: `v1/loader.js`, `v1/panel.html`, `v1/assets/*`). */
export function embedDistRoot(): string {
  return join(dirname(require.resolve('@ds/embed/server')), '..', 'dist', 'embed');
}
