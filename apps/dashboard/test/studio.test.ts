import { afterEach, describe, expect, it } from 'vitest';
import { canonicalVersion, parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { PublishBlockedError } from '@brewflocktechnologies-ui/design-tokens/compile';
import { importInput, mappingChoices, seedInput, sourcePaths, templateInput } from '../src/server/studio/inputs';
import { StudioError } from '../src/server/studio/studio';
import { figmaDark, figmaLight, figmaMapping, fixture, initech, tempStudio, woff2Bytes } from './helpers';

const seed = seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' });
const shadcn = () => importInput('shadcn', { format: 'shadcn-css', css: fixture('shadcn-low-contrast.css') }, 'default');
const figma = () => importInput('dtcg', { format: 'dtcg', modes: { light: figmaLight(), dark: figmaDark() } }, 'default');

let ctx: ReturnType<typeof tempStudio>;
afterEach(() => ctx?.cleanup());

async function onboarded() {
  ctx = tempStudio();
  const tenant = await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
  return { ...ctx, tenant };
}

describe('onboarding', () => {
  it('registers a tenant host that renders the platform default until its first publish', async () => {
    const { tenant, tenants } = await onboarded();
    expect(tenant).toEqual({ ...initech, systemId: 'default' });
    expect(await tenants.forHost('initech.localhost:3100')).toEqual(tenant);
  });

  it('refuses duplicate ids or hosts and invalid records', async () => {
    const { studio } = await onboarded();
    await expect(studio.createTenant({ id: 'initech', name: 'Again', host: 'other.localhost' })).rejects.toThrow(/already exists/);
    await expect(studio.createTenant({ id: 'other', name: 'Other', host: 'acme.localhost' })).rejects.toThrow(/already belongs/);
    await expect(studio.createTenant({ id: 'default', name: 'M', host: 'm.localhost' })).rejects.toBeInstanceOf(StudioError);
  });
});

describe('drafts', () => {
  it('needs a draft before working on one', async () => {
    const { studio, tenant } = await onboarded();
    expect(await studio.compileDraft(tenant, tenant.id)).toBeUndefined();
    await expect(studio.publish(tenant, tenant.id, 'minor')).rejects.toThrow(/Start a draft first/);
  });

  it('a template draft is the preset under the tenant id, optionally with its brand replaced', async () => {
    const { studio, tenant } = await onboarded();
    await studio.startDraft(tenant, tenant.id, templateInput('default'));
    const plain = (await studio.compileDraft(tenant, tenant.id))!;
    expect(plain.result.report.passed).toBe(true);
    expect(plain.result.system!.manifest).toMatchObject({ id: 'initech', extends: 'default', version: '1.0.0' });

    await studio.startDraft(tenant, tenant.id, templateInput('default', '#B91C1C'));
    const branded = (await studio.compileDraft(tenant, tenant.id))!;
    expect(branded.result.system!.tokens.light['color.brand.background']).toBe('#B91C1C');
    expect(branded.result.system!.manifest.origins.dark['color.brand.background']).toBe('generated');
  });

  it('starting again replaces source, pins and mapping, but keeps the font', async () => {
    const { studio, tenant, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, shadcn());
    await studio.setFont(tenant, tenant.id, { name: 'Brand Sans', fallback: 'system', bytes: woff2Bytes() });
    await studio.applyAllFixes(tenant, tenant.id);
    await studio.startDraft(tenant, tenant.id, seed);
    const draft = (await repository.getDraft('initech'))!;
    expect(draft.flow).toBe('seed');
    expect(draft.pins).toBeUndefined();
    expect(draft.font?.name).toBe('Brand Sans');
  });
});

describe('mapping (Figma-style DTCG export)', () => {
  it('lists the non-canonical source paths, maps them, and keeps canonical-named paths mapped as themselves', async () => {
    const { studio, tenant, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, figma());
    const before = (await studio.compileDraft(tenant, tenant.id))!;
    expect(before.result.report.unmapped).toEqual(expect.arrayContaining(Object.keys(figmaMapping)));
    expect(sourcePaths(before.draft.source).canonical).toEqual(['color.brand.background', 'color.foreground.on-brand']);

    await studio.setMapping(tenant, tenant.id, figmaMapping);
    const draft = (await repository.getDraft('initech'))!;
    expect(mappingChoices(draft.mapping)).toEqual(figmaMapping);
    const { result } = (await studio.compileDraft(tenant, tenant.id))!;
    expect(result.report.errors).toEqual([]);
    expect(result.report.unmapped.some((p) => p in figmaMapping)).toBe(false);
    const { light, dark } = result.system!.tokens;
    // Aliases resolved through the primitives, structured sRGB colours normalised.
    expect(light['color.brand.background']).toBe('#4F46E5');
    expect(light['color.brand.foreground']).toBe('#4338CA');
    expect(dark['color.foreground.on-brand']).toBe('#1E1B4B');
    expect(light['radius.control']).toBe('6px');
    expect(result.report.passed).toBe(true);
  });

  it('rejects rows that are not unmapped paths of this source, unknown targets and duplicate targets', async () => {
    const { studio, tenant } = await onboarded();
    await studio.startDraft(tenant, tenant.id, figma());
    await expect(studio.setMapping(tenant, tenant.id, { 'no.such.path': 'color.brand.foreground' })).rejects.toThrow(/not an unmapped token/);
    await expect(studio.setMapping(tenant, tenant.id, { 'brand.outline': 'color.brand.nope' })).rejects.toThrow(/not a canonical token/);
    await expect(studio.setMapping(tenant, tenant.id, { 'brand.outline': 'color.brand.stroke', 'brand.text-link': 'color.brand.stroke' })).rejects.toThrow(
      /both mapped to color\.brand\.stroke/,
    );
  });

  it('has nothing to map for a seed draft', async () => {
    const { studio, tenant } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    await expect(studio.setMapping(tenant, tenant.id, {})).rejects.toThrow(/no unmapped source tokens/);
  });
});

describe('contrast fixes (shadcn import that fails the gate)', () => {
  it('apply all: pins the joint fix plan, and the draft then passes', async () => {
    const { studio, tenant, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, shadcn());
    const failing = (await studio.compileDraft(tenant, tenant.id))!.result.report;
    expect(failing.passed).toBe(false);
    expect(failing.fix?.passed).toBe(true);

    await studio.applyAllFixes(tenant, tenant.id);
    const draft = (await repository.getDraft('initech'))!;
    expect(draft.pins).toEqual({ light: failing.fix!.patches.light, dark: failing.fix!.patches.dark });
    expect((await studio.compileDraft(tenant, tenant.id))!.result.report.passed).toBe(true);
    await expect(studio.applyAllFixes(tenant, tenant.id)).rejects.toThrow(/nothing to fix/);
  });

  it('apply one: pins the compiler’s suggestion for that pair only', async () => {
    const { studio, tenant, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, shadcn());
    const { suggestions } = (await studio.compileDraft(tenant, tenant.id))!.result.report;
    const first = suggestions[0];
    await studio.applyFix(tenant, tenant.id, { mode: first.mode, fg: first.fg, bg: first.bg });
    expect((await repository.getDraft('initech'))!.pins).toEqual({ light: {}, dark: {}, [first.mode]: { [first.token]: first.suggested } });
    await expect(studio.applyFix(tenant, tenant.id, { mode: 'light', fg: 'color.foreground.1', bg: 'color.surface.canvas' })).rejects.toThrow(/No suggested fix/);
  });
});

describe('publish and rollback', () => {
  it('a failing gate blocks publishing and writes nothing', async () => {
    const { studio, tenant, store, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, shadcn());
    await expect(studio.publish(tenant, tenant.id, 'minor')).rejects.toBeInstanceOf(PublishBlockedError);
    expect(await store.listVersions('initech')).toEqual([]);
    expect(await repository.getVersion('initech', '1.0.0')).toBeUndefined();
  });

  it('publishes 1.0.0, records its input, switches the tenant to its own system and reports the pointer move', async () => {
    const { studio, tenant, store, repository, tenants, changed } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    expect(await studio.publish(tenant, tenant.id, 'minor')).toBe('1.0.0');
    expect(await store.getCurrent('initech')).toBe('1.0.0');
    expect(await repository.getVersion('initech', '1.0.0')).toMatchObject({ reason: 'publish', canonicalVersion, input: seed });
    expect((await tenants.forHost('initech.localhost')).systemId).toBe('initech');
    expect(changed).toEqual(['initech']);
  });

  it('minor by default, major on request; rollback moves the pointer to a published version only', async () => {
    const { studio, tenant, store, changed } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    await studio.publish(tenant, tenant.id, 'minor');
    await studio.publish(tenant, tenant.id, 'minor');
    expect(await studio.publish(tenant, tenant.id, 'major')).toBe('2.0.0');
    await studio.rollback(tenant, tenant.id, '1.0.0');
    expect(await store.getCurrent('initech')).toBe('1.0.0');
    // A publish after a rollback still goes above every version.
    expect(await studio.publish(tenant, tenant.id, 'minor')).toBe('2.1.0');
    await expect(studio.rollback(tenant, tenant.id, '9.9.9')).rejects.toThrow(/not a published version/);
    expect(changed).toHaveLength(5);
    const rows = await studio.versions({ ...tenant, systemId: 'initech' }, 'initech');
    expect(rows.map((r) => [r.version, r.current])).toEqual([
      ['2.1.0', true],
      ['2.0.0', false],
      ['1.1.0', false],
      ['1.0.0', false],
    ]);
    expect(rows[0].record?.reason).toBe('publish');
  });
});

describe('publish order and failures', () => {
  it('a failing record write leaves the version written but not current, and the tenant unchanged; a retry publishes the next version', async () => {
    let failRecords = true;
    ctx = tempStudio({
      wrapRepository: (repo) =>
        new Proxy(repo, {
          get(target, prop, receiver) {
            if (prop === 'saveVersion' && failRecords) return async () => Promise.reject(new Error('EIO: disk failure'));
            const value = Reflect.get(target, prop, receiver);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        }),
    });
    const { studio, store, tenants, changed } = ctx;
    const tenant = await studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
    await studio.startDraft(tenant, tenant.id, seed);
    await expect(studio.publish(tenant, tenant.id, 'minor')).rejects.toThrow('EIO');
    expect(await store.listVersions('initech')).toEqual(['1.0.0']);
    expect(await store.getCurrent('initech')).toBeUndefined();
    expect((await tenants.forHost('initech.localhost')).systemId).toBe('default');
    expect(changed).toEqual([]);

    failRecords = false;
    expect(await studio.publish(tenant, tenant.id, 'minor')).toBe('1.1.0');
    expect(await store.getCurrent('initech')).toBe('1.1.0');
  });

  it('concurrent publishes are serialised: two distinct versions, and current is the later one', async () => {
    const { studio, tenant, store, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    const versions = await Promise.all([studio.publish(tenant, tenant.id, 'minor'), studio.publish(tenant, tenant.id, 'minor')]);
    expect(versions.sort()).toEqual(['1.0.0', '1.1.0']);
    expect(await store.getCurrent('initech')).toBe('1.1.0');
    expect(await repository.getVersion('initech', '1.0.0')).toBeDefined();
    expect(await repository.getVersion('initech', '1.1.0')).toBeDefined();
  });

  it('two Studio processes on the same storage publish one at a time (lock file)', async () => {
    const first = await onboarded();
    const second = tempStudio({ dir: first.dir });
    await first.studio.startDraft(first.tenant, first.tenant.id, seed);
    const versions = await Promise.all([first.studio.publish(first.tenant, first.tenant.id, 'minor'), second.studio.publish(first.tenant, first.tenant.id, 'major')]);
    expect(new Set(versions).size).toBe(2);
    expect(await first.store.listVersions('initech')).toHaveLength(2);
    expect(versions).toContain(await first.store.getCurrent('initech'));
  });

  it('a seed tenant’s first publish stores only its system id and system list overrides', async () => {
    ctx = tempStudio();
    const acme = await ctx.tenants.forHost('acme.localhost');
    await ctx.studio.startDraft(acme, acme.id, templateInput('default'));
    await ctx.studio.publish(acme, acme.id, 'minor');
    expect(await ctx.repository.listTenants()).toEqual([{ id: 'acme', systemId: 'acme', systems: ['acme'] }]);
    expect(await ctx.tenants.forHost('acme.localhost')).toEqual({ ...acme, systemId: 'acme', systems: ['acme'] });
  });
});

describe('fonts', () => {
  it('a draft font is private; publishing makes it public, lists it in the manifest and pins font.family.base', async () => {
    const { studio, tenant, store, fonts, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    await studio.setFont(tenant, tenant.id, { name: 'Brand Sans', fallback: 'serif', bytes: woff2Bytes() });
    const { sha256 } = (await repository.getDraft('initech'))!.font!;
    expect(await fonts.get('initech', sha256)).toBeUndefined();
    expect(await fonts.getDraft('initech', sha256)).toBeDefined();

    await studio.publish(tenant, tenant.id, 'minor');
    expect(await fonts.get('initech', sha256)).toBeDefined();
    const system = parseArtifacts((await store.getVersion('initech', '1.0.0'))!);
    expect(system.manifest.fonts).toEqual([{ family: 'ds-initech-brand-sans', src: `/fonts/initech/${sha256}.woff2`, display: 'swap' }]);
    expect(system.tokens.light['font.family.base']).toMatch(/^'ds-initech-brand-sans', Charter/);
    expect(system.manifest.origins.dark['font.family.base']).toBe('authored');
  });

  it('replaced fonts are collected unless a published version still uses them', async () => {
    const { studio, tenant, fonts, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    await studio.setFont(tenant, tenant.id, { name: 'First', fallback: 'system', bytes: woff2Bytes(64, 1) });
    const first = (await repository.getDraft('initech'))!.font!.sha256;
    await studio.setFont(tenant, tenant.id, { name: 'Used', fallback: 'system', bytes: woff2Bytes(64, 2) });
    const used = (await repository.getDraft('initech'))!.font!.sha256;
    expect(await fonts.getDraft('initech', first)).toBeUndefined();

    await studio.publish(tenant, tenant.id, 'minor');
    await studio.setFont(tenant, tenant.id, { name: 'Second', fallback: 'system', bytes: woff2Bytes(64, 3) });
    // 1.0.0 still uses the replaced font: it stays public, so a rollback keeps working.
    expect(await fonts.get('initech', used)).toBeDefined();
  });

  it('files of one name and different weights form a family; the manifest lists each and each becomes public', async () => {
    const { studio, tenant, store, fonts, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    // A file uploaded without a weight is the regular face once a bold one joins it.
    await studio.setFont(tenant, tenant.id, { name: 'Brewflock Sans', fallback: 'system', bytes: woff2Bytes(64, 21) });
    await studio.setFont(tenant, tenant.id, { name: 'brewflock sans', fallback: 'system', bytes: woff2Bytes(64, 22), weight: '700' });
    await studio.setFont(tenant, tenant.id, { name: 'Brewflock Sans', fallback: 'system', bytes: woff2Bytes(64, 23), weight: '600' });
    const draft = (await repository.getDraft('initech'))!.font!;
    expect(draft.name).toBe('Brewflock Sans');
    expect(draft.faces!.map((f) => f.weight).sort()).toEqual(['400', '600', '700']);

    await studio.publish(tenant, tenant.id, 'minor');
    const manifest = parseArtifacts((await store.getVersion('initech', '1.0.0'))!).manifest;
    expect(manifest.fonts!.map((f) => f.weight).sort()).toEqual(['400', '600', '700']);
    for (const face of draft.faces!) expect(await fonts.get('initech', face.sha256)).toBeDefined();
  });

  it('uploading the same weight again replaces that face; another name replaces the family', async () => {
    const { studio, tenant, fonts, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    await studio.setFont(tenant, tenant.id, { name: 'Brand', fallback: 'system', bytes: woff2Bytes(64, 31), weight: '400' });
    await studio.setFont(tenant, tenant.id, { name: 'Brand', fallback: 'system', bytes: woff2Bytes(64, 32), weight: '700' });
    const before = (await repository.getDraft('initech'))!.font!;
    expect(before.faces).toHaveLength(2);
    await studio.setFont(tenant, tenant.id, { name: 'Brand', fallback: 'system', bytes: woff2Bytes(64, 33), weight: '700' });
    const after = (await repository.getDraft('initech'))!.font!;
    expect(after.faces!.map((f) => f.weight)).toEqual(['400', '700']);
    // The replaced bold file is gone; the regular one stays.
    expect(await fonts.getDraft('initech', before.faces![1]!.sha256)).toBeUndefined();
    expect(await fonts.getDraft('initech', before.faces![0]!.sha256)).toBeDefined();

    await studio.setFont(tenant, tenant.id, { name: 'Other', fallback: 'system', bytes: woff2Bytes(64, 34), weight: '400' });
    expect((await repository.getDraft('initech'))!.font!.faces).toHaveLength(1);
    expect(await fonts.getDraft('initech', before.faces![0]!.sha256)).toBeUndefined();
  });

  it('a record written before families had several files still publishes and is kept', async () => {
    const { studio, tenant, store, repository, fonts } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    await studio.setFont(tenant, tenant.id, { name: 'Brand Sans', fallback: 'system', bytes: woff2Bytes(64, 41) });
    const draft = (await repository.getDraft('initech'))!;
    expect(draft.font!.faces).toBeUndefined();
    await studio.publish(tenant, tenant.id, 'minor');
    const fontsOut = parseArtifacts((await store.getVersion('initech', '1.0.0'))!).manifest.fonts!;
    expect(fontsOut).toEqual([{ family: 'ds-initech-brand-sans', src: `/fonts/initech/${draft.font!.sha256}.woff2`, display: 'swap' }]);
    expect(await fonts.get('initech', draft.font!.sha256)).toBeDefined();
  });

  it('the per-tenant quota is a clear error', async () => {
    const { studio, tenant, fonts } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    for (let i = 0; i < 10; i++) await fonts.putDraft('initech', woff2Bytes(64, i + 10));
    await expect(studio.setFont(tenant, tenant.id, { name: 'Eleventh', fallback: 'system', bytes: woff2Bytes(64, 99) })).rejects.toThrow(/at most 10 fonts/);
  });
});

describe('compile cache', () => {
  it('an unchanged draft is compiled once; any change compiles again', async () => {
    const { studio, tenant } = await onboarded();
    await studio.startDraft(tenant, tenant.id, seed);
    const first = (await studio.compileDraft(tenant, tenant.id))!.result;
    expect((await studio.compileDraft(tenant, tenant.id))!.result).toBe(first);
    await studio.startDraft(tenant, tenant.id, seedInput({ primary: '#0F766E', corner: 'rounded', density: 'compact' }));
    expect((await studio.compileDraft(tenant, tenant.id))!.result).not.toBe(first);
  });
});
