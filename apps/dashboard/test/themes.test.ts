/**
 * The admin themes gallery's data (server/themes.ts): every registered tenant with the design system it renders,
 * its current version and a few colours per mode, and one broken tenant never hides the rest.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseArtifacts, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { listThemes } from '../src/server/themes';
import { seedInput } from '../src/server/studio/inputs';
import { tempStudio } from './helpers';

let ctx: ReturnType<typeof tempStudio>;
afterEach(() => ctx?.cleanup());

const base = findSystem('default') as DesignSystem;

/** Puts a complete system straight into the store (what `pnpm tokens` seeds for the built-ins). */
async function put(id: string, brand?: string) {
  const tokens = brand
    ? { light: { ...base.tokens.light, 'color.brand.background': brand }, dark: { ...base.tokens.dark, 'color.brand.background': brand } }
    : base.tokens;
  await ctx.store.publishVersion(id, '1.0.0', {
    'tokens.css': ':root{}',
    'tokens.json': JSON.stringify(tokens),
    'manifest.json': JSON.stringify({ ...base.manifest, id, version: '1.0.0', label: id }),
  });
  await ctx.store.setCurrent(id, '1.0.0');
}

const themes = (log: (message: string, error?: unknown) => void = () => undefined) => listThemes({ tenants: ctx.tenants, store: ctx.store, log });

describe('listThemes', () => {
  it('lists every registered tenant in registry order with the system it renders, its version and its colours per mode', async () => {
    ctx = tempStudio();
    await put('default');
    await put('acme', '#C2410C');
    await put('globex', '#BE185D');
    // acme and globex have published their own systems (what a first Studio publish stores).
    await ctx.repository.saveTenant({ id: 'acme', systemId: 'acme' });
    await ctx.repository.saveTenant({ id: 'globex', systemId: 'globex' });
    const entries = await themes();

    expect(entries.map((e) => e.tenant.id)).toEqual(['platform', 'acme', 'globex']);
    expect(entries.map((e) => `${e.systemId}@${e.version}`)).toEqual(['default@1.0.0', 'acme@1.0.0', 'globex@1.0.0']);
    expect(entries.map((e) => e.own)).toEqual([false, true, true]);
    expect(entries.every((e) => !e.problem)).toBe(true);
    expect(entries[1].colors).toEqual({
      light: { brand: '#C2410C', canvas: base.tokens.light['color.surface.canvas'], text: base.tokens.light['color.foreground.1'] },
      dark: { brand: '#C2410C', canvas: base.tokens.dark['color.surface.canvas'], text: base.tokens.dark['color.foreground.1'] },
    });
  });

  it('shows a tenant that has not published yet as rendering a built-in, and its own system once it has', async () => {
    ctx = tempStudio();
    await put('default');
    const tenant = await ctx.studio.createTenant({ id: 'newco', name: 'New Co', host: 'newco.localhost' });

    const before = (await themes()).find((e) => e.tenant.id === 'newco')!;
    expect(before).toMatchObject({ systemId: 'default', version: '1.0.0', own: false });

    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#7C3AED', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    const after = (await themes()).find((e) => e.tenant.id === 'newco')!;
    expect(after).toMatchObject({ systemId: 'newco', version: '1.0.0', own: true, tenant: { name: 'New Co', host: 'newco.localhost' } });
    const published = parseArtifacts((await ctx.store.getVersion('newco', '1.0.0'))!).tokens;
    expect(after.colors?.light.brand).toBe(published.light['color.brand.background']);
    expect(after.colors?.dark.brand).toBe(published.dark['color.brand.background']);
    expect(after.colors?.light.brand).not.toBe(base.tokens.light['color.brand.background']);
  });

  it('follows a rollback: the colours and version are the current ones', async () => {
    ctx = tempStudio();
    await put('default');
    const tenant = await ctx.studio.createTenant({ id: 'newco', name: 'New Co', host: 'newco.localhost' });
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#7C3AED', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#0F766E', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    const second = (await themes()).find((e) => e.tenant.id === 'newco')!;
    expect(second.version).toBe('1.1.0');

    await ctx.studio.rollback(tenant, tenant.id, '1.0.0');
    const rolledBack = (await themes()).find((e) => e.tenant.id === 'newco')!;
    expect(rolledBack.version).toBe('1.0.0');
    expect(rolledBack.colors?.light.brand).not.toBe(second.colors?.light.brand);
  });

  it('names the problem for a tenant whose system has no published version, and still lists the others', async () => {
    ctx = tempStudio(); // nothing published: every tenant's system is missing
    const entries = await themes();
    expect(entries.map((e) => e.tenant.id)).toEqual(['platform', 'acme', 'globex']);
    expect(entries.every((e) => e.version === undefined && e.colors === undefined)).toBe(true);
    expect(entries[1].problem).toBe('default has no published version');

    await put('default');
    await ctx.repository.saveTenant({ id: 'acme', systemId: 'acme' });
    const partly = await themes();
    expect(partly[0]).toMatchObject({ version: '1.0.0' });
    expect(partly[0].problem).toBeUndefined();
    expect(partly[1].problem).toBe('acme has no published version');
  });

  it('survives an unreadable system: that tenant says so and is logged, the rest list normally', async () => {
    ctx = tempStudio();
    await put('default');
    await put('acme');
    await ctx.repository.saveTenant({ id: 'acme', systemId: 'acme' });
    writeFileSync(join(ctx.dir, 'ds', 'acme', '1.0.0', 'tokens.json'), '{not json');
    const logged: string[] = [];
    const entries = await themes((message) => logged.push(message));

    expect(entries.find((e) => e.tenant.id === 'acme')).toMatchObject({ systemId: 'acme', problem: 'acme could not be read' });
    expect(entries.find((e) => e.tenant.id === 'platform')).toMatchObject({ version: '1.0.0' });
    expect(logged).toEqual(['[themes] cannot read the design system "acme" of "acme"']);
  });
});
