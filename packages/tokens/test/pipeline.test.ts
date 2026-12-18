import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  assertValidDeriveRules,
  canonicalDomains,
  canonicalTokenNames,
  canonicalTokens,
  canonicalVersion,
  colorModes,
  contrastPairs,
  contrastRatio,
  cssVarName,
  deriveMissing,
  deriveRules,
  evaluateContrast,
  luminance,
  parseOpaqueHex,
  parseArtifacts,
  tenantOfSystemId,
  presetList,
  rootTokenNames,
  systemSelector,
  systemWithoutModeSelector,
  variantSystemId,
  vendorContrastExceptions,
} from '../src/index';
import { builtInSystems, findSystem, presetTokens } from '../src/catalog';
import {
  assertCompleteCanonical,
  identityAdapter,
  mergeDtcg,
  type DtcgTree,
} from '../src/adapters';
import { artifactsFor, assembleSystem, baseLayer, builtInPrivileges, compileMode, missingTokens } from '../src/compile';
import { FsDesignSystemStore } from '../src/store-fs';

const root = resolve(__dirname, '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const json = (rel: string) => JSON.parse(read(rel)) as DtcgTree;
const themeSource = (id: string, mode: string) =>
  mergeDtcg(json(`sources/${id}/base.tokens.json`), json(`sources/${id}/${mode}.tokens.json`));
const flatValues = (tree: DtcgTree, prefix = ''): Record<string, string> =>
  Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    if (k.startsWith('$') || typeof v !== 'object' || v === null) return acc;
    const path = prefix ? `${prefix}.${k}` : k;
    return '$value' in v ? { ...acc, [path]: String(v.$value) } : { ...acc, ...flatValues(v as DtcgTree, path) };
  }, {});

const presetIds = presetList.map((p) => p.id);
const systemModes = builtInSystems.flatMap((s) => colorModes.map((mode) => [s.manifest.id, mode] as const));

