/**
 * The Microsoft (Fluent 2) onboarding inputs and the converter that makes them (docs/onboarding/microsoft,
 * scripts/onboard/fluent2-to-canonical.mjs). The committed token files must keep compiling through the real
 * Studio flow with no errors, warnings or unmapped paths, in light and in dark; the converter must reproduce them
 * from the trimmed export fixture and fail loudly when the export stops matching its mapping.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalTokenNames, parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { importSource } from '@brewflocktechnologies-ui/design-tokens/compile';
import { builtInKinds } from '../src/server/catalog';
import { createCatalogApi, type CatalogResponse } from '../src/server/catalog-api';
import { importInput } from '../src/server/studio/inputs';
import { tempStudio } from './helpers';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const microsoft = join(root, 'docs', 'onboarding', 'microsoft');
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
const light = () => readJson(join(microsoft, 'inputs', 'light.tokens.json'));
const dark = () => readJson(join(microsoft, 'inputs', 'dark.tokens.json'));

interface Token {
  $type: string;
  $value: unknown;
  $description: string;
}

/** `{ "color.brand.background": token }` for every token node of a DTCG document. */
function tokensOf(doc: Record<string, unknown>): Record<string, Token> {
  const out: Record<string, Token> = {};
  const walk = (node: Record<string, unknown>, path: string[]) => {
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$')) continue;
      const next = [...path, key];
      const record = child as Record<string, unknown>;
      if ('$value' in record) out[next.join('.')] = record as unknown as Token;
      else walk(record, next);
    }
  };
  walk(doc, []);
  return out;
}

type Read = (name: string) => any;
interface Row {
  name: string;
  kind: string;
  value: unknown;
  description: string;
}
interface Converted {
  light: Record<string, unknown>;
  dark: Record<string, unknown>;
  rows: { light: Row[]; dark: Row[] };
}

/** The converters are plain Node ESM outside the TypeScript project: load them dynamically. */
async function converter() {
  const dir = join(root, 'scripts', 'onboard');
  const m3 = (await import(pathToFileURL(join(dir, 'm3-to-canonical.mjs')).href)) as { exportReader: (o: { from: string }) => Read };
  const fluent = (await import(pathToFileURL(join(dir, 'fluent2-to-canonical.mjs')).href)) as {
    convert: (o: { read: Read; label?: string }) => Converted;
    mappingTable: (result: Converted) => string;
    signOff: (result: Converted) => { mode: string; name: string; kind: string }[];
  };
  return { ...fluent, fixture: m3.exportReader({ from: join(microsoft, 'fixture') }) };
}
const json = (doc: unknown) => `${JSON.stringify(doc, null, 2)}\n`;

/** The fixture with one file edited, to simulate an export that no longer matches the mapping. */
const edited = (read: Read, file: string, edit: (doc: any) => void): Read => (name) => {
  const doc = structuredClone(read(name));
  if (name === file) edit(doc);
  return doc;
};

let ctx: ReturnType<typeof tempStudio> | undefined;
afterEach(() => {
  ctx?.cleanup();
  ctx = undefined;
});

