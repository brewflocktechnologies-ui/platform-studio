/**
 * Build outputs of workspace packages, resolved through their package exports at
 * build time (next.config.ts passes them to the app as environment variables)
 * and by the CLI scripts.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

/** The built-in design systems compiled by @ds/tokens (`dist/ds`): the store used when DS_STORE_ROOT is unset. */
export function builtInStoreRoot(): string {
  return join(dirname(require.resolve('@brewflocktechnologies-ui/design-tokens/systems.json')), 'ds');
}

/** The embed build (`packages/embed/dist/embed`: `v1/loader.js`, `v1/panel.html`, `v1/assets/*`). */
export function embedDistRoot(): string {
  return join(dirname(require.resolve('@ds/embed/server')), '..', 'dist', 'embed');
}
