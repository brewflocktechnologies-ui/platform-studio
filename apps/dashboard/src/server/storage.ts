/**
 * The app's storage, wired once per module instance (see config.ts for the
 * environment): the design-system store this app serves as its local CDN
 * (`/ds/...`), the font store (`/fonts/...`), the Studio repository and the tenant
 * registry. No `server-only` marker, because proxy.ts (outside the React server
 * graph) needs the registry too. Each Next worker, and the proxy, has its own
 * instance; caches stay coherent through the file stamps checked on every read.
 */
import { join } from 'node:path';
import { assertValidSystemId } from '@ds/tokens';
import { FsDesignSystemStore } from '@ds/tokens/store';
import { createTenantRegistry, seedTenants } from '../tenants';
import { storageConfig, studioEnabled } from './config';
import { embedAllowsLocalhost } from './embed/config';
import { createStudioEmbedRegistry } from './embed/registry';
import { FsFontStore } from './studio/fonts';
import { fileStamp, FsStudioRepository } from './studio/fs-repository';

if (studioEnabled() && !process.env.DS_STORE_ROOT) {
  // The built-in store is build output (`pnpm tokens` wipes it): never write tenant data there.
  throw new Error('STUDIO_ENABLED=1 needs a writable design-system store: set DS_STORE_ROOT');
}
const config = storageConfig(process.env, process.env.DS_BUILTIN_STORE_ROOT);

export const store = new FsDesignSystemStore(config.storeRoot, '/ds');
export const fonts = new FsFontStore(config.fontsRoot);
export const repository = new FsStudioRepository(config.studioRoot);

/** Same TTL as the CDN's `current.json` (proposal 001 §2.3): the upper bound on staleness. */
export const CURRENT_TTL_SECONDS = 60;

/** Fingerprint of a system's `current.json` (moves on publish, rollback and recompile, in any process). */
export function pointerStamp(systemId: string): Promise<string | undefined> {
  assertValidSystemId(systemId);
  return fileStamp(join(config.storeRoot, systemId, 'current.json'));
}

/** Seed tenants plus the Studio's tenant records. */
export const tenantRegistry = createTenantRegistry({
  seed: seedTenants,
  load: () => repository.listTenants(),
  stamp: () => repository.tenantsStamp(),
  ttlMs: CURRENT_TTL_SECONDS * 1000,
});

/** Which tenants can embed the chat, with their allowed origins and key hashes (the embed auth API and the Studio read it). */
export const embedRegistry = createStudioEmbedRegistry({ tenants: tenantRegistry, repository, allowLocalhost: embedAllowsLocalhost(process.env) });
