/**
 * `pnpm --filter dashboard recompile` (root: `pnpm studio:recompile`): after a
 * canonical minor, recompiles every Studio-managed tenant's current version from
 * its recorded input and pins, publishes it as the next patch and moves the
 * pointer, under each tenant's Studio lock. Reads the same environment as the app
 * (DS_STORE_ROOT, STUDIO_DATA_ROOT, or DS_STORAGE=mongo with MONGO_URI; `.env.development` when present). Running app
 * workers see the new pointers on their next request (file stamps, or the pointer revision in MongoDB). Exits 1 if any
 * tenant failed.
 */
import { FsDesignSystemStore } from '@brewflocktechnologies-ui/design-tokens/store';
import { builtInStoreRoot } from '../src/server/built-in-root';
import { presets } from '../src/server/catalog';
import { storageConfig } from '../src/server/config';
import { mongoStorage } from '../src/server/mongo';
import { FsStudioRepository } from '../src/server/studio/fs-repository';
import { recompileAll } from '../src/server/studio/recompile';
import { createTenantRegistry, seedTenants } from '../src/tenants';

/** DS_STORAGE=mongo (MONGO_URI, MONGO_DB): the MongoDB store; otherwise the files under DS_STORE_ROOT. */
function backend() {
  if (process.env.DS_STORAGE === 'mongo') {
    const { store, repository } = mongoStorage();
    return { store, repository, where: 'MongoDB' };
  }
  const config = storageConfig(process.env, builtInStoreRoot());
  return { store: new FsDesignSystemStore(config.storeRoot), repository: new FsStudioRepository(config.studioRoot), where: config.storeRoot };
}
const { store, repository, where } = backend();

const outcomes = await recompileAll({
  store,
  repository,
  presets,
  tenants: createTenantRegistry({ seed: seedTenants, load: () => repository.listTenants(), ttlMs: 0 }),
});

for (const o of outcomes) {
  if (o.status === 'published') console.log(`${o.systemId}: ${o.from} → ${o.to}`);
  else if (o.status === 'up-to-date') console.log(`${o.systemId}: ${o.version} is up to date`);
  else console.error(`${o.systemId}: ${o.from ?? 'current version'} not recompiled: ${o.reason}`);
}
console.log(`[recompile] ${outcomes.filter((o) => o.status === 'published').length} published, store ${where}`);
if (outcomes.some((o) => o.status === 'failed')) process.exit(1);
