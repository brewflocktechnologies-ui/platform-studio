/**
 * Editing and deleting tenants and design systems in the Studio (the update and delete halves of the CRUD): what is
 * removed, what is kept, and what is refused. Runs on real filesystem stores in a temp dir.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmbedSettingsService, systemWidget } from '../src/server/studio/embed-settings';
import { defaultWidget } from '../src/server/studio/widget';
import { seedInput } from '../src/server/studio/inputs';
import { StudioError } from '../src/server/studio/studio';
import { initech, tempStudio, woff2Bytes } from './helpers';

let ctx: ReturnType<typeof tempStudio>;
afterEach(() => ctx?.cleanup());

const seed = seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' });

/** Initech with a published default system (and font), a published variant, a draft-only variant and an embed secret. */
async function populated() {
  ctx = tempStudio();
  const tenant = await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
  await ctx.studio.startDraft(tenant, 'initech', seed);
  await ctx.studio.setFont(tenant, 'initech', { name: 'Brand Sans', fallback: 'system', bytes: woff2Bytes() });
  await ctx.studio.publish(tenant, 'initech', 'minor');
  const registered = (await ctx.tenants.find('initech.localhost'))!;
  const published = await ctx.studio.createSystem(registered, 'dark-brand', 'Dark brand');
  await ctx.studio.publish(registered, published, 'minor');
  const pending = await ctx.studio.createSystem((await ctx.tenants.find('initech.localhost'))!, 'pending', 'Pending');
  const embed = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: true });
  await embed.addOrigin(registered, 'http://localhost:8080');
  await embed.issueKey(registered);
  return { tenant: (await ctx.tenants.find('initech.localhost'))!, published, pending };
}

describe('update a tenant', () => {
  it('changes the name and host, never the id or the design systems', async () => {
    const { tenant, published } = await populated();
    const saved = await ctx.studio.updateTenant('initech', { name: 'Initech Inc', host: 'initech.example.test' });
    expect(saved).toMatchObject({ id: 'initech', name: 'Initech Inc', host: 'initech.example.test', systems: ['initech', published] });
    const found = await ctx.tenants.find('initech.example.test');
    expect(found).toMatchObject({ id: 'initech', name: 'Initech Inc', systemId: 'initech', systems: tenant.systems });
    expect(await ctx.tenants.find('initech.localhost')).toBeUndefined();
  });

  it('refuses a host another tenant has, an invalid host or name, and an unknown tenant; nothing changes', async () => {
    await populated();
    await ctx.studio.createTenant({ id: 'hooli', name: 'Hooli', host: 'hooli.localhost' });
    await expect(ctx.studio.updateTenant('initech', { name: 'X', host: 'hooli.localhost' })).rejects.toThrow(/already belongs/);
    await expect(ctx.studio.updateTenant('initech', { name: 'X', host: 'http://x' })).rejects.toBeInstanceOf(StudioError);
    await expect(ctx.studio.updateTenant('initech', { name: '', host: 'initech.localhost' })).rejects.toBeInstanceOf(StudioError);
    await expect(ctx.studio.updateTenant('nobody', { name: 'X', host: 'nobody.localhost' })).rejects.toThrow(/no tenant/);
    expect(await ctx.tenants.find('initech.localhost')).toMatchObject({ name: 'Initech' });
  });

  it('keeping its own host is not a clash', async () => {
    await populated();
    await expect(ctx.studio.updateTenant('initech', { name: 'Renamed', host: 'initech.localhost' })).resolves.toMatchObject({ name: 'Renamed' });
  });
});

