import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { canonicalToDtcg } from '@ds/tokens/adapters';
import { FsDesignSystemStore } from '@ds/tokens/store';
import { builtInSystems } from '@ds/tokens/catalog';
import { modeRecord } from '@ds/tokens/compile';
import { contrastRatio, parseArtifacts, presetList, type CanonicalTokenMap } from '@ds/tokens';
import {
  colorRoles,
  compileBuiltIn,
  compileDesignSystem,
  mcuSpecVersion,
  publish,
  PublishBlockedError,
  type CompileInput,
  type DtcgDocument,
} from '../src';
import { presetById, presets, presetSource, staticArtifacts } from './fixtures';

const compile = (input: CompileInput) => compileDesignSystem(input, { presets });
const dtcg = (map: Partial<CanonicalTokenMap>) => canonicalToDtcg(map, { descriptions: false }) as DtcgDocument;
const meta = { id: 'tenant', label: 'Tenant', version: '1.0.0' };

describe('the trusted built-in path is byte-equal to the static build', () => {
  it.each(presetList.map((p) => [p.id, p.label]))('preset %s', async (id, label) => {
    const { version, artifacts } = staticArtifacts(id);
    const input = { id, label, version, source: { format: 'dtcg', modes: presetSource(id) } } as const;
    const result = await compileBuiltIn(input, { presets });
    expect(result.report.errors).toEqual([]);
    expect(result.report.passed).toBe(true);
    expect(result.artifacts).toEqual(artifacts);
    // The same id is reserved on the tenant path.
    expect((await compile(input)).report.errors).toEqual([expect.objectContaining({ token: 'id', reason: expect.stringMatching(/^reserved/) })]);
  });
});