describe('canonical schema', () => {
  it('has unique names and covers every architecture domain', () => {
    expect(new Set(canonicalTokenNames).size).toBe(canonicalTokenNames.length);
    for (const domain of canonicalDomains) {
      expect(canonicalTokens.some((t) => t.domain === domain), domain).toBe(true);
    }
  });

  it('maps names to --ds-* CSS variables', () => {
    expect(cssVarName('color.brand.background-hover')).toBe('--ds-color-brand-background-hover');
    expect(cssVarName('font.size.300')).toBe('--ds-font-size-300');
  });

  it('is versioned, and every token is either derivable or a root token', () => {
    expect(canonicalVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(() => assertValidDeriveRules()).not.toThrow();
    expect(rootTokenNames.length + Object.keys(deriveRules).length).toBe(canonicalTokenNames.length);
  });

  it('tokens added after 1.0.0 are derivable, so older design systems keep compiling', () => {
    const later = canonicalTokens.filter((t) => t.since !== '1.0.0');
    expect(later.map((t) => t.name)).toEqual(
      expect.arrayContaining(['size.unit', 'color.status.success.border', 'color.status.warning.border']),
    );
    for (const t of later) expect(deriveRules, t.name).toHaveProperty([t.name]);
  });

  it('1.3.0 adds gradient mid and angle, the brand ring and motion attention, loop and scale tokens, all derivable', () => {
    const added = canonicalTokens.filter((t) => t.since === '1.3.0').map((t) => t.name);
    expect(added).toEqual([
      'color.brand.background-gradient-mid',
      'gradient.brand.angle',
      'color.brand.ring',
      'motion.duration.attention',
      'motion.duration.loop',
      'motion.scale.hover',
      'motion.scale.pulse',
    ]);
    for (const name of added) expect(deriveRules, name).toHaveProperty([name]);
  });

  it('1.2.0 adds message, info, presence, scrim, gradient and motion tokens, all derivable', () => {
    const added = canonicalTokens.filter((t) => t.since === '1.2.0').map((t) => t.name);
    expect(added).toEqual(
      expect.arrayContaining([
        'color.message.own.background',
        'color.message.other.foreground',
        'color.status.info.foreground',
        'color.status.presence',
        'color.overlay.scrim',
        'opacity.scrim',
        'color.brand.background-gradient-end',
        'motion.duration.fast',
        'motion.easing.emphasized',
      ]),
    );
    expect(canonicalTokens.filter((t) => t.domain === 'Motion').map((t) => t.type)).toEqual(
      expect.arrayContaining(['duration', 'cubicBezier']),
    );
  });

  it('constant derive rules fill motion tokens, but never override an authored value', () => {
    const { tokens, derived } = deriveMissing({ 'motion.duration.fast': '80ms' });
    expect(tokens['motion.duration.fast']).toBe('80ms');
    expect(tokens['motion.duration.slow']).toBe('300ms');
    expect(tokens['opacity.scrim']).toBe('0.4');
    expect(derived).toContain('motion.duration.slow');
    expect(derived).not.toContain('motion.duration.fast');
  });

  it('a tenant that authors only the brand gets message bubbles and gradients in its brand', () => {
    const { tokens } = deriveMissing({ 'color.brand.background': '#123456', 'color.foreground.on-brand': '#FFFFFF' });
    expect(tokens['color.message.own.background']).toBe('#123456');
    expect(tokens['color.brand.background-gradient-end']).toBe('#123456');
    expect(tokens['color.message.own.foreground']).toBe('#FFFFFF');
  });

  it('derive rules chain to a fixed point and never overwrite authored values', () => {
    const { tokens, derived } = deriveMissing({ 'radius.medium': '6px', 'radius.input': '2px' });
    expect(tokens['radius.control']).toBe('6px');
    expect(tokens['radius.input']).toBe('2px');
    expect(derived).toContain('radius.control');
    expect(derived).not.toContain('radius.input');
  });
});

describe('adapters', () => {
  it.each(colorModes)('the identity adapter produces the complete canonical set (%s)', (mode) => {
    const map = identityAdapter(themeSource('default', mode));
    expect(Object.keys(map).sort()).toEqual([...canonicalTokenNames].sort());
  });

  it('adapters fail loudly when a source token is missing', () => {
    expect(() => identityAdapter(json('sources/default/base.tokens.json'))).toThrow(/missing source token|Missing/);
  });

  it('contract check rejects incomplete tokens', () => {
    expect(() => assertCompleteCanonical({ 'color.brand.background': '#000000' }, 't')).toThrow(/Missing/);
  });

  it('mergeDtcg layers a mode file over a base file', () => {
    const merged = mergeDtcg(
      { a: { $type: 'color', x: { $value: '#000000' }, y: { $value: '#111111' } } },
      { a: { x: { $value: '#FFFFFF' } } },
    );
    expect(merged).toEqual({ a: { $type: 'color', x: { $value: '#FFFFFF' }, y: { $value: '#111111' } } });
  });

});

describe('design systems (frozen output format)', () => {
  it('builds exactly the Default system: tenants are Studio data, not built-ins', () => {
    expect(presetIds).toEqual(['default']);
    expect(builtInSystems.map((s) => s.manifest.id)).toEqual(['default']);
    expect(findSystem('default')).toBeDefined();
  });

  it.each(systemModes)('%s.%s is a complete canonical set', (id, mode) => {
    expect(Object.keys(findSystem(id)!.tokens[mode]).sort()).toEqual([...canonicalTokenNames].sort());
  });

  it.each(builtInSystems.map((s) => s.manifest.id))('%s tokens.css declares every variable for every mode', (id) => {
    const { version } = JSON.parse(read(`dist/ds/${id}/current.json`)) as { version: string };
    const css = read(`dist/ds/${id}/${version}/tokens.css`);
    for (const mode of colorModes) {
      expect(css).toContain(systemSelector(id, mode));
    }
    // No-JS / OS-following fallback: light for an element without data-ds-mode, dark under the media query.
    expect(css).toContain(`, ${systemWithoutModeSelector(id)} {`);
    expect(css).toMatch(new RegExp(`@media \\(prefers-color-scheme: dark\\) \\{\\s*${systemWithoutModeSelector(id).replace(/[[\]()]/g, '\\$&')} \\{`));
    expect(css).not.toContain('/*');
    for (const name of canonicalTokenNames) {
      expect(css.split(`${cssVarName(name)}:`).length - 1, name).toBe(colorModes.length + 1);
    }
  });

  it('artifacts round-trip and manifests record canonical version and origins', () => {
    const id = 'default';
    const { version } = JSON.parse(read(`dist/ds/${id}/current.json`)) as { version: string };
    const files = ['tokens.css', 'tokens.json', 'manifest.json'] as const;
    const artifacts = Object.fromEntries(files.map((f) => [f, read(`dist/ds/${id}/${version}/${f}`)]));
    const system = parseArtifacts(artifacts as never);
    expect(system).toEqual(findSystem(id));
    expect(system.manifest).toMatchObject({ id, canonicalVersion, modes: [...colorModes] });
    expect(system.manifest).not.toHaveProperty('extends');
  });

  it.each(presetIds)('%s dark differs from light only in colour and elevation', (id) => {
    const { light, dark } = presetTokens[id];
    const changed = canonicalTokenNames.filter((n) => light[n] !== dark[n]);
    expect(changed.length).toBeGreaterThan(10);
    for (const name of changed) expect(name, name).toMatch(/^(color.|shadow.)/);
    expect(dark['color.surface.canvas']).not.toBe(light['color.surface.canvas']);
  });

  it('a tenant over Default authors only its overrides; what Default authored is the base, what Default derived re-derives from the tenant (authored > base > derived)', () => {
    const preset = findSystem('default')!;
    const overrides = { 'color.brand.background': '#1F883D', 'radius.surface': '2px' };
    const layers = { light: { authored: overrides, base: baseLayer(preset, 'light') }, dark: { authored: overrides, base: baseLayer(preset, 'dark') } };
    const tenant = assembleSystem({ id: 'acme', label: 'Acme', version: '1.0.0', extends: 'default' }, layers);
    for (const mode of colorModes) {
      const origins = tenant.manifest.origins[mode];
      const authored = Object.entries(origins).filter(([, o]) => o === 'authored').map(([n]) => n);
      expect(authored.sort()).toEqual(Object.keys(overrides).sort());
      const presetDerived = canonicalTokenNames.filter((n) => preset.manifest.origins[mode][n] === 'derived');
      for (const name of canonicalTokenNames) {
        if (name in overrides) continue;
        // Default's own (authored) values are inherited as is; derive never overrides them.
        if (!presetDerived.includes(name)) expect(tenant.tokens[mode][name], name).toBe(preset.tokens[mode][name]);
        else expect(origins[name], name).toBe('derived');
      }
      // Default derived these from its brand; the tenant's are derived from the tenant's brand.
      expect(tenant.tokens[mode]['color.message.own.background']).toBe('#1F883D');
      expect(tenant.tokens[mode]['color.brand.background-gradient-end']).toBe('#1F883D');
    }
    expect(tenant.manifest.extends).toBe('default');
  });

  it('tokens.json is byte-stable: keys follow the canonical schema order', () => {
    for (const system of builtInSystems) {
      for (const mode of colorModes) expect(Object.keys(system.tokens[mode])).toEqual(canonicalTokenNames);
    }
  });

  it("a tenant's variant system ids are `<tenant>--<variant>` and map back to the tenant", () => {
    expect(variantSystemId('github', 'high-contrast')).toBe('github--high-contrast');
    expect(tenantOfSystemId('github--high-contrast')).toBe('github');
    expect(tenantOfSystemId('github')).toBe('github');
  });
});

describe('DesignSystemStore (filesystem)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-store-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const store = new FsDesignSystemStore(dir, 'https://cdn.example/ds');
  const artifactsFor = (id: string, version: string, css = ':root{}') => ({
    'tokens.css': css,
    'tokens.json': '{}',
    'manifest.json': JSON.stringify({ id, version }),
  });
  const artifacts = artifactsFor('acme', '1.0.0');

  it('publishes immutable versions and moves the current pointer', async () => {
    await store.publishVersion('acme', '1.0.0', artifacts);
    await expect(store.publishVersion('acme', '1.0.0', artifacts)).rejects.toThrow(/immutable/);
    await store.publishVersion('acme', '1.0.1', artifactsFor('acme', '1.0.1', ':root{--x:1}'));
    await store.setCurrent('acme', '1.0.1');
    expect(await store.getCurrent('acme')).toBe('1.0.1');
    await store.setCurrent('acme', '1.0.0'); // rollback = move the pointer
    expect(await store.getCurrent('acme')).toBe('1.0.0');
    expect(await store.listVersions('acme')).toEqual(['1.0.0', '1.0.1']);
    expect(store.assetUrl('acme', '1.0.1', 'tokens.css')).toBe('https://cdn.example/ds/acme/1.0.1/tokens.css');
    expect((await store.getVersion('acme', '1.0.1'))?.['tokens.css']).toBe(':root{--x:1}');
  });

  it('refuses pointers to unpublished versions and unsafe ids or versions', async () => {
    await expect(store.setCurrent('acme', '9.9.9')).rejects.toThrow(/unpublished/);
    await expect(store.publishVersion('../etc', '1.0.0', artifacts)).rejects.toThrow(/Invalid design-system id/);
    await expect(store.publishVersion('acme', '../1', artifacts)).rejects.toThrow(/Invalid design-system version/);
    await expect(store.publishVersion('acme', '1.0.', artifacts)).rejects.toThrow(/Invalid design-system version/);
    await expect(store.publishVersion('nul', '1.0.0', artifacts)).rejects.toThrow(/Invalid design-system id/);
  });

  it('a rejected publish burns nothing: incomplete or mismatched artifacts leave the version free', async () => {
    const { 'manifest.json': _omit, ...incomplete } = artifactsFor('acme', '3.0.0');
    await expect(store.publishVersion('acme', '3.0.0', incomplete as never)).rejects.toThrow(/Missing artifact manifest.json/);
    await expect(store.publishVersion('acme', '3.0.0', artifactsFor('acme', '9.9.9'))).rejects.toThrow(/describes acme@9.9.9/);
    expect(await store.getVersion('acme', '3.0.0')).toBeUndefined();
    await store.publishVersion('acme', '3.0.0', artifactsFor('acme', '3.0.0'));
    expect(await store.listVersions('acme')).toContain('3.0.0');
  });

  it('keeps drafts separate and builds asset URLs', async () => {
    await store.saveDraft('acme', artifacts);
    expect(await store.getDraft('acme')).toEqual(artifacts);
    expect(await store.getVersion('acme', '2.0.0')).toBeUndefined();
    expect(store.assetUrl('acme', '1.0.0', 'tokens.css')).toBe('https://cdn.example/ds/acme/1.0.0/tokens.css');
  });
});

