/**
 * Several design systems per tenant: the registry invariants, a variant's whole Studio flow (draft, publish, rollback,
 * locks, fonts, recompile), the catalogue's `default` flag, the themes gallery and the embed registry.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { createCatalogApi, type CatalogResponse } from '../src/server/catalog-api';
import { builtInKinds } from '../src/server/catalog';
import { createStudioEmbedRegistry, embedOwner } from '../src/server/embed/registry';
import { createEmbedSettingsService } from '../src/server/studio/embed-settings';
import { recompileAll } from '../src/server/studio/recompile';
import { seedInput, templateInput } from '../src/server/studio/inputs';
import { StudioError } from '../src/server/studio/studio';
import { listThemes } from '../src/server/themes';
import { isVariantOf, mergeTenants, normalizeTenant, tenantProblems, variantProblem, withSystem, type Tenant, type TenantRecord } from '../src/tenants';
import { initech, presets, seedTenants, tempStudio, woff2Bytes } from './helpers';


let ctx: ReturnType<typeof tempStudio>;
afterEach(() => ctx?.cleanup());

const quiet = () => undefined;
const own = (id: string, systems: string[] = [id]): Tenant => ({ id, host: `${id}.localhost`, systemId: id, systems, name: id });

/** A tenant with a published default system and one published variant `initech--dark`. */
async function withVariant() {
  ctx = tempStudio();
  const tenant = await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
  await ctx.studio.startDraft(tenant, 'initech', seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
  await ctx.studio.publish(tenant, 'initech', 'minor');
  const registered = (await ctx.tenants.find('initech.localhost'))!;
  const variantId = await ctx.studio.createSystem(registered, 'dark-brand', 'Dark brand');
  await ctx.studio.publish(registered, variantId, 'minor');
  return { ...ctx, variantId, tenant: (await ctx.tenants.find('initech.localhost'))! };
}

describe('tenant invariants', () => {
  it('a record without systems gets [systemId]; the default comes first and is listed once; built-ins are not kept next to an own system', () => {
    expect(normalizeTenant<TenantRecord>({ id: 'a', systemId: 'a' }).systems).toEqual(['a']);
    expect(normalizeTenant({ id: 'a', systemId: 'a', systems: ['a--x', 'default', 'a', 'a--x'] }).systems).toEqual(['a', 'a--x']);
    expect(normalizeTenant({ id: 'a', systemId: 'default', systems: ['default', 'a--x'] }).systems).toEqual(['default', 'a--x']);
  });

  it('every id is valid, a variant starts with the tenant id, and the default is first', () => {
    const base = { id: 'acme', host: 'acme.localhost', name: 'Acme', systemId: 'acme' };
    expect(tenantProblems({ ...base, systems: ['acme', 'acme--dark'] })).toEqual({});
    expect(tenantProblems({ ...base, systems: ['acme', 'globex--dark'] }).systems).toMatch(/acme--<variant>/);
    expect(tenantProblems({ ...base, systems: ['acme', 'acme--'] }).systems).toBeDefined();
    expect(tenantProblems({ ...base, systems: ['acme', 'acme--Dark'] }).systems).toBeDefined();
    expect(tenantProblems({ ...base, systems: ['acme', 'acme--a--b'] }).systems).toBeDefined();
    expect(tenantProblems({ ...base, systems: ['acme--dark', 'acme'] }).systems).toBeDefined();
    expect(tenantProblems({ ...base, systems: ['acme', 'acme--dark', 'acme--dark'] }).systems).toMatch(/unique/);
    expect(tenantProblems({ ...base, systems: [] }).systems).toBeDefined();
    expect(tenantProblems({ ...base, systems: ['acme', ...Array.from({ length: 20 }, (_, i) => `acme--v${i}`)] }).systems).toBeDefined();
  });

  it('variant names: lowercase letters, digits and single dashes, within the id length', () => {
    expect(variantProblem('acme', 'high-contrast')).toBeUndefined();
    for (const bad of ['', 'Dark', 'a--b', '-a', 'a-', 'a_b', 'a b', 'a/b', 'x'.repeat(64)]) expect(variantProblem('acme', bad), bad).toBeDefined();
    expect(isVariantOf('acme', 'acme--dark')).toBe(true);
    expect(isVariantOf('acme', 'acmex--dark')).toBe(false);
    expect(isVariantOf('acme', 'acme')).toBe(false);
    expect(isVariantOf('acme', 'default')).toBe(false);
  });

  it('a system id belongs to one tenant: a stored record claiming another tenant’s system is ignored and reported', () => {
    const log = vi.fn();
    // Both claim acme--x; the second is refused (and `globex--x` as a variant of acme is invalid anyway).
    const merged = mergeTenants(seedTenants, [{ id: 'acme', systemId: 'acme', systems: ['acme', 'acme--x'] }, { ...own('thief'), systems: ['thief', 'acme--x'] }], log);
    expect(merged.find((t) => t.id === 'acme')!.systems).toEqual(['acme', 'acme--x']);
    expect(merged.some((t) => t.id === 'thief')).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('"thief"'));
    // The built-in Default is shared: the seed tenants still on it (platform, globex) all list it.
    expect(merged.filter((t) => t.systems.includes('default')).map((t) => t.id)).toEqual(['platform', 'globex']);
    // A default system claimed by two tenants is refused too.
    const dup = mergeTenants(seedTenants, [own('one'), { ...own('two'), systemId: 'one', systems: ['one'] }], quiet);
    expect(dup.some((t) => t.id === 'two')).toBe(false);
  });

  it('withSystem adds a variant, and switches the default from the built-in once', () => {
    const seed = { id: 'acme', systemId: 'default', systems: ['default'] };
    expect(withSystem(seed, 'acme--dark')).toEqual({ systemId: 'default', systems: ['default', 'acme--dark'] });
    expect(withSystem({ ...seed, systems: ['default', 'acme--dark'] }, 'acme')).toEqual({ systemId: 'acme', systems: ['acme', 'acme--dark'] });
    expect(withSystem({ id: 'acme', systemId: 'acme', systems: ['acme', 'acme--dark'] }, 'acme--dark').systems).toEqual(['acme', 'acme--dark']);
  });
});