describe('Microsoft (Fluent 2) inputs', () => {
  const PROVENANCE = /^(zip|dark-theme|gate-adjusted|inferred): \S/;

  it('author the same 77 canonical tokens in both modes, each with a provenance note', () => {
    const [l, d] = [tokensOf(light()), tokensOf(dark())];
    expect(Object.keys(l)).toEqual(Object.keys(d));
    expect(Object.keys(l)).toHaveLength(77);
    const known = new Set<string>(canonicalTokenNames);
    for (const [name, token] of [...Object.entries(l), ...Object.entries(d)]) {
      expect(known.has(name), `${name} is a canonical token`).toBe(true);
      expect(token.$description, name).toMatch(PROVENANCE);
    }
  });

  it('take every light colour from the export itself, and mark each dark colour that is Fluent 2\'s choice, not the export\'s', () => {
    const l = tokensOf(light());
    for (const [name, token] of Object.entries(l)) {
      if (token.$type === 'color') expect(token.$description, name).toMatch(/^zip: semantic\./);
    }
    const dk = tokensOf(dark());
    expect(dk['color.stroke.1']!.$description).toMatch(/^dark-theme: primitive\.Neutral\.Grey-40 /);
    // The export's own "Inverted" family already is the dark value for these.
    expect(dk['color.background.1']!.$description).toBe('zip: semantic.Neutral.Background.Inverted.Rest');
    expect(dk['color.foreground.1']!.$description).toBe('zip: semantic.Neutral.Foreground.Inverted.1.Rest');
  });

  it('leave the two tokens the export does not define (monospace, medium weight) to Default', () => {
    const names = Object.keys(tokensOf(light()));
    for (const missing of ['font.family.monospace', 'font.weight.medium']) expect(names, missing).not.toContain(missing);
  });

  it('use only values the platform accepts: opaque hex colours, px lengths, no rem or var()', () => {
    for (const doc of [light(), dark()]) {
      for (const [name, token] of Object.entries(tokensOf(doc))) {
        const value = token.$value;
        if (token.$type === 'color') expect(value, name).toMatch(/^#[0-9A-F]{6}$/);
        else if (token.$type === 'dimension') expect(value, name).toMatch(/^\d+(?:\.\d+)?px$/);
        else if (token.$type === 'shadow') expect(String(value), name).toMatch(/^(?:0|\d+px) (?:0|\d+px) .*rgba\(/);
        expect(JSON.stringify(value), name).not.toMatch(/\brem\b|var\(/);
      }
    }
  });

  it('differ between light and dark only in colour and shadow tokens', () => {
    const [l, d] = [tokensOf(light()), tokensOf(dark())];
    for (const name of Object.keys(l)) {
      const differs = JSON.stringify(l[name]!.$value) !== JSON.stringify(d[name]!.$value);
      if (!name.startsWith('color.') && !name.startsWith('shadow.')) expect(differs, name).toBe(false);
    }
    expect(l['color.background.1']!.$value).not.toBe(d['color.background.1']!.$value);
    // Fluent 2's dark shadows are the light ones with twice the alpha.
    expect(l['shadow.2']!.$value).toBe('0 0 2px 0 rgba(0, 0, 0, 0.12), 0 1px 2px 0 rgba(0, 0, 0, 0.14)');
    expect(d['shadow.2']!.$value).toBe('0 0 2px 0 rgba(0, 0, 0, 0.24), 0 1px 2px 0 rgba(0, 0, 0, 0.28)');
  });

  it('import with no errors, no warnings and nothing unmapped (every name is canonical)', () => {
    const result = importSource({ format: 'dtcg', modes: { light: light(), dark: dark() } });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.unmapped).toEqual([]);
    expect(Object.keys(result.modes.light!)).toHaveLength(77);
    expect(Object.keys(result.modes.dark!)).toHaveLength(77);
  });

  it('go through the Studio: register, import, pass the gate in both modes, publish 1.0.0, and the tenant switches to its own system', async () => {
    ctx = tempStudio();
    const { studio, store, tenants } = ctx;
    const tenant = await studio.createTenant({ id: 'microsoft', name: 'Microsoft', host: 'microsoft.localhost' });
    await studio.startDraft(tenant, tenant.id, importInput('dtcg', { format: 'dtcg', modes: { light: light(), dark: dark() } }, 'default'));

    const { result } = (await studio.compileDraft(tenant, tenant.id))!;
    const { report, system } = result;
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.unmapped).toEqual([]);
    expect(report.contrast.filter((c) => c.mode === 'light').length).toBeGreaterThan(0);
    expect(report.contrast.filter((c) => c.mode === 'dark').length).toBeGreaterThan(0);
    expect(report.contrast.filter((c) => !c.pass)).toEqual([]);
    expect(report.passed).toBe(true);
    // 77 authored per mode; font.family.monospace and font.weight.medium come from Default.
    expect(report.provenance.light).toMatchObject({ authored: 77, generated: 0, base: 2 });
    expect(report.provenance.dark).toMatchObject({ authored: 77, generated: 0, base: 2 });
    expect(system!.manifest).toMatchObject({ id: 'microsoft', label: 'Microsoft', extends: 'default', version: '1.0.0' });

    expect(await studio.publish(tenant, tenant.id, 'minor')).toBe('1.0.0');
    expect((await tenants.find('microsoft.localhost'))!.systemId).toBe('microsoft');
    const published = parseArtifacts((await store.getVersion('microsoft', '1.0.0'))!);
    // Fluent 2 brand blue in light, and its dark step.
    expect(published.tokens.light['color.brand.background']).toBe('#0F6CBD');
    expect(published.tokens.dark['color.brand.background']).toBe('#115EA3');
    expect(published.tokens.light['color.surface.canvas']).toBe('#FAFAFA');
    expect(published.tokens.dark['color.surface.canvas']).toBe('#1F1F1F');
    expect(published.tokens.light['color.surface.card']).toBe('#FFFFFF');
    expect(published.tokens.dark['color.surface.card']).toBe('#292929');
    // Fluent 2 shape: 4 px controls and inputs, 6 px cards, 32 px controls.
    expect(published.tokens.light['radius.control']).toBe('4px');
    expect(published.tokens.light['radius.surface']).toBe('6px');
    expect(published.tokens.light['size.control-height']).toBe('32px');
    expect(published.tokens.light['font.family.base']).toMatch(/^Inter,/);
    // Not in the export: Default fills in, so the tenant is complete.
    expect(published.tokens.dark['font.family.monospace']).toMatch(/\S/);
    expect(published.tokens.dark['font.weight.medium']).toBe('500');
  });
});

describe('Microsoft in the platform catalogue (what the lab and both Storybooks read)', () => {
  it('is listed as the tenant\'s default system with its own versioned files, and the CSS they load has a block for each mode', async () => {
    ctx = tempStudio();
    const { studio, store, tenants } = ctx;
    const tenant = await studio.createTenant({ id: 'microsoft', name: 'Microsoft', host: 'microsoft.localhost' });
    await studio.startDraft(tenant, tenant.id, importInput('dtcg', { format: 'dtcg', modes: { light: light(), dark: dark() } }, 'default'));
    await studio.publish(tenant, tenant.id, 'minor');

    const token = 'a'.repeat(16) + 'B'.repeat(16) + '0123456789abcdef';
    const api = createCatalogApi({ store, tenants, token: () => token, builtIns: builtInKinds, log: () => undefined });
    const response = await api(new Request('http://localhost:3000/api/design-systems', { headers: { authorization: `Bearer ${token}` } }));
    const body = (await response.json()) as CatalogResponse;
    const system = body.systems.find((s) => s.id === 'microsoft')!;
    expect(system).toMatchObject({
      kind: 'tenant',
      label: 'Microsoft',
      version: '1.0.0',
      extends: 'default',
      default: true,
      tenant: { id: 'microsoft', name: 'Microsoft', host: 'microsoft.localhost' },
    });
    expect(system.assets['tokens.css']).toBe('/ds/microsoft/1.0.0/tokens.css');

    // What React and Lit both load: one block per mode, with the mode's own values.
    const css = (await store.getVersion('microsoft', '1.0.0'))!['tokens.css'];
    expect(css).toContain('[data-ds-system="microsoft"][data-ds-mode="light"]');
    expect(css).toContain('[data-ds-system="microsoft"][data-ds-mode="dark"]');
    expect(css).toContain('--ds-color-brand-background: #0F6CBD;');
    expect(css).toContain('--ds-color-brand-background: #115EA3;');
  });
});

describe('the Fluent 2 converter', () => {
  it('reproduces the committed inputs and mapping table from the trimmed export fixture, byte for byte', async () => {
    const { convert, mappingTable, fixture } = await converter();
    const result = convert({ read: fixture });
    expect(json(result.light)).toBe(readFileSync(join(microsoft, 'inputs', 'light.tokens.json'), 'utf8'));
    expect(json(result.dark)).toBe(readFileSync(join(microsoft, 'inputs', 'dark.tokens.json'), 'utf8'));
    expect(mappingTable(result)).toBe(readFileSync(join(microsoft, 'mapping.md'), 'utf8'));
  });

  it('is deterministic: converting twice gives the same bytes', async () => {
    const { convert, fixture } = await converter();
    const [a, b] = [convert({ read: fixture }), convert({ read: fixture })];
    expect(json(a.light)).toBe(json(b.light));
    expect(json(a.dark)).toBe(json(b.dark));
  });

  it('lists what Microsoft has to confirm: 30 dark-theme choices, 1 gate adjustment and 6 inferred values, none in light but the control height', async () => {
    const { convert, signOff, fixture } = await converter();
    const pending = signOff(convert({ read: fixture }));
    expect(pending).toHaveLength(37);
    expect(pending.filter((p) => p.kind === 'dark-theme')).toHaveLength(30);
    expect(pending.filter((p) => p.kind === 'gate-adjusted').map((p) => `${p.mode} ${p.name}`)).toEqual(['dark color.status.danger.foreground']);
    expect(pending.filter((p) => p.kind === 'inferred').map((p) => `${p.mode} ${p.name}`).sort()).toEqual([
      'dark color.status.success.border',
      'dark color.status.warning.border',
      'dark size.control-height',
      'dark size.input-height',
      'light size.control-height',
      'light size.input-height',
    ]);
  });

  it('writes numbers as px, the font stack with its fallbacks, and shadows as CSS', async () => {
    const { convert, fixture } = await converter();
    const { rows } = convert({ read: fixture });
    const value = (name: string) => rows.light.find((r) => r.name === name)!.value;
    expect(value('line-height.400')).toBe('22px');
    expect(value('font.size.700')).toBe('28px');
    expect(value('font.weight.bold')).toBe(700);
    expect(value('font.family.base')).toEqual(['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Helvetica', 'Arial', 'sans-serif']);
  });

  it('refuses a translucent colour that is taken as is, naming the token', async () => {
    const { convert, fixture } = await converter();
    const read = edited(fixture, 'primitive-primitive.json', (doc) => {
      doc.primitive.Colors.Neutral['Grey-14'].$value.alpha = 0.5;
    });
    expect(() => convert({ read })).toThrow(/primitive\.Colors\.Neutral\.Grey-14: translucent/);
  });

  it('moves dark error text to the next palette step because the export\'s own value fails the 4.5:1 gate, and says so', async () => {
    const { convert, fixture } = await converter();
    const dark = convert({ read: fixture }).rows.dark.find((r) => r.name === 'color.status.danger.foreground')!;
    expect(dark).toMatchObject({ kind: 'gate-adjusted', value: '#EEACB2' });
    expect(dark.description).toBe('gate-adjusted: semantic.Status.Danger.Foreground.Inverted.Rest is #DC626D (4.16:1 on #292929, needs 4.5); primitive.Shared.Cranberry.Tint-40 used');
  });

  it('notices when a gate adjustment is no longer needed because the export now passes', async () => {
    const { convert, fixture } = await converter();
    const read = edited(fixture, 'primitive-primitive.json', (doc) => {
      doc.primitive.Colors.Shared.Cranberry['Tint-30'].$value.components = [0.99, 0.8, 0.82];
    });
    expect(() => convert({ read })).toThrow(/Inverted\.Rest \(#FCCCD1\) now passes 4\.5:1 on #292929/);
  });

  it('refuses a missing token, naming it', async () => {
    const { convert, fixture } = await converter();
    const read = edited(fixture, 'semantic-layout.json', (doc) => delete doc.semantic['Corner-radius'].Small);
    expect(() => convert({ read })).toThrow(/the export has no semantic\.Corner-radius\.Small/);
  });

  it('refuses a token defined in two of the export files', async () => {
    const { convert, fixture } = await converter();
    const read = edited(fixture, 'auto-bound-tokens.json', (doc) => {
      doc.semantic = { 'Corner-radius': { Small: { $type: 'dimension', $value: { value: 3, unit: 'px' } } } };
    });
    expect(() => convert({ read })).toThrow(/semantic\.Corner-radius\.Small is defined in two of the export's files/);
  });

  it('stops on an alias cycle', async () => {
    const { convert, fixture } = await converter();
    const read = edited(fixture, 'semantic-layout.json', (doc) => {
      doc.semantic['Corner-radius'].Small = { $type: 'dimension', $value: '{semantic.Corner-radius.Small}' };
    });
    expect(() => convert({ read })).toThrow(/deeper than 32/);
  });

  it('authors only canonical tokens, the same ones in both modes', async () => {
    const { convert, fixture } = await converter();
    const { rows } = convert({ read: fixture });
    const known = new Set<string>(canonicalTokenNames);
    for (const row of rows.light) expect(known.has(row.name), row.name).toBe(true);
    expect(rows.light.map((r) => r.name)).toEqual(rows.dark.map((r) => r.name));
  });
});
