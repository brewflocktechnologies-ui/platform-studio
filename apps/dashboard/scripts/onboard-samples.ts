/**
 * `pnpm --filter dashboard onboard:samples` (also run by `pnpm dashboard`): onboards the three worked-example tenants,
 * GitHub (Primer), Google (Material 3) and Microsoft (Fluent 2), into the dev store, so a fresh checkout shows Platform
 * plus those three in the lab, both Storybooks and the admin gallery. It follows the golden flow (docs/onboarding/GOLDEN-FLOW.md) with the committed
 * inputs under docs/onboarding/<id>/inputs: register the tenant, import its light and dark DTCG files, publish 1.0.0.
 *
 * Idempotent: a tenant that already has its own published system is left alone, so Studio edits survive a restart.
 * A tenant that fails is reported and skipped; the script still exits 0 so `pnpm dashboard` starts.
 * Reads the same environment as the app (DS_STORE_ROOT, STUDIO_DATA_ROOT; `.env.development`).
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PublishBlockedError, type DtcgDocument } from '@brewflocktechnologies-ui/design-tokens/compile';
import { FsDesignSystemStore } from '@brewflocktechnologies-ui/design-tokens/store';
import { builtInStoreRoot } from '../src/server/built-in-root';
import { presets } from '../src/server/catalog';
import { storageConfig } from '../src/server/config';
import { FsFontStore } from '../src/server/studio/fonts';
import { FsStudioRepository } from '../src/server/studio/fs-repository';
import { importInput } from '../src/server/studio/inputs';
import { createStudio } from '../src/server/studio/studio';
import { createTenantRegistry, seedTenants } from '../src/tenants';

const SAMPLES = [
  { id: 'github', name: 'GitHub', host: 'github.localhost' },
  { id: 'google', name: 'Google', host: 'google.localhost' },
  { id: 'microsoft', name: 'Microsoft', host: 'microsoft.localhost' },
] as const;

const inputs = (id: string) => join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'onboarding', id, 'inputs');
const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as DtcgDocument;

const config = storageConfig(process.env, builtInStoreRoot());
const repository = new FsStudioRepository(config.studioRoot);
const tenants = createTenantRegistry({ seed: seedTenants, load: () => repository.listTenants(), ttlMs: 0 });
const studio = createStudio({
  store: new FsDesignSystemStore(config.storeRoot),
  repository,
  fonts: new FsFontStore(config.fontsRoot),
  presets,
  tenants,
});

for (const sample of SAMPLES) {
  try {
    const existing = (await tenants.all()).find((t) => t.id === sample.id);
    if (existing?.systemId === sample.id) {
      console.log(`[onboard-samples] ${sample.id}: already published, left as is`);
      continue;
    }
    const tenant = existing ?? (await studio.createTenant(sample));
    const dir = inputs(sample.id);
    const [light, dark] = await Promise.all([readJson(join(dir, 'light.tokens.json')), readJson(join(dir, 'dark.tokens.json'))]);
    await studio.startDraft(tenant, tenant.id, importInput('dtcg', { format: 'dtcg', modes: { light, dark } }, 'default'));
    const version = await studio.publish(tenant, tenant.id, 'minor');
    console.log(`[onboard-samples] ${sample.id}: published ${version} on ${sample.host}`);
  } catch (error) {
    let why = String(error);
    if (error instanceof PublishBlockedError) why = `blocked by the publish gate (${error.report.errors.length} error(s))`;
    else if (error instanceof Error) why = error.message;
    console.warn(`[onboard-samples] ${sample.id}: not onboarded: ${why}`);
  }
}
console.log(`[onboard-samples] store ${config.storeRoot}`);