describe('DesignSystemStore.listSystems', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-list-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const store = new FsDesignSystemStore(dir);
  const artifactsFor = (id: string, version: string) => ({
    'tokens.css': ':root{}',
    'tokens.json': '{}',
    'manifest.json': JSON.stringify({ id, version }),
  });

  it('is empty for a store that does not exist or holds nothing', async () => {
    expect(await new FsDesignSystemStore(join(dir, 'missing')).listSystems()).toEqual([]);
    expect(await store.listSystems()).toEqual([]);
  });

  it('lists only systems with a published current version, sorted, and ignores everything else in the store root', async () => {
    for (const id of ['github', 'github--high-contrast', 'brewflock']) {
      await store.publishVersion(id, '1.0.0', artifactsFor(id, '1.0.0'));
      await store.setCurrent(id, '1.0.0');
    }
    // Published but never made current, a draft, the fonts folder, a half-written temp dir and an invalid id.
    await store.publishVersion('pending', '1.0.0', artifactsFor('pending', '1.0.0'));
    await store.saveDraft('drafty', artifactsFor('drafty', '0.0.0'));
    mkdirSync(join(dir, 'fonts', 'github'), { recursive: true });
    mkdirSync(join(dir, 'github.tmp-1234'), { recursive: true });
    writeFileSync(join(dir, 'github.tmp-1234', 'current.json'), '{}');
    mkdirSync(join(dir, 'Not_An_Id'), { recursive: true });
    writeFileSync(join(dir, 'Not_An_Id', 'current.json'), '{}');
    writeFileSync(join(dir, 'stray.txt'), 'x');

    expect(await store.listSystems()).toEqual(['brewflock', 'github', 'github--high-contrast']);
  });

  it('a rollback or a new version does not change the listing, and a newly published system appears', async () => {
    await store.publishVersion('github', '1.1.0', artifactsFor('github', '1.1.0'));
    await store.setCurrent('github', '1.1.0');
    await store.publishVersion('newtenant', '1.0.0', artifactsFor('newtenant', '1.0.0'));
    await store.setCurrent('newtenant', '1.0.0');
    expect(await store.listSystems()).toEqual(['brewflock', 'github', 'github--high-contrast', 'newtenant']);
  });

  it('removeSystem deletes every version, the pointer and the draft of one system, idempotently, and nothing else', async () => {
    await store.saveDraft('newtenant', artifactsFor('newtenant', '0.0.0'));
    await store.removeSystem('newtenant');
    await store.removeSystem('newtenant');
    await store.removeSystem('never-existed');
    expect(await store.listSystems()).toEqual(['brewflock', 'github', 'github--high-contrast']);
    expect(await store.listVersions('newtenant')).toEqual([]);
    expect(await store.getCurrent('newtenant')).toBeUndefined();
    expect(await store.getDraft('newtenant')).toBeUndefined();
    expect(await store.listVersions('github')).toEqual(['1.0.0', '1.1.0']);
    expect(await store.getDraft('drafty')).toBeDefined();
    // The id is checked like every other store call: no path escapes the root.
    await expect(store.removeSystem('../elsewhere')).rejects.toThrow();
  });
});

