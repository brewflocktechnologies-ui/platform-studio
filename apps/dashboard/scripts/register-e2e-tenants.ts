/**
 * Test only: `tsx scripts/register-e2e-tenants.ts <store root>` registers the two sample tenants the dashboard e2e
 * specs use as unpublished tenants (`acme.localhost`, `globex.localhost`), right after `seed-store.mjs --clean`.
 * The app seeds only Platform; these are Studio data like any tenant, and never exist in a dev store.
 */
import { storageConfig } from '../src/server/config';
import { FsStudioRepository } from '../src/server/studio/fs-repository';

const [root] = process.argv.slice(2);
if (!root) {
  console.error('usage: tsx scripts/register-e2e-tenants.ts <store root>');
  process.exit(2);
}
const config = storageConfig({ DS_STORE_ROOT: root }, undefined);
const repository = new FsStudioRepository(config.studioRoot);
for (const [id, name] of [['acme', 'Acme Corp'], ['globex', 'Globex']] as const) {
  await repository.saveTenant({ id, host: `${id}.localhost`, systemId: 'default', systems: ['default'], name });
}
console.log(`[e2e-tenants] acme and globex registered → ${config.studioRoot}`);