describe('a variant in the Studio', () => {
  it('creates a draft under <tenant>--<name> that registers only at its first publish, labelled "<tenant> - <label>"', async () => {
    ctx = tempStudio();
    const tenant = await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
    const id = await ctx.studio.createSystem(tenant, 'dark-brand', 'Dark brand');
    expect(id).toBe('initech--dark-brand');
    expect((await ctx.repository.getDraft(id))!.label).toBe('Dark brand');
    expect(await ctx.repository.getDraft('initech')).toBeUndefined();
    expect((await ctx.tenants.find('initech.localhost'))!.systems).toEqual(['default']);
    // The tenant is not touched by a draft, and the draft is reachable by resolveSystem while it is being created.
    expect(await ctx.studio.resolveSystem(tenant, id)).toBe(id);

    const version = await ctx.studio.publish(tenant, id, 'minor');
    expect(version).toBe('1.0.0');
    const after = (await ctx.tenants.find('initech.localhost'))!;
    // Only the variant joined; the tenant still renders the built-in default until its own system is published.
    expect(after).toMatchObject({ systemId: 'default', systems: ['default', id] });
    expect(ctx.changed).toEqual([id]);
    const published = parseArtifacts((await ctx.store.getVersion(id, '1.0.0'))!);
    expect(published.manifest).toMatchObject({ id, label: 'Initech - Dark brand', extends: 'default' });
  });

  it('publishing the default after a variant keeps the variant and puts the default first', async () => {
    const { tenant, variantId, studio, repository, tenants } = await withVariant();
    expect(tenant).toMatchObject({ systemId: 'initech', systems: ['initech', variantId] });
    expect(await repository.listTenants()).toEqual([{ ...initech, systemId: 'initech', systems: ['initech', variantId] }]);
    // Publishing the default again does not touch the record.
    await studio.publish(tenant, 'initech', 'minor');
    expect((await tenants.find('initech.localhost'))!.systems).toEqual(['initech', variantId]);
  });

  it('a seed tenant’s variant is stored as an override with the default still first', async () => {
    ctx = tempStudio();
    const acme = await ctx.tenants.forHost('acme.localhost');
    const id = await ctx.studio.createSystem(acme, 'dark', 'Dark');
    await ctx.studio.publish(acme, id, 'minor');
    expect(await ctx.repository.listTenants()).toEqual([{ id: 'acme', systemId: 'default', systems: ['default', 'acme--dark'] }]);
    await ctx.studio.startDraft(acme, 'acme', templateInput('default'));
    await ctx.studio.publish((await ctx.tenants.forHost('acme.localhost')), 'acme', 'minor');
    expect(await ctx.repository.listTenants()).toEqual([{ id: 'acme', systemId: 'acme', systems: ['acme', 'acme--dark'] }]);
  });

  it('versions, rollback and drafts are per system', async () => {
    const { tenant, variantId, studio, store, repository } = await withVariant();
    await studio.startDraft(tenant, variantId, seedInput({ primary: '#7C3AED', corner: 'pill', density: 'comfortable' }));
    expect(await studio.publish(tenant, variantId, 'minor')).toBe('1.1.0');
    expect(await store.listVersions(variantId)).toEqual(['1.0.0', '1.1.0']);
    expect(await store.listVersions('initech')).toEqual(['1.0.0']);
    expect((await repository.getVersion(variantId, '1.1.0'))!.input.label).toBe('Dark brand');

    await studio.rollback(tenant, variantId, '1.0.0');
    expect(await store.getCurrent(variantId)).toBe('1.0.0');
    expect(await store.getCurrent('initech')).toBe('1.0.0');
    expect((await studio.versions(tenant, variantId)).map((v) => `${v.version}${v.current ? '*' : ''}`)).toEqual(['1.1.0', '1.0.0*']);
    // The default system never saw the variant's draft.
    expect((await repository.getDraft('initech'))!.flow).toBe('seed');
    await expect(studio.rollback(tenant, variantId, '9.9.9')).rejects.toBeInstanceOf(StudioError);
  });

  it('refuses duplicate, invalid and over-limit names', async () => {
    const { tenant, variantId, studio } = await withVariant();
    await expect(studio.createSystem(tenant, 'dark-brand', 'Again')).rejects.toThrow(/already exists/);
    await expect(studio.createSystem(tenant, 'Dark', 'x')).rejects.toBeInstanceOf(StudioError);
    await expect(studio.createSystem(tenant, 'a--b', 'x')).rejects.toBeInstanceOf(StudioError);
    await expect(studio.createSystem(tenant, '', 'x')).rejects.toBeInstanceOf(StudioError);
    expect(variantId).toBe('initech--dark-brand');
    // A draft that already exists blocks the name too.
    await studio.createSystem(tenant, 'pending', 'Pending');
    await expect(studio.createSystem(tenant, 'pending', 'Pending')).rejects.toThrow(/already exists/);
  });

  it('resolveSystem never returns a system the tenant does not own', async () => {
    const { tenant, variantId, studio, repository } = await withVariant();
    expect(await studio.resolveSystem(tenant, undefined)).toBe('initech');
    expect(await studio.resolveSystem(tenant, '')).toBe('initech');
    expect(await studio.resolveSystem(tenant, 'initech')).toBe('initech');
    expect(await studio.resolveSystem(tenant, variantId)).toBe(variantId);
    for (const foreign of ['default', 'acme', 'acme--dark', 'initech--', 'initech--A', 'initechx--dark', '../x', 'initech--x/../..', 'initech--unknown']) {
      expect(await studio.resolveSystem(tenant, foreign), foreign).toBeUndefined();
    }
    // An unregistered variant is reachable only while a draft for it exists.
    await repository.saveDraft('initech--wip', { ...templateInput('default'), updatedAt: '2026-11-20T10:00:00Z' });
    expect(await studio.resolveSystem(tenant, 'initech--wip')).toBe('initech--wip');
    // Another tenant's registered system is not this tenant's, even if the id is well formed for them.
    const acme = await ctx.tenants.forHost('acme.localhost');
    expect(await studio.resolveSystem(acme, variantId)).toBeUndefined();
  });

  it('publish and rollback of one system are serialised by its lock; different systems do not wait for each other', async () => {
    const { tenant, variantId, studio, repository, store } = await withVariant();
    // The same system: two publishes run one after the other (versions 1.1.0 and 1.2.0, never a clash).
    const same = await Promise.all([studio.publish(tenant, variantId, 'minor'), studio.publish(tenant, variantId, 'minor')]);
    expect([...same].sort()).toEqual(['1.1.0', '1.2.0']);
    // Another system's lock is independent: while one holds its lock, the other can still run.
    let release!: () => void;
    const held = repository.withLock('initech', () => new Promise<void>((resolve) => (release = resolve)));
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    expect(await studio.publish(tenant, variantId, 'minor')).toBe('1.3.0');
    release();
    await held;
    expect(await store.listVersions(variantId)).toEqual(['1.0.0', '1.1.0', '1.2.0', '1.3.0']);
  });

  it('fonts are namespaced by system: family, public URL and cleanup', async () => {
    const { tenant, variantId, studio, fonts, store } = await withVariant();
    await studio.setFont(tenant, variantId, { name: 'Brand Sans', fallback: 'system', bytes: woff2Bytes(64, 1) });
    await studio.publish(tenant, variantId, 'minor');
    const manifest = parseArtifacts((await store.getVersion(variantId, '1.1.0'))!).manifest;
    expect(manifest.fonts).toEqual([
      { family: 'ds-initech--dark-brand-brand-sans', src: expect.stringMatching(/^\/fonts\/initech--dark-brand\/[0-9a-f]{64}\.woff2$/), display: 'swap' },
    ]);
    const sha = /([0-9a-f]{64})/.exec(manifest.fonts![0].src)![1];
    expect(await fonts.get(variantId, sha)).toBeDefined();
    // Not in the default system's namespace.
    expect(await fonts.get('initech', sha)).toBeUndefined();
    expect(await fonts.getDraft('initech', sha)).toBeUndefined();
  });

  it('a variant draft keeps its label when it is started again', async () => {
    const { tenant, variantId, studio, repository } = await withVariant();
    await studio.startDraft(tenant, variantId, seedInput({ primary: '#0F766E', corner: 'pill', density: 'compact' }));
    expect((await repository.getDraft(variantId))!.label).toBe('Dark brand');
  });
});