describe('shared compile module (@ds/tokens/compile)', () => {
  const base = baseLayer(findSystem('default')!, 'light');

  it('layers authored > generated > base > derived and records each origin', () => {
    const { tokens, origins } = compileMode(
      { authored: { 'radius.medium': '6px' }, generated: { 'radius.medium': '9px', 'color.brand.background': '#123456' }, base },
      't',
    );
    expect(tokens['radius.medium']).toBe('6px');
    expect(origins['radius.medium']).toBe('authored');
    expect(tokens['color.brand.background']).toBe('#123456');
    expect(origins['color.brand.background']).toBe('generated');
    expect(origins['font.family.base']).toBe('base');
    expect(Object.keys(tokens)).toEqual(canonicalTokenNames);
    // Without a base, derive rules fill derivable gaps.
    const { 'radius.input': _dropped, ...withoutInputRadius } = presetTokens.default.light;
    expect(compileMode({ authored: withoutInputRadius }, 't').origins['radius.input']).toBe('derived');
  });

  it('lists what no layer or derive rule can fill, and refuses to compile it', () => {
    expect(missingTokens({ authored: { 'radius.medium': '6px' }, base })).toEqual([]);
    const missing = missingTokens({ authored: { 'radius.medium': '6px' } });
    expect(missing).toContain('font.size.300');
    expect(missing).not.toContain('radius.control'); // derivable from radius.medium
    expect(() => compileMode({ authored: {} }, 'empty')).toThrow(/\[empty\] canonical contract violated/);
    expect(() => compileMode({ authored: { 'not.a.token': '1px' }, base }, 'x')).toThrow(/unknown canonical tokens: not.a.token/);
  });

  it('assembles a manifest with generator provenance only when something was generated', async () => {
    const layers = { light: { authored: {}, base }, dark: { authored: {}, base: baseLayer(findSystem('default')!, 'dark') } };
    const plain = assembleSystem({ id: 'x', label: 'X', version: '1.0.0', extends: 'default', generators: { light: {}, dark: {} } }, layers);
    expect(plain.manifest).not.toHaveProperty('generators');
    const provenance = { rule: 'seed-role', inputs: { tone: 40 }, mcuSpecVersion: '2025' };
    const generated = assembleSystem(
      { id: 'x', label: 'X', version: '1.0.0', generators: { light: { 'color.brand.background': provenance } } },
      { ...layers, light: { ...layers.light, generated: { 'color.brand.background': '#123456' } } },
    );
    expect(generated.manifest.generators?.light?.['color.brand.background']).toEqual(provenance);
    const artifacts = await artifactsFor(generated);
    expect(parseArtifacts(artifacts)).toEqual(generated);
    expect(artifacts['tokens.css']).toContain('--ds-color-brand-background: #123456;');
  });

  it('records the contrast report per mode in the manifest', () => {
    for (const system of builtInSystems) {
      for (const mode of colorModes) {
        expect(system.manifest.contrast?.[mode]).toMatchObject({ checked: contrastPairs.length, failures: [] });
      }
    }
    expect(vendorContrastExceptions).toEqual([]); // Default needs none
  });

  it(':root is painted only with the trusted built-in privilege, never because an id is "default"', async () => {
    const system = findSystem('default')!;
    expect((await artifactsFor(system))['tokens.css']).not.toContain(':root');
    expect((await artifactsFor(system, builtInPrivileges('default')))['tokens.css']).toContain(':root, [data-ds-system="default"]');
    expect(builtInPrivileges('tenant', 'default')).toEqual({ trust: { kind: 'extends', preset: 'default' } });
  });

  it('mergeDtcg drops prototype keys instead of assigning them', () => {
    const hostile = JSON.parse('{"__proto__": {"polluted": {"$value": "x"}}, "constructor": {"a": {"$value": "1"}}, "ok": {"$value": "1"}}') as DtcgTree;
    const merged = mergeDtcg({ a: { $value: '1' } }, hostile);
    expect(Object.keys(merged)).toEqual(['a', 'ok']);
    expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

/** Built-ins are repo-owned, so the trusted built-in privileges apply (as in the static build). */
const builtInTrust = (id: string) => {
  const { manifest } = findSystem(id)!;
  return builtInPrivileges(manifest.id, manifest.extends).trust;
};

describe('WCAG AA contrast for every design system × mode', () => {
  it.each(systemModes)('%s / %s', (id, mode) => {
    const failures = evaluateContrast(findSystem(id)!, mode, builtInTrust(id))
      .filter((r) => !r.pass)
      .map((r) => `${r.fg} on ${r.bg}: ${r.ratio.toFixed(2)} < ${r.min}`);
    expect(failures).toEqual([]);
  });

  it('gates the pairs components render, including state fills, status text and accessible strokes', () => {
    const pairs = contrastPairs.map((p) => `${p.fg}/${p.bg}/${p.min}`);
    expect(pairs).toEqual(
      expect.arrayContaining([
        'color.foreground.on-brand/color.brand.background-hover/4.5',
        'color.foreground.on-brand/color.brand.background-pressed/4.5',
        'color.status.success.foreground/color.surface.card/4.5',
        'color.status.warning.foreground/color.surface.card/4.5',
        'color.status.danger.foreground/color.status.danger.background/4.5',
        'color.foreground.2/color.surface.canvas/4.5',
        'color.stroke.accessible/color.surface.card/3',
      ]),
    );
  });

  it('there are no vendor exceptions: every pair passes on its own, so no trust is needed', () => {
    expect(vendorContrastExceptions).toEqual([]);
    for (const [id, mode] of systemModes) {
      expect(evaluateContrast(findSystem(id)!, mode).filter((r) => !r.pass)).toEqual([]);
    }
  });

  it('contrast fails clearly on anything but an opaque hex colour', () => {
    expect(parseOpaqueHex('#0f6')).toEqual([0, 255, 102]);
    expect(luminance('#FFFFFF')).toBeCloseTo(1);
    expect(() => luminance('oklch(0.5 0.1 120)')).toThrow(/opaque sRGB hex.*oklch\(0\.5 0\.1 120\).*not a hex colour/);
    expect(() => luminance('#00000080')).toThrow(/alpha channel/);
    expect(() => contrastRatio('red', '#FFFFFF')).toThrow(/got "red"/);
  });
});

