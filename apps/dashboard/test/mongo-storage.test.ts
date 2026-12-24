/**
 * The MongoDB storage (DS_STORAGE=mongo). With MONGO_TEST_URI set (a connection string whose user may create databases)
 * it runs against a real MongoDB, in a database of its own that is dropped afterwards:
 *   MONGO_TEST_URI="mongodb+srv://..." pnpm --filter dashboard exec vitest run test/mongo-storage.test.ts
 * Without it, the same tests run against a small in-memory stand-in for the database (test/fake-mongo.ts): what the
 * storage sends is checked, not MongoDB's own behaviour.
 */
import { randomUUID } from 'node:crypto';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { artifactNames, type DesignSystemArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { presets } from '../src/server/catalog';
import { MongoDesignSystemStore, MongoFontStore, MongoStudioRepository } from '../src/server/mongo';
import { FONT_QUOTA, FontQuotaError } from '../src/server/studio/fonts';
import { seedInput } from '../src/server/studio/inputs';
import { emptyEmbedSettings, LockTimeoutError, type VersionRecord } from '../src/server/studio/repository';
import { createStudio } from '../src/server/studio/studio';
import { createTenantRegistry } from '../src/tenants';
import { fakeDb } from './fake-mongo';
import { initech, seedTenants, woff2Bytes } from './helpers';

const uri = process.env.MONGO_TEST_URI;
const dbName = `mvpds_test_${randomUUID().slice(0, 8)}`;

describe(uri ? 'MongoDB storage' : 'MongoDB storage (in-memory stand-in)', () => {
  let client: MongoClient | undefined;
  let db: Db;
  const provider = async () => db;

  beforeAll(async () => {
    if (uri) {
      client = await new MongoClient(uri, { serverSelectionTimeoutMS: 15_000 }).connect();
      db = client.db(dbName);
    } else {
      db = fakeDb();
    }
  });
  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  const input = seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' });
  const record = (version: string): VersionRecord => ({ version, publishedAt: '2026-11-20T10:00:00.000Z', canonicalVersion: '1.1.0', reason: 'publish', input });

  describe('MongoStudioRepository', () => {
    const repo = new MongoStudioRepository(provider, { lockTimeoutMs: 3_000, staleLockMs: 1_000 });

    it('stores tenant records; saving the same id updates the given fields; concurrent saves are serialised', async () => {
      expect(await repo.listTenants()).toEqual([]);
      expect(await repo.tenantsStamp()).toBeUndefined();
      await Promise.all([
        repo.saveTenant(initech),
        repo.saveTenant({ ...initech, id: 'hooli', host: 'hooli.localhost', name: 'Hooli' }),
        repo.saveTenant({ ...initech, id: 'umbrella', host: 'umbrella.localhost', name: 'Umbrella' }),
      ]);
      const before = await repo.tenantsStamp();
      expect(before).toBeDefined();
      await repo.saveTenant({ id: 'initech', systemId: 'initech' });
      expect(await repo.tenantsStamp()).not.toBe(before);
      const tenants = await repo.listTenants();
      expect(tenants.map((t) => t.id).sort()).toEqual(['hooli', 'initech', 'umbrella']);
      expect(tenants.find((t) => t.id === 'initech')).toEqual({ ...initech, systemId: 'initech' });
      // A seed tenant's record holds only its override.
      await repo.saveTenant({ id: 'acme', systemId: 'acme' });
      expect((await repo.listTenants()).find((t) => t.id === 'acme')).toEqual({ id: 'acme', systemId: 'acme' });
    });

    it('rejects invalid tenant records, and registers, unregisters and deletes systems and tenants', async () => {
      await expect(repo.saveTenant({ ...initech, host: 'x.localhost/../../' })).rejects.toThrow(/Invalid tenant record/);
      const hooli = (await repo.listTenants()).find((t) => t.id === 'hooli')!;
      await repo.registerSystem({ ...initech, ...hooli, systems: ['default'] } as never, 'hooli--night');
      expect((await repo.listTenants()).find((t) => t.id === 'hooli')?.systems).toContain('hooli--night');
      await repo.unregisterSystem('hooli', 'hooli--night');
      expect((await repo.listTenants()).find((t) => t.id === 'hooli')?.systems).not.toContain('hooli--night');
      const stamp = await repo.tenantsStamp();
      await repo.deleteTenant('umbrella');
      expect((await repo.listTenants()).map((t) => t.id)).not.toContain('umbrella');
      expect(await repo.tenantsStamp()).not.toBe(stamp);
      await repo.deleteTenant('umbrella'); // idempotent
    });

    it('keeps one mutable draft per system and answers undefined when there is none', async () => {
      expect(await repo.getDraft('initech')).toBeUndefined();
      await repo.saveDraft('initech', { ...input, updatedAt: '1' });
      await repo.saveDraft('initech', { ...input, pins: { light: { 'color.foreground.2': '#333333' } }, updatedAt: '2' });
      expect(await repo.getDraft('initech')).toMatchObject({ updatedAt: '2', pins: { light: { 'color.foreground.2': '#333333' } } });
    });

    it('version records are immutable, and answer undefined when missing', async () => {
      await repo.saveVersion('initech', record('1.0.0'));
      await expect(repo.saveVersion('initech', { ...record('1.0.0'), reason: 'recompile' })).rejects.toThrow(/immutable/);
      expect(await repo.getVersion('initech', '1.0.0')).toEqual(record('1.0.0'));
      expect(await repo.getVersion('initech', '9.9.9')).toBeUndefined();
    });

    it('lists a tenant\'s systems (its own and its variants, not a tenant with a similar prefix) and deletes their records', async () => {
      await repo.saveDraft('initech--night', { ...input, updatedAt: '1' });
      await repo.saveVersion('initech--night', record('1.0.0'));
      await repo.saveDraft('initech2', { ...input, updatedAt: '1' });
      expect(await repo.listSystemIds('initech')).toEqual(['initech', 'initech--night']);
      await repo.deleteSystemRecords('initech--night');
      expect(await repo.getDraft('initech--night')).toBeUndefined();
      expect(await repo.getVersion('initech--night', '1.0.0')).toBeUndefined();
      expect(await repo.listSystemIds('initech')).toEqual(['initech']);
      await repo.deleteSystemRecords('initech--night'); // idempotent
    });

    it('never uses an invalid id or version', async () => {
      await expect(repo.getDraft('../../etc')).rejects.toThrow(/Invalid design-system id/);
      await expect(repo.saveDraft('a/b', { ...input, updatedAt: '1' })).rejects.toThrow(/Invalid design-system id/);
      await expect(repo.getVersion('initech', '../1.0.0')).rejects.toThrow(/Invalid design-system version/);
    });

    it('stores embed settings, serialises concurrent updates and moves the stamp on each', async () => {
      expect(await repo.getEmbedSettings('hooli')).toEqual(emptyEmbedSettings());
      expect(await repo.embedSettingsStamp('hooli')).toBeUndefined();
      await Promise.all(
        Array.from({ length: 8 }, (_, i) => repo.updateEmbedSettings('hooli', (s) => ({ ...s, allowedOrigins: [...s.allowedOrigins, `https://site${i}.example`] }))),
      );
      expect((await repo.getEmbedSettings('hooli')).allowedOrigins).toHaveLength(8);
      const stamp = await repo.embedSettingsStamp('hooli');
      await repo.updateEmbedSettings('hooli', (s) => ({ ...s, keys: [{ id: 'k1', sha256: 'a'.repeat(64), createdAt: '2026-11-20T10:00:00.000Z' }] }));
      expect(await repo.embedSettingsStamp('hooli')).not.toBe(stamp);
      await repo.deleteEmbedSettings('hooli');
      expect(await repo.getEmbedSettings('hooli')).toEqual(emptyEmbedSettings());
      await repo.deleteEmbedSettings('hooli'); // idempotent
    });

    it('sets an unreadable embed document aside and fails closed (no origin, no key)', async () => {
      await db.collection('studio_embed').insertOne({ _id: 'globex' as never, data: '{not json', rev: 1 } as never);
      expect(await repo.getEmbedSettings('globex')).toEqual(emptyEmbedSettings());
      expect(await db.collection('studio_embed').countDocuments({ _id: 'globex' as never })).toBe(0);
      expect(await db.collection('studio_embed_unreadable').countDocuments({ data: '{not json' })).toBe(1);
    });

    it('a lock is exclusive across instances: two repositories on one database never overlap', async () => {
      const other = new MongoStudioRepository(provider, { lockTimeoutMs: 3_000, staleLockMs: 1_000 });
      let inside = 0;
      let maxInside = 0;
      let counter = 0;
      const work = async () => {
        inside++;
        maxInside = Math.max(maxInside, inside);
        const read = counter;
        await new Promise((resolve) => setTimeout(resolve, 15));
        counter = read + 1;
        inside--;
      };
      await Promise.all([...Array.from({ length: 4 }, () => repo.withLock('initech', work)), ...Array.from({ length: 4 }, () => other.withLock('initech', work))]);
      expect(maxInside).toBe(1);
      expect(counter).toBe(8);
    });

    it('gives up with LockTimeoutError while another holder keeps the lock, and takes over an abandoned one', async () => {
      const impatient = new MongoStudioRepository(provider, { lockTimeoutMs: 200, staleLockMs: 60_000 });
      let release = () => undefined as void;
      const held = repo.withLock('globex', () => new Promise<void>((resolve) => (release = resolve)));
      await new Promise((resolve) => setTimeout(resolve, 100));
      await expect(impatient.withLock('globex', async () => 'never')).rejects.toBeInstanceOf(LockTimeoutError);
      release();
      await held;
      // A crashed holder: a lock document that expired and was never released.
      await db.collection('studio_locks').insertOne({ _id: 'tenant-crashed' as never, token: 'dead', expiresAt: new Date(Date.now() - 5_000) } as never);
      expect(await repo.withLock('crashed', async () => 'taken over')).toBe('taken over');
      expect(await db.collection('studio_locks').countDocuments({})).toBe(0);
    });
  });

  describe('MongoDesignSystemStore', () => {
    const store = new MongoDesignSystemStore(provider);
    const artifacts = (id: string, version: string): DesignSystemArtifacts =>
      ({
        'tokens.css': ':root{--a:1}',
        'tokens.json': '{"a":1}',
        'manifest.json': JSON.stringify({ id, version, label: id, canonicalVersion: '1.1.0' }),
      }) as unknown as DesignSystemArtifacts;

    it('publishes immutable versions; a concurrent publish has exactly one winner', async () => {
      const results = await Promise.allSettled([store.publishVersion('acme', '1.0.0', artifacts('acme', '1.0.0')), store.publishVersion('acme', '1.0.0', artifacts('acme', '1.0.0'))]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { message: expect.stringMatching(/already published/) } });
      expect(await store.getVersion('acme', '1.0.0')).toEqual(artifacts('acme', '1.0.0'));
      expect(await store.getVersion('acme', '2.0.0')).toBeUndefined();
    });

    it('rejects a missing artifact or a manifest of another system or version', async () => {
      await expect(store.publishVersion('acme', '1.1.0', { ...artifacts('acme', '1.1.0'), 'tokens.css': '' })).rejects.toThrow(/Missing artifact/);
      await expect(store.publishVersion('acme', '1.1.0', artifacts('acme', '9.9.9'))).rejects.toThrow(/manifest.json describes/);
      expect(await store.listVersions('acme')).toEqual(['1.0.0']);
    });

    it('points `current` only at a published version, and moves its stamp on every change', async () => {
      expect(await store.getCurrent('acme')).toBeUndefined();
      expect(await store.currentStamp('acme')).toBeUndefined();
      expect(await store.listSystems()).toEqual([]);
      await expect(store.setCurrent('acme', '1.0.0-nope')).rejects.toThrow(/unpublished/);
      await store.setCurrent('acme', '1.0.0');
      const first = await store.currentStamp('acme');
      await store.publishVersion('acme', '1.2.0', artifacts('acme', '1.2.0'));
      await store.setCurrent('acme', '1.2.0');
      expect(await store.getCurrent('acme')).toBe('1.2.0');
      expect(await store.currentStamp('acme')).not.toBe(first);
      await store.setCurrent('acme', '1.0.0'); // rollback
      expect(await store.getCurrent('acme')).toBe('1.0.0');
      expect(await store.listVersions('acme')).toEqual(['1.0.0', '1.2.0']);
      expect(await store.listSystems()).toEqual(['acme']);
    });

    it('keeps a draft, builds asset URLs, and removes a system completely (idempotent)', async () => {
      expect(await store.getDraft('acme')).toBeUndefined();
      await store.saveDraft('acme', artifacts('acme', '0.0.0'));
      expect(Object.keys((await store.getDraft('acme'))!).sort()).toEqual([...artifactNames].sort());
      expect(store.assetUrl('acme', '1.0.0', 'tokens.css')).toBe('/ds/acme/1.0.0/tokens.css');
      await store.removeSystem('acme');
      expect(await store.getCurrent('acme')).toBeUndefined();
      expect(await store.listVersions('acme')).toEqual([]);
      expect(await store.getDraft('acme')).toBeUndefined();
      expect(await store.listSystems()).toEqual([]);
      await store.removeSystem('acme');
      await expect(store.getVersion('../x', '1.0.0')).rejects.toThrow(/Invalid design-system id/);
    });
  });

  describe('MongoFontStore', () => {
    const fonts = new MongoFontStore(provider);

    it('stores a draft privately, publishes it, and serves the exact bytes', async () => {
      const bytes = woff2Bytes(256, 1);
      const sha = await fonts.putDraft('initech', bytes);
      expect(await fonts.putDraft('initech', bytes)).toBe(sha); // idempotent
      expect(await fonts.get('initech', sha)).toBeUndefined();
      expect(await fonts.getDraft('initech', sha)).toEqual(bytes);
      await fonts.publish('initech', sha);
      await fonts.publish('initech', sha); // idempotent
      expect(await fonts.get('initech', sha)).toEqual(bytes);
      await expect(fonts.publish('initech', 'f'.repeat(64))).rejects.toThrow(/not stored/);
      await expect(fonts.get('initech', 'nope')).rejects.toThrow(/Invalid font hash/);
    });

    it('refuses a file that is not WOFF2, and a tenant past its quota', async () => {
      await expect(fonts.putDraft('hooli', new TextEncoder().encode('<svg onload=alert(1)>'.padEnd(64)))).rejects.toThrow(/not a WOFF2 font/);
      for (let i = 0; i < FONT_QUOTA.files; i++) await fonts.putDraft('hooli', woff2Bytes(128, i + 1));
      await expect(fonts.putDraft('hooli', woff2Bytes(128, 200))).rejects.toBeInstanceOf(FontQuotaError);
      await fonts.putDraft('hooli', woff2Bytes(128, 1)); // already stored: not counted again
    });

    it('retain keeps only the files asked for, in both scopes', async () => {
      const keep = await fonts.putDraft('globex', woff2Bytes(128, 1));
      const drop = await fonts.putDraft('globex', woff2Bytes(128, 2));
      await fonts.publish('globex', drop);
      await fonts.retain('globex', new Set([keep]));
      expect(await fonts.getDraft('globex', keep)).toBeDefined();
      expect(await fonts.getDraft('globex', drop)).toBeUndefined();
      expect(await fonts.get('globex', drop)).toBeUndefined();
    });
  });

  describe('the Studio on MongoDB, end to end', () => {
    it('onboards a tenant, saves a font, publishes two versions, rolls back, and a second instance sees it', async () => {
      const store = new MongoDesignSystemStore(provider);
      const repository = new MongoStudioRepository(provider);
      const fonts = new MongoFontStore(provider);
      const tenants = createTenantRegistry({ seed: seedTenants, load: () => repository.listTenants(), stamp: () => repository.tenantsStamp(), ttlMs: 0 });
      const changed: string[] = [];
      let clock = Date.parse('2026-11-20T10:00:00Z');
      const studio = createStudio({ store, repository, fonts, presets, tenants, onCurrentChanged: (id) => changed.push(id), now: () => new Date((clock += 1000)), log: () => undefined });

      const tenant = await studio.createTenant({ id: 'wayne', name: 'Wayne', host: 'wayne.localhost' });
      await studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
      await studio.setFont(tenant, tenant.id, { name: 'Brand Sans', fallback: 'system', bytes: woff2Bytes(512, 9) });
      expect(await studio.publish(tenant, tenant.id, 'minor')).toBe('1.0.0');
      const fresh = (await tenants.forHost('wayne.localhost'))!;
      expect(fresh.systemId).toBe('wayne');
      expect(await studio.publish(fresh, fresh.id, 'minor')).toBe('1.1.0');
      await studio.rollback(fresh, fresh.id, '1.0.0');
      expect(changed).toEqual(['wayne', 'wayne', 'wayne']);

      // Another server instance: new objects, same database.
      const otherStore = new MongoDesignSystemStore(provider);
      const otherRepo = new MongoStudioRepository(provider);
      expect(await otherStore.getCurrent('wayne')).toBe('1.0.0');
      expect(await otherStore.listVersions('wayne')).toEqual(['1.0.0', '1.1.0']);
      expect((await otherRepo.getVersion('wayne', '1.1.0'))?.reason).toBe('publish');
      expect((await otherRepo.listTenants()).find((t) => t.id === 'wayne')?.systems).toContain('wayne');
      const draft = (await otherRepo.getDraft('wayne'))!;
      expect(await new MongoFontStore(provider).get('wayne', draft.font!.sha256)).toBeDefined();
    });
  });
});