describe('compileDesignSystem', () => {
  it("re-derives what the preset derived from the tenant's own values (canonical 1.2.0 bubbles, gradients)", async () => {
    const { system, report } = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg({ 'color.brand.background': '#C2410C', 'motion.duration.fast': '90ms' }) } },
    });
    expect(report.errors).toEqual([]);
    const { tokens } = system!;
    const { origins } = system!.manifest;
    for (const mode of ['light', 'dark'] as const) {
      expect(tokens[mode]['color.message.own.background'], mode).toBe(tokens[mode]['color.brand.background']);
      expect(tokens[mode]['color.brand.background-gradient-end'], mode).toBe(tokens[mode]['color.brand.background']);
      expect(origins[mode]['color.message.own.background'], mode).toBe('derived');
    }
    expect(tokens.light['color.message.own.background']).toBe('#C2410C');
    expect(tokens.light['motion.duration.fast']).toBe('90ms');
    expect(tokens.light['motion.duration.slow']).toBe('300ms');
    // Values Default authored are still taken from it.
    expect(origins.light['font.family.base']).toBe('base');
  });

  it('fills a partial system from its extends preset and records origins and provenance', async () => {
    const result = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg({ 'color.brand.background': '#C2410C', 'radius.medium': '6px' }) } },
    });
    const { system, report } = result;
    expect(report.errors).toEqual([]);
    expect(system!.manifest).toMatchObject({ id: 'tenant', extends: 'default', version: '1.0.0' });
    const { origins, generators } = system!.manifest;
    expect(origins.light['color.brand.background']).toBe('authored');
    // Mode-independent tokens of a light-only source are authored in dark too.
    expect(origins.dark['radius.medium']).toBe('authored');
    expect(system!.tokens.dark['radius.medium']).toBe('6px');
    // Dark is generated from light; hover/pressed are generated from the authored fill.
    expect(origins.dark['color.brand.background']).toBe('generated');
    expect(origins.light['color.brand.background-hover']).toBe('generated');
    expect(generators!.light!['color.brand.background-hover']).toMatchObject({ rule: 'brand-state', mcuSpecVersion });
    expect(origins.light['font.family.base']).toBe('base');
    expect(system!.tokens.light['font.family.base']).toBe(presetById('default').tokens.light['font.family.base']);
    expect(report.provenance.light.authored).toBe(2);
    expect(report.provenance.light.generated).toBe(2);
    expect(report.mcuSpecVersion).toBe(mcuSpecVersion);
  });

  it('generates dark from an authored light set (hue and chroma kept, tone mapped to the dark role)', async () => {
    const light = { ...presetById('default').tokens.light, 'color.brand.background': '#7C3AED' };
    const result = await compile({ ...meta, source: { format: 'dtcg', modes: { light: dtcg(light) } } });
    expect(result.report.errors).toEqual([]);
    const { tokens, origins, generators } = { ...result.system!, ...result.system!.manifest };
    for (const name of Object.keys(colorRoles)) {
      expect(origins.dark[name as keyof typeof origins.dark], name).toBe('generated');
      expect(generators!.dark![name as keyof typeof origins.dark]).toMatchObject({ rule: 'dark-from-light', inputs: { source: name, light: light[name as keyof typeof light] } });
    }
    expect(tokens.dark['color.surface.card']).not.toBe(tokens.light['color.surface.card']);
    expect(contrastRatio(tokens.dark['color.foreground.1'], tokens.dark['color.surface.card'])).toBeGreaterThan(7);
    expect(result.report.passed).toBe(true);
  });

  it('authored values survive regeneration', async () => {
    const authoredDark = { 'color.brand.foreground': '#FDBA74', 'color.brand.background-hover': '#9A3412' };
    const input = (brand: string): CompileInput => ({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg({ 'color.brand.background': brand, 'color.brand.foreground': brand }), dark: dtcg(authoredDark) } },
      generate: { darkFromLight: true },
    });
    const first = (await compile(input('#C2410C'))).system!;
    const second = (await compile(input('#1D4ED8'))).system!;
    for (const system of [first, second]) {
      for (const [name, value] of Object.entries(authoredDark)) {
        expect(system.tokens.dark[name as keyof CanonicalTokenMap]).toBe(value);
        expect(system.manifest.origins.dark[name as keyof CanonicalTokenMap]).toBe('authored');
        expect(system.manifest.generators?.dark?.[name as keyof CanonicalTokenMap]).toBeUndefined();
      }
    }
    // Regeneration did rewrite the generated values.
    expect(second.tokens.dark['color.brand.background']).not.toBe(first.tokens.dark['color.brand.background']);
    expect(second.tokens.dark['color.brand.background-pressed']).not.toBe(first.tokens.dark['color.brand.background-pressed']);
  });

  it('compiles brand basics into a complete system that passes the gate', async () => {
    const result = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'seed', seed: { primary: 'oklch(0.55 0.2 260)', fontFamily: "'IBM Plex Sans', sans-serif", corner: 'pill', density: 'compact' } },
    });
    expect(result.report.errors).toEqual([]);
    expect(result.report.passed).toBe(true);
    expect(result.system!.tokens.light).toMatchObject({ 'radius.control': '9999px', 'size.unit': '4px', 'font.family.base': "'IBM Plex Sans', sans-serif" });
    expect(result.artifacts!['tokens.css']).toContain('[data-ds-system="tenant"][data-ds-mode="dark"]');
  });

  it('reports sanitizer, type and completeness errors specifically', async () => {
    const result = await compile({
      ...meta,
      source: {
        format: 'dtcg',
        modes: { light: { color: { brand: { background: { $type: 'color', $value: 'url(https://evil.example/x)' } } }, radius: { medium: { $type: 'color', $value: '#FFFFFF' } } } },
      },
    });
    expect(result.system).toBeUndefined();
    expect(result.report.passed).toBe(false);
    expect(result.report.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ token: 'color.brand.background', mode: 'light', value: 'url(https://evil.example/x)', reason: expect.stringMatching(/url\(\) is not allowed/) }),
        expect.objectContaining({ token: 'radius.medium', reason: expect.stringMatching(/\$type "color" does not match canonical type "dimension"/) }),
        expect.objectContaining({ token: 'font.size.300', mode: 'dark', reason: expect.stringMatching(/^missing/) }),
      ]),
    );
  });

  it('rejects rem, invalid ids and unknown presets', async () => {
    const result = await compile({
      id: '../evil',
      label: 'x',
      version: '1',
      extends: 'bootstrap',
      source: { format: 'dtcg', modes: { light: dtcg({ 'radius.medium': '0.5rem' }) } },
    });
    const tokens = result.report.errors.map((e) => e.token);
    expect(tokens).toEqual(expect.arrayContaining(['id', 'version', 'extends', 'radius.medium']));
    expect(result.report.errors.find((e) => e.token === 'radius.medium')!.reason).toMatch(/only px lengths are allowed: rem/);
  });

  it('suggests the nearest passing tone for a failing pair, and the suggestion passes', async () => {
    const result = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg({ 'color.brand.foreground': '#7DD3FC' }), dark: dtcg({}) } },
    });
    expect(result.report.passed).toBe(false);
    expect(result.report.errors).toEqual([]);
    const failure = result.report.contrast.find((r) => !r.pass)!;
    expect(failure).toMatchObject({ fg: 'color.brand.foreground', bg: 'color.surface.card', mode: 'light' });
    const [suggestion] = result.report.suggestions;
    expect(suggestion).toMatchObject({ token: 'color.brand.foreground', current: '#7DD3FC', mode: 'light' });
    expect(suggestion.suggestedRatio).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(suggestion.suggested, result.system!.tokens.light['color.surface.card'])).toBeGreaterThanOrEqual(4.5);
    expect(suggestion.tone.to).toBeLessThan(suggestion.tone.from);
  });

  it('there are no vendor contrast exceptions: an unmodified extends of default passes on its own values', async () => {
    const untouched = await compile({ ...meta, extends: 'default', source: { format: 'dtcg', modes: { light: dtcg({}), dark: dtcg({}) } } });
    expect(untouched.report.errors).toEqual([]);
    expect(untouched.report.passed).toBe(true);
    expect(untouched.system!.manifest.contrast!.dark.exceptions).toEqual([]);
  });

  it('tenants cannot claim preset ids, so they never get preset privileges or :root; variant ids are ordinary', async () => {
    const source = { format: 'dtcg', modes: presetSource('default') } as const;
    const variant = await compile({ ...meta, id: 'acme--dark', source });
    expect(variant.report.errors).toEqual([]);
    expect(variant.artifacts!['tokens.css']).not.toContain(':root');
    for (const id of ['default']) {
      const { report, system } = await compile({ ...meta, id, source });
      expect(system, id).toBeUndefined();
      expect(report.errors, id).toContainEqual(expect.objectContaining({ token: 'id', reason: expect.stringMatching(/^reserved/) }));
    }
    // Default's values under a tenant id are the tenant's own: no exception, and no :root.
    const copy = await compile({ ...meta, source });
    expect(copy.report.errors).toEqual([]);
    expect(copy.system!.manifest.contrast!.dark.exceptions).toEqual([]);
    expect(copy.artifacts!['tokens.css']).not.toContain(':root');
  });

  it('validates the label', async () => {
    for (const label of ['', 'x'.repeat(81), 'Acme‮', 'Acme\n']) {
      const { report } = await compile({ ...meta, label, extends: 'default', source: { format: 'dtcg', modes: { light: dtcg({}) } } });
      expect(report.errors, JSON.stringify(label)).toContainEqual(expect.objectContaining({ token: 'label' }));
    }
  });

  it('a partial dark source is completed from light (mixed mode), with a warning', async () => {
    const light = { 'color.brand.background': '#7C3AED', 'color.brand.foreground': '#7C3AED', 'color.surface.card': '#FFFFFF' };
    const result = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg(light), dark: dtcg({ 'color.surface.card': '#111111' }) } },
    });
    const { origins, generators } = result.system!.manifest;
    expect(origins.dark['color.surface.card']).toBe('authored');
    expect(result.system!.tokens.dark['color.surface.card']).toBe('#111111');
    expect(origins.dark['color.brand.foreground']).toBe('generated');
    expect(generators!.dark!['color.brand.foreground']).toMatchObject({ rule: 'dark-from-light', inputs: { light: '#7C3AED', tone: 80 } });
    expect(result.report.warnings).toContainEqual(expect.objectContaining({ token: 'dark', reason: expect.stringMatching(/generated from light \(mixed mode\)/) }));
    // Opting out falls back to the base preset's dark values.
    const optOut = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg(light), dark: dtcg({}) } },
      generate: { darkFromLight: false },
    });
    expect(optOut.system!.manifest.origins.dark['color.brand.foreground']).toBe('base');
  });

  it('a dark-only source generates light symmetrically', async () => {
    const dark = { ...presetById('default').tokens.dark, 'color.brand.foreground': '#C4B5FD' };
    const result = await compile({ ...meta, source: { format: 'dtcg', modes: { dark: dtcg(dark) } } });
    expect(result.report.errors).toEqual([]);
    const { origins, generators } = result.system!.manifest;
    expect(origins.light['color.brand.foreground']).toBe('generated');
    expect(generators!.light!['color.brand.foreground']).toMatchObject({ rule: 'light-from-dark', inputs: { dark: '#C4B5FD', tone: 40 } });
    expect(origins.light['font.size.300']).toBe('authored');
    expect(result.report.passed).toBe(true);
  });

  it('pins are authored: regenerating from a stored version’s pins keeps them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-pins-'));
    try {
      const store = new FsDesignSystemStore(dir);
      const pins = { light: { 'color.brand.foreground': '#9A3412' }, dark: { 'radius.control': '3px' } };
      const seed = (primary: string, version: string): CompileInput => ({
        ...meta,
        version,
        extends: 'default',
        source: { format: 'seed', seed: { primary, corner: 'rounded', density: 'compact' } },
      });
      await publish(store, { ...seed('#C2410C', '1.0.0'), pins }, { presets });
      // Recompile later from the stored version: its authored tokens are exactly the pins.
      const stored = parseArtifacts((await store.getVersion('tenant', '1.0.0'))!);
      const storedPins = modeRecord((m) =>
        Object.fromEntries(Object.entries(stored.manifest.origins[m]).filter(([, o]) => o === 'authored').map(([n]) => [n, stored.tokens[m][n as keyof CanonicalTokenMap]])),
      );
      expect(storedPins).toEqual(pins);
      const next = await compile({ ...seed('#1D4ED8', '1.0.1'), pins: storedPins });
      expect(next.system!.tokens.light['color.brand.foreground']).toBe('#9A3412');
      expect(next.system!.tokens.dark['radius.control']).toBe('3px');
      expect(next.system!.tokens.light['color.brand.background']).not.toBe(stored.tokens.light['color.brand.background']);
      // Pins pass through the sanitizer like any other value.
      const bad = await compile({ ...seed('#1D4ED8', '1.0.2'), pins: { light: { 'color.brand.foreground': 'url(x)' }, sepia: {} } as never });
      expect(bad.report.errors.map((e) => e.reason)).toEqual(expect.arrayContaining(['url() is not allowed (from pin)', expect.stringMatching(/keyed by colour mode/)]));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('plans the suggestions jointly: the patched system passes the gate', async () => {
    const result = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg({ 'color.brand.background': '#FDE68A', 'color.foreground.2': '#CBD5E1' }), dark: dtcg({}) } },
    });
    const { fix } = result.report;
    expect(fix!.passed).toBe(true);
    expect(Object.keys(fix!.patches.light)).toEqual(
      expect.arrayContaining(['color.brand.background', 'color.foreground.2', 'color.brand.background-hover', 'color.brand.background-pressed']),
    );
    const patched = await compile({
      ...meta,
      extends: 'default',
      source: { format: 'dtcg', modes: { light: dtcg({ 'color.brand.background': '#FDE68A', 'color.foreground.2': '#CBD5E1' }), dark: dtcg({}) } },
      pins: fix!.patches,
    });
    expect(patched.report.passed).toBe(true);
  });
});

