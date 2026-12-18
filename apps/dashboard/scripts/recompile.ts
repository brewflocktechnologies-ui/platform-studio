/**
 * `pnpm --filter dashboard recompile` (root: `pnpm studio:recompile`): after a
 * canonical minor, recompiles every Studio-managed tenant's current version from
 * its recorded input and pins, publishes it as the next patch and moves the
 * pointer, under each tenant's Studio lock. Reads the same environment as the app
 * (DS_STORE_ROOT, STUDIO_DATA_ROOT; `.env.development` when present). Running app
 * workers see the new pointers on their next request (file stamps). Exits 1 if any
 * tenant failed.
 */
import { FsDesignSystemStore } from '@ds/tokens/store';
import { builtInStoreRoot } from '../src/server/built-in-root';
import { presets } from '../src/server/catalog';
import { storageConfig } from '../src/server/config';
import { FsStudioRepository } from '../src/server/studio/fs-repository';
import { recompileAll } from '../src/server/studio/recompile';
import { createTenantRegistry, seedTenants } from '../src/tenants';

const config = storageConfig(process.env, builtInStoreRoot());
const repository = new FsStudioRepository(config.studioRoot);

const outcomes = await recompileAll({
  store: new FsDesignSystemStore(config.storeRoot),
  repository,
  presets,
  tenants: createTenantRegistry({ seed: seedTenants, load: () => repository.listTenants(), ttlMs: 0 }),
});

for (const o of outcomes) {
  if (o.status === 'published') console.log(`${o.systemId}: ${o.from} → ${o.to}`);
  else if (o.status === 'up-to-date') console.log(`${o.systemId}: ${o.version} is up to date`);
  else console.error(`${o.systemId}: ${o.from ?? 'current version'} not recompiled: ${o.reason}`);
}
console.log(`[recompile] ${outcomes.filter((o) => o.status === 'published').length} published, store ${config.storeRoot}`);
if (outcomes.some((o) => o.status === 'failed')) process.exit(1);