describe('recompile', () => {
  it('recompiles every system of every tenant, variants included', async () => {
    const { tenant, variantId, store, repository, tenants } = await withVariant();
    void tenant;
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { canonicalVersion } = await import('@brewflocktechnologies-ui/design-tokens');
    for (const id of ['initech', variantId]) {
      const file = path.join(ctx.dir, 'ds', id, '1.0.0', 'manifest.json');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(`"canonicalVersion": "${canonicalVersion}"`, '"canonicalVersion": "0.9.0"'));
    }
    const outcomes = await recompileAll({ store, repository, presets, tenants });
    expect(outcomes).toEqual([
      { tenantId: 'initech', systemId: 'initech', status: 'published', from: '1.0.0', to: '1.0.1' },
      { tenantId: 'initech', systemId: variantId, status: 'published', from: '1.0.0', to: '1.0.1' },
    ]);
    // The variant's label survives (it is part of its recorded input).
    expect(parseArtifacts((await store.getVersion(variantId, '1.0.1'))!).manifest.label).toBe('Initech - Dark brand');
    expect((await recompileAll({ store, repository, presets, tenants })).map((o) => o.status)).toEqual(['up-to-date', 'up-to-date']);
  });
});

describe('catalogue', () => {
  it('lists every system of a tenant as kind tenant, default true for its own id and false for variants, labelled "<tenant> - <label>"', async () => {
    const { variantId, store, tenants } = await withVariant();
    await store.publishVersion('default', '1.0.0', {
      'tokens.css': ':root{}',
      'tokens.json': '{}',
      'manifest.json': JSON.stringify({ id: 'default', version: '1.0.0', label: 'Default', canonicalVersion: '1.1.0' }),
    });
    await store.setCurrent('default', '1.0.0');
    const api = createCatalogApi({ store, tenants, token: () => 'T'.repeat(40), builtIns: builtInKinds, log: quiet });
    const response = await api(new Request('http://localhost:3000/api/design-systems', { headers: { authorization: `Bearer ${'T'.repeat(40)}` } }));
    const body = (await response.json()) as CatalogResponse;
    expect(body.systems.map((s) => `${s.id}:${s.kind}`)).toEqual(['default:preset', 'initech:tenant', `${variantId}:tenant`]);
    const [, def, variant] = body.systems;
    expect(def).toMatchObject({ default: true, tenant: { id: 'initech', name: 'Initech', host: 'initech.localhost' } });
    expect(variant).toMatchObject({ id: variantId, label: 'Initech - Dark brand', default: false, tenant: { id: 'initech', name: 'Initech', host: 'initech.localhost' } });
    // Presets carry neither tenant nor default.
    expect(body.systems[0]).not.toHaveProperty('default');
    expect(body.systems[0]).not.toHaveProperty('tenant');
  });
});