describe('publish', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-compiler-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const store = new FsDesignSystemStore(dir);
  const failing: CompileInput = {
    ...meta,
    extends: 'default',
    source: { format: 'dtcg', modes: { light: dtcg({ 'color.foreground.1': '#EEEEEE' }), dark: dtcg({}) } },
  };

  it('compiles and gates itself: a failing input is blocked and nothing is written', async () => {
    await expect(publish(store, failing, { presets })).rejects.toBeInstanceOf(PublishBlockedError);
    await expect(publish(store, failing, { presets })).rejects.toThrow(/publish blocked: 0 error\(s\), [1-9]\d* contrast failure/);
    expect(await store.listVersions('tenant')).toEqual([]);
  });

  it('a forged "passed" result cannot be published', async () => {
    const compiled = await compile(failing);
    const forged = { ...compiled, report: { ...compiled.report, passed: true } };
    await expect(publish(store, forged as never, { presets })).rejects.toBeInstanceOf(PublishBlockedError);
    expect(await store.listVersions('tenant')).toEqual([]);
  });

  it('publishes a passing version and points current at it', async () => {
    const result = await publish(store, { ...meta, extends: 'default', source: { format: 'dtcg', modes: { light: dtcg({}), dark: dtcg({}) } } }, { presets });
    expect(await store.getCurrent('tenant')).toBe('1.0.0');
    expect(await store.getVersion('tenant', '1.0.0')).toEqual(result.artifacts);
  });

  it('beforeCurrent runs after the version is written and before current moves; if it throws, current stays', async () => {
    const input: CompileInput = { ...meta, version: '1.1.0', extends: 'default', source: { format: 'dtcg', modes: { light: dtcg({}) } } };
    const seen: string[] = [];
    const failing = publish(store, input, {
      presets,
      beforeCurrent: async ({ system }) => {
        seen.push(`${system.manifest.version} written: ${(await store.listVersions('tenant')).includes('1.1.0')}`);
        throw new Error('record write failed');
      },
    });
    await expect(failing).rejects.toThrow('record write failed');
    expect(seen).toEqual(['1.1.0 written: true']);
    expect(await store.getCurrent('tenant')).toBe('1.0.0');
  });
});

