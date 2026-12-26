/** Shared test setup: a Studio on real filesystem stores in a temp dir, and the fixtures the e2e suite uses too. */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FsDesignSystemStore } from '@brewflocktechnologies-ui/design-tokens/store';
import { presets } from '../src/server/catalog';
import { FsFontStore } from '../src/server/studio/fonts';
import { FsStudioRepository } from '../src/server/studio/fs-repository';
import type { StudioRepository } from '../src/server/studio/repository';
import { createStudio } from '../src/server/studio/studio';
import { createTenantRegistry, DEFAULT_TENANT, type Tenant } from '../src/tenants';

export { presets };

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const fixture = (name: string) => readFileSync(join(fixtures, name), 'utf8');
export const figmaLight = () => JSON.parse(fixture('figma-light.tokens.json')) as Record<string, unknown>;
export const figmaDark = () => JSON.parse(fixture('figma-dark.tokens.json')) as Record<string, unknown>;

/** The mapping a user makes for the Figma fixture's non-canonical tokens. */
export const figmaMapping = {
  'brand.text-link': 'color.brand.foreground',
  'brand.outline': 'color.brand.stroke',
  'shape.button-radius': 'radius.control',
};

/**
 * A minimal file that passes WOFF2 header validation: signature `wOF2`, TrueType flavor,
 * matching length, one table, reserved 0, a compressed size. `seed` varies the content (and hash).
 */
export function woff2Bytes(size = 64, seed = 0): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  bytes.set([0x77, 0x4f, 0x46, 0x32]);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, size);
  view.setUint16(12, 1);
  view.setUint32(20, 1);
  bytes[size - 1] = seed;
  return bytes;
}

export const initech: Tenant = { id: 'initech', host: 'initech.localhost', systemId: 'default', systems: ['default'], name: 'Initech' };

/**
 * Sample tenants that tests use as the registry's seed (the app itself seeds only Platform; the e2e suite
 * registers the same two through scripts/register-e2e-tenants.ts). Kept as fixtures so the seed-override
 * and several-systems rules stay covered.
 */
export const acme: Tenant = { id: 'acme', host: 'acme.localhost', systemId: 'default', systems: ['default'], name: 'Acme Corp' };
export const globex: Tenant = { id: 'globex', host: 'globex.localhost', systemId: 'default', systems: ['default'], name: 'Globex' };
export const seedTenants: readonly Tenant[] = [DEFAULT_TENANT, acme, globex];

export function tempStudio({
  wrapRepository = (r: StudioRepository) => r,
  dir = mkdtempSync(join(tmpdir(), 'ds-studio-')),
  builtInFont,
}: { wrapRepository?: (r: StudioRepository) => StudioRepository; dir?: string; builtInFont?: (presetId: string, sha256: string) => Promise<Uint8Array | undefined> } = {}) {
  const store = new FsDesignSystemStore(join(dir, 'ds'));
  const fsRepository = new FsStudioRepository(join(dir, 'studio'), { lockTimeoutMs: 5_000 });
  const repository = wrapRepository(fsRepository);
  const fonts = new FsFontStore(join(dir, 'ds', 'fonts'));
  const tenants = createTenantRegistry({ seed: seedTenants, load: () => repository.listTenants(), ttlMs: 0 });
  const changed: string[] = [];
  let clock = Date.parse('2026-11-20T10:00:00Z');
  const studio = createStudio({
    store,
    repository,
    fonts,
    presets,
    tenants,
    builtInFont,
    onCurrentChanged: (id) => changed.push(id),
    now: () => new Date((clock += 1000)),
    log: () => undefined,
  });
  return { dir, store, repository, fonts, tenants, studio, changed, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