describe('delete a tenant', () => {
  it('removes every design system, draft, version record, font, embed setting and the record itself', async () => {
    const { published, pending } = await populated();
    const fontSha = (await ctx.repository.getDraft('initech'))!.font!.sha256;
    expect(await ctx.fonts.get('initech', fontSha)).toBeDefined();
    ctx.changed.length = 0;

    await ctx.studio.deleteTenant('initech');

    expect(await ctx.tenants.find('initech.localhost')).toBeUndefined();
    expect(await ctx.repository.listTenants()).toEqual([]);
    expect(await ctx.store.listSystems()).toEqual([]);
    for (const id of ['initech', published, pending]) {
      expect(await ctx.repository.getDraft(id), id).toBeUndefined();
      expect(await ctx.store.listVersions(id), id).toEqual([]);
      expect(await ctx.store.getCurrent(id), id).toBeUndefined();
      expect(await ctx.repository.getVersion(id, '1.0.0'), id).toBeUndefined();
    }
    expect(await ctx.fonts.get('initech', fontSha)).toBeUndefined();
    expect(await ctx.fonts.getDraft('initech', fontSha)).toBeUndefined();
    expect(await ctx.repository.getEmbedSettings('initech')).toEqual({ allowedOrigins: [], keys: [] });
    expect(existsSync(join(ctx.dir, 'studio', 'embed', 'initech.json'))).toBe(false);
    // Every worker is told, so none keeps serving a deleted system's pointer.
    expect([...ctx.changed].sort()).toEqual(['initech', published, pending].sort());
  });

  it('leaves other tenants alone, even one whose id starts the same', async () => {
    await populated();
    const other = await ctx.studio.createTenant({ id: 'initech-two', name: 'Initech Two', host: 'two.localhost' });
    await ctx.studio.startDraft(other, 'initech-two', seed);
    await ctx.studio.publish(other, 'initech-two', 'minor');
    await ctx.studio.deleteTenant('initech');
    expect(await ctx.store.listSystems()).toEqual(['initech-two']);
    expect(await ctx.repository.getDraft('initech-two')).toBeDefined();
    expect(await ctx.tenants.find('two.localhost')).toMatchObject({ id: 'initech-two' });
  });

  it('refuses the platform’s own tenant and an unknown one', async () => {
    ctx = tempStudio();
    await expect(ctx.studio.deleteTenant('platform')).rejects.toThrow(/part of the platform/);
    await expect(ctx.studio.deleteTenant('nobody')).rejects.toThrow(/no tenant/);
    expect((await ctx.tenants.all()).some((t) => t.id === 'platform')).toBe(true);
  });

  it('a tenant that never published can be deleted, and the id can be registered again from scratch', async () => {
    ctx = tempStudio();
    await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
    await ctx.studio.deleteTenant('initech');
    expect(await ctx.tenants.find('initech.localhost')).toBeUndefined();
    const again = await ctx.studio.createTenant({ id: initech.id, name: 'Initech again', host: initech.host });
    expect(again).toMatchObject({ systemId: 'default', systems: ['default'] });
    expect(await ctx.repository.getEmbedSettings('initech')).toEqual({ allowedOrigins: [], keys: [] });
  });

  it('deleting twice is safe: the second attempt only reports that the tenant is gone', async () => {
    await populated();
    await ctx.studio.deleteTenant('initech');
    await expect(ctx.studio.deleteTenant('initech')).rejects.toThrow(/no tenant/);
  });
});

describe('rename a design system', () => {
  it('changes a variant’s label in its draft, and the published manifest follows at the next publish', async () => {
    const { tenant, published } = await populated();
    await ctx.studio.renameSystem(tenant, published, 'Night');
    expect((await ctx.repository.getDraft(published))!.label).toBe('Night');
    expect((await ctx.repository.getDraft(published))!.source).toBeDefined();
    await ctx.studio.publish(tenant, published, 'minor');
    const manifest = JSON.parse((await ctx.store.getVersion(published, '1.1.0'))!['manifest.json']) as { label: string };
    expect(manifest.label).toBe('Initech - Night');
  });

  it('the tenant’s own system is renamed by renaming the tenant, and a system without a draft is refused', async () => {
    const { tenant } = await populated();
    await expect(ctx.studio.renameSystem(tenant, 'initech', 'X')).rejects.toThrow(/rename Initech instead/);
    await expect(ctx.studio.renameSystem(tenant, 'initech--ghost', 'X')).rejects.toBeInstanceOf(StudioError);
  });
});