describe('web fonts in the manifest', () => {
  const sha = 'a'.repeat(64);
  const font = { family: 'ds-tenant-brand-sans', src: `/fonts/tenant/${sha}.woff2`, display: 'swap' as const };
  const input = (fonts: unknown): CompileInput => ({ ...meta, extends: 'default', source: { format: 'dtcg', modes: {} }, fonts: fonts as never });

  it('records valid fonts; omits the field when there are none (preset output stays byte-identical)', async () => {
    const result = await compile(input([{ ...font, weight: '100 900', style: 'italic' }]));
    expect(result.report.passed).toBe(true);
    expect(result.system!.manifest.fonts).toEqual([{ ...font, weight: '100 900', style: 'italic' }]);
    expect(JSON.parse(result.artifacts!['manifest.json']).fonts).toHaveLength(1);
    expect((await compile(input(undefined))).system!.manifest).not.toHaveProperty('fonts');
  });

  it('rejects fonts that are not this system’s, or that could inject CSS', async () => {
    for (const bad of [
      { ...font, family: 'ds-other-brand' },
      { ...font, family: 'ds-tenant-x";}body{color:red' },
      { ...font, src: `/fonts/other/${sha}.woff2` },
      { ...font, src: `https://evil.example/fonts/tenant/${sha}.woff2` },
      { ...font, src: '/fonts/tenant/../default/x.woff2' },
      { ...font, weight: '400;x' },
      { ...font, style: 'oblique' },
      { ...font, display: 'swap}' },
      { ...font, unicodeRange: 'U+0-10FFFF' },
    ]) {
      const result = await compile(input([bad]));
      expect(result.system, JSON.stringify(bad)).toBeUndefined();
      expect(result.report.errors[0].token).toBe('fonts[0]');
    }
    expect((await compile(input(Array(9).fill(font)))).report.errors[0].reason).toMatch(/at most 8/);
  });
});