describe('themes gallery', () => {
  it('lists a card per system, a tenant’s default first, with stable keys for the default', async () => {
    const { variantId, store, tenants } = await withVariant();
    const entries = await listThemes({ tenants, store, log: quiet });
    const mine = entries.filter((e) => e.tenant.id === 'initech');
    expect(mine.map((e) => [e.key, e.systemId, e.default, e.own, e.problem])).toEqual([
      ['initech', 'initech', true, true, undefined],
      [variantId, variantId, false, true, undefined],
    ]);
    expect(mine[1].colors).toBeDefined();
    // Seed tenants keep their single card each.
    expect(entries.filter((e) => e.tenant.id === 'platform')).toHaveLength(1);
  });
});

describe('embed registry', () => {
  it('resolves every system of a tenant with its own system to that tenant, and nothing else', async () => {
    const { variantId, repository, tenants } = await withVariant();
    const registry = createStudioEmbedRegistry({ tenants, repository, allowLocalhost: true });
    const service = createEmbedSettingsService({ repository, allowLocalhost: true });
    await service.addOrigin((await tenants.find('initech.localhost'))!, 'https://shop.initech.example');
    const viaDefault = (await registry.bySystem('initech'))!;
    const viaVariant = (await registry.bySystem(variantId))!;
    expect(viaVariant).toEqual(viaDefault);
    expect(viaDefault).toMatchObject({ tenantId: 'initech', systemId: 'initech', systemIds: [variantId], allowedOrigins: ['https://shop.initech.example'] });
    expect(await registry.byId('initech')).toEqual(viaDefault);
    expect(await registry.bySystem('default')).toBeUndefined();
    expect(await registry.bySystem('initech--nope')).toBeUndefined();
    expect(await registry.bySystem('acme--dark')).toBeUndefined();
  });

  it('a tenant still on the built-in default embeds nothing, not even a published variant', async () => {
    ctx = tempStudio();
    const acme = await ctx.tenants.forHost('acme.localhost');
    const id = await ctx.studio.createSystem(acme, 'dark', 'Dark');
    await ctx.studio.publish(acme, id, 'minor');
    const registry = createStudioEmbedRegistry({ tenants: ctx.tenants, repository: ctx.repository, allowLocalhost: true });
    expect(await registry.bySystem(id)).toBeUndefined();
    expect(await registry.byId('acme')).toBeUndefined();
  });

  it('embedOwner: the built-in default belongs to nobody; a variant belongs to its tenant', () => {
    const tenants = [...seedTenants, own('wonka', ['wonka', 'wonka--kids']), own('other')];
    expect(embedOwner(tenants, 'wonka--kids')?.id).toBe('wonka');
    expect(embedOwner(tenants, 'wonka')?.id).toBe('wonka');
    expect(embedOwner(tenants, 'default')).toBeUndefined();
    expect(embedOwner(tenants, 'other--kids')).toBeUndefined();
  });
});