describe('delete a design system', () => {
  it('removes a published variant everywhere and drops it from the tenant, keeping the rest', async () => {
    const { tenant, published, pending } = await populated();
    expect(tenant.systems).toEqual(['initech', published]);
    ctx.changed.length = 0;

    await ctx.studio.deleteSystem(tenant, published);

    expect(await ctx.store.listSystems()).toEqual(['initech']);
    expect(await ctx.store.listVersions(published)).toEqual([]);
    expect(await ctx.repository.getDraft(published)).toBeUndefined();
    expect(await ctx.repository.getVersion(published, '1.0.0')).toBeUndefined();
    expect((await ctx.tenants.find('initech.localhost'))!.systems).toEqual(['initech']);
    expect(ctx.changed).toEqual([published]);
    // The default system and the other draft are untouched.
    expect(await ctx.store.getCurrent('initech')).toBe('1.0.0');
    expect(await ctx.repository.getDraft('initech')).toBeDefined();
    expect(await ctx.repository.getDraft(pending)).toBeDefined();
  });

  it('removes a draft that was never published, and the name can be used again', async () => {
    const { tenant, pending } = await populated();
    await ctx.studio.deleteSystem(tenant, pending);
    expect(await ctx.repository.getDraft(pending)).toBeUndefined();
    expect(await ctx.studio.resolveSystem(tenant, pending)).toBeUndefined();
    await expect(ctx.studio.createSystem(tenant, 'pending', 'Pending again')).resolves.toBe(pending);
  });

  it('its own chat widget settings go with it (in the delete itself), and the other systems keep theirs', async () => {
    const { tenant, published } = await populated();
    const embed = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: true });
    const own = defaultWidget();
    own.chat = { ...own.chat, brand: 'Default brand' };
    const variant = defaultWidget();
    variant.chat = { ...variant.chat, brand: 'Dark brand' };
    await embed.saveWidget(tenant, own);
    await embed.saveWidget(tenant, variant, published);
    const before = await embed.get(tenant);

    await ctx.studio.deleteSystem(tenant, published);

    const after = await embed.get(tenant);
    expect(after.systemWidgets).toBeUndefined();
    expect({ ...after, systemWidgets: before.systemWidgets }).toEqual(before);
    // A variant created again under the same name follows the default system's settings, not the deleted one's.
    const again = await ctx.studio.createSystem((await ctx.tenants.find('initech.localhost'))!, 'dark-brand', 'Dark brand v2');
    await ctx.studio.publish((await ctx.tenants.find('initech.localhost'))!, again, 'minor');
    expect(systemWidget(await embed.get(tenant), (await ctx.tenants.find('initech.localhost'))!, again)).toEqual({ widget: own, own: false });
  });

  it('a re-created variant starts again at 1.0.0 with nothing of the old one', async () => {
    const { tenant, published } = await populated();
    await ctx.studio.deleteSystem(tenant, published);
    const again = await ctx.studio.createSystem((await ctx.tenants.find('initech.localhost'))!, 'dark-brand', 'Dark brand v2');
    expect(again).toBe(published);
    expect(await ctx.studio.publish((await ctx.tenants.find('initech.localhost'))!, again, 'minor')).toBe('1.0.0');
  });

  it('the tenant’s own design system cannot be deleted alone', async () => {
    const { tenant } = await populated();
    await expect(ctx.studio.deleteSystem(tenant, 'initech')).rejects.toThrow(/delete the tenant/);
    await expect(ctx.studio.deleteSystem(tenant, 'default')).rejects.toBeInstanceOf(StudioError);
    expect(await ctx.store.getCurrent('initech')).toBe('1.0.0');
  });

  it('only a variant of this tenant: another tenant’s system is refused and kept', async () => {
    const { tenant } = await populated();
    const other = await ctx.studio.createTenant({ id: 'hooli', name: 'Hooli', host: 'hooli.localhost' });
    const theirs = await ctx.studio.createSystem(other, 'dark', 'Dark');
    await expect(ctx.studio.deleteSystem(tenant, theirs)).rejects.toBeInstanceOf(StudioError);
    expect(await ctx.repository.getDraft(theirs)).toBeDefined();
  });
});

describe('the stores', () => {
  it('removeSystem is idempotent and leaves other systems and non-system folders alone', async () => {
    const { published } = await populated();
    await ctx.store.removeSystem(published);
    await ctx.store.removeSystem(published);
    await ctx.store.removeSystem('never-existed');
    expect(await ctx.store.listSystems()).toEqual(['initech']);
    expect(existsSync(join(ctx.dir, 'ds', 'fonts'))).toBe(true);
  });

  it('listSystemIds finds a tenant’s systems by drafts and by version records, and never another tenant’s', async () => {
    const { published, pending } = await populated();
    await ctx.studio.createTenant({ id: 'initech-two', name: 'Two', host: 'two.localhost' });
    await ctx.repository.saveDraft('initech-two', { ...(await ctx.repository.getDraft('initech'))! });
    expect(await ctx.repository.listSystemIds('initech')).toEqual(['initech', published, pending].sort());
    await ctx.repository.deleteSystemRecords(published);
    expect(await ctx.repository.listSystemIds('initech')).toEqual(['initech', pending].sort());
  });
});
