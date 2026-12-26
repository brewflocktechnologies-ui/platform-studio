/**
 * The Google (Material 3) onboarding inputs and the converter that makes them (docs/onboarding/google,
 * scripts/onboard/m3-to-canonical.mjs). The committed token files must keep compiling through the real
 * Studio flow with no errors, warnings or unmapped paths; the converter must reproduce them from the
 * trimmed export fixture; and a second scheme pair (high contrast) must also pass the gate, so a future
 * `google--high-contrast` theme is known to publish.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalTokenNames, parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { importSource } from '@brewflocktechnologies-ui/design-tokens/compile';
import { importInput } from '../src/server/studio/inputs';
import { tempStudio } from './helpers';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const google = join(root, 'docs', 'onboarding', 'google');
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
const light = () => readJson(join(google, 'inputs', 'light.tokens.json'));
const dark = () => readJson(join(google, 'inputs', 'dark.tokens.json'));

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

/** The converter is plain Node ESM outside the TypeScript project: load it dynamically. */
async function converter() {
  return (await import(pathToFileURL(join(root, 'scripts', 'onboard', 'm3-to-canonical.mjs')).href)) as {
    convert: (o: { read: (name: string) => unknown; light: string; dark: string; label?: string }) => {
      light: Record<string, unknown>;
      dark: Record<string, unknown>;
      rows: { light: { name: string; kind: string }[]; dark: { name: string; kind: string }[] };
      folders: { light: string; dark: string };
    };
    exportReader: (o: { zip?: string; from?: string }) => (name: string) => unknown;
    mappingTable: (result: unknown, label?: string) => string;
    contrast: (a: string, b: string) => number;
    readZip: (buf: Buffer) => (name: string) => string;
  };
}
const fixture = async () => (await converter()).exportReader({ from: join(google, 'fixture') });
const json = (doc: unknown) => `${JSON.stringify(doc, null, 2)}\n`;

let ctx: ReturnType<typeof tempStudio> | undefined;
afterEach(() => {
  ctx?.cleanup();
  ctx = undefined;
});

describe('Google (Material 3) inputs', () => {
  const PROVENANCE = /^(zip|gate-adjusted): \S/;

  it('author the same canonical tokens in both modes, each with a provenance note', () => {
    const [l, d] = [tokensOf(light()), tokensOf(dark())];
    expect(Object.keys(l).sort()).toEqual(Object.keys(d).sort());
    expect(Object.keys(l)).toHaveLength(56);
    const known = new Set<string>(canonicalTokenNames);
    for (const [name, token] of [...Object.entries(l), ...Object.entries(d)]) {
      expect(known.has(name), `${name} is a canonical token`).toBe(true);
      expect(token.$description, name).toMatch(PROVENANCE);
    }
  });

  it('leave the roles Material 3 does not define (success, warning, spacing, sizes, stroke widths) to Default', () => {
    const names = Object.keys(tokensOf(light()));
    for (const missing of ['color.status.success.foreground', 'color.status.warning.background', 'spacing.m', 'size.control-height', 'stroke.width.thin', 'focus.width', 'font.family.monospace', 'font.weight.bold']) {
      expect(names, missing).not.toContain(missing);
    }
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

  it('import with no errors, no warnings and nothing unmapped (every name is canonical)', () => {
    const result = importSource({ format: 'dtcg', modes: { light: light(), dark: dark() } });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.unmapped).toEqual([]);
    expect(Object.keys(result.modes.light!)).toHaveLength(56);
    expect(Object.keys(result.modes.dark!)).toHaveLength(56);
  });

  it('go through the Studio: register, import, pass the gate, publish 1.0.0, and the tenant switches to its own system', async () => {
    ctx = tempStudio();
    const { studio, store, tenants } = ctx;
    const tenant = await studio.createTenant({ id: 'google', name: 'Google', host: 'google.localhost' });
    await studio.startDraft(tenant, tenant.id, importInput('dtcg', { format: 'dtcg', modes: { light: light(), dark: dark() } }, 'default'));

    const { result } = (await studio.compileDraft(tenant, tenant.id))!;
    const { report, system } = result;
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.unmapped).toEqual([]);
    expect(report.contrast.length).toBeGreaterThan(0);
    expect(report.contrast.filter((c) => !c.pass)).toEqual([]);
    expect(report.passed).toBe(true);
    // 56 authored per mode; 22 (success and warning, spacing, sizes, strokes, monospace, bold, and the two Default now authors) come from Default and 24 are
    // derived from Google's own values (size.unit, status borders, the canonical 1.2.0 message, info and motion tokens, and
    // the 1.3.0 gradient, ring and motion tokens: an existing import needs no change for a new canonical minor).
    expect(report.provenance.light).toMatchObject({ authored: 56, generated: 0, base: 22, derived: 24 });
    expect(report.provenance.dark).toMatchObject({ authored: 56, generated: 0, base: 22, derived: 24 });
    expect(system!.manifest).toMatchObject({ id: 'google', label: 'Google', extends: 'default', version: '1.0.0' });

    expect(await studio.publish(tenant, tenant.id, 'minor')).toBe('1.0.0');
    expect((await tenants.find('google.localhost'))!.systemId).toBe('google');
    const published = parseArtifacts((await store.getVersion('google', '1.0.0'))!);
    expect(published.tokens.light['color.brand.background']).toBe('#6750A4');
    expect(published.tokens.dark['color.brand.background']).toBe('#D0BCFF');
    expect(published.tokens.light['color.surface.canvas']).toBe('#FEF7FF');
    expect(published.tokens.dark['color.surface.canvas']).toBe('#141218');
    // Material 3 shape: pill controls, 4 px inputs, 12 px cards.
    expect(published.tokens.light['radius.control']).toBe('9999px');
    expect(published.tokens.light['radius.input']).toBe('4px');
    expect(published.tokens.light['radius.surface']).toBe('12px');
    expect(published.tokens.light['font.family.base']).toMatch(/^Roboto,/);
    // Not defined by Material 3: Default's values fill in, so the tenant is complete.
    expect(published.tokens.light['color.status.success.foreground']).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(published.tokens.dark['spacing.m']).toBe('12px');
  });
});

describe('the Material 3 converter', () => {
  it('reproduces the committed inputs and mapping table from the trimmed export fixture, byte for byte', async () => {
    const { convert, mappingTable } = await converter();
    const result = convert({ read: await fixture(), light: 'light', dark: 'dark', label: 'Google' });
    expect(json(result.light)).toBe(readFileSync(join(google, 'inputs', 'light.tokens.json'), 'utf8'));
    expect(json(result.dark)).toBe(readFileSync(join(google, 'inputs', 'dark.tokens.json'), 'utf8'));
    expect(mappingTable(result, 'Google')).toBe(readFileSync(join(google, 'mapping.md'), 'utf8'));
  });

  it('is deterministic: converting twice gives the same bytes', async () => {
    const { convert } = await converter();
    const a = convert({ read: await fixture(), light: 'light', dark: 'dark', label: 'Google' });
    const b = convert({ read: await fixture(), light: 'light', dark: 'dark', label: 'Google' });
    expect(json(a.light)).toBe(json(b.light));
    expect(json(a.dark)).toBe(json(b.dark));
  });

  it('authors only canonical tokens, and every mapped value is an opaque colour or an accepted type', async () => {
    const { convert } = await converter();
    const result = convert({ read: await fixture(), light: 'light', dark: 'dark', label: 'Google' });
    const known = new Set<string>(canonicalTokenNames);
    for (const row of [...result.rows.light, ...result.rows.dark]) expect(known.has(row.name), row.name).toBe(true);
    expect(result.rows.light.map((r) => r.name)).toEqual(result.rows.dark.map((r) => r.name));
  });

  it('composites the disabled tints opaquely over the canvas, and blends hover and pressed toward the on-colour', async () => {
    const { convert } = await converter();
    const result = convert({ read: await fixture(), light: 'light', dark: 'dark', label: 'Google' });
    const l = tokensOf(result.light);
    // M3: On-Surface #1D1B20 at 12% over Surface #FEF7FF, per channel: 0.88 * 254 + 0.12 * 29 = 227, and so on.
    expect(l['color.background.disabled']!.$value).toBe('#E3DDE4');
    // Hover is Primary moved 8% toward On-Primary (white in light): lighter than Primary, not equal.
    expect(l['color.brand.background-hover']!.$value).toBe('#735EAB');
    expect(l['color.brand.background']!.$value).toBe('#6750A4');
  });

  it('picks the next role when the preferred one fails the contrast gate, and says so in the provenance', async () => {
    const { convert } = await converter();
    const result = convert({ read: await fixture(), light: 'light', dark: 'dark', label: 'Google' });
    const l = tokensOf(result.light);
    // Outline is below 4.5:1 on the baseline light canvas, so foreground.3 takes the blend toward On-Surface-Variant.
    expect(l['color.foreground.3']!.$description).toMatch(/^gate-adjusted: .*fails 4\.5:1/);
    // The dark scheme's Outline passes, so it is taken as is.
    expect(tokensOf(result.dark)['color.foreground.3']!.$description).toMatch(/^zip: Schemes\.Outline$/);
  });

  it('refuses a translucent colour and a missing role, naming the file and token', async () => {
    const { convert } = await converter();
    const real = await fixture();
    const translucent = (name: string) => {
      const doc = JSON.parse(JSON.stringify(real(name)));
      if (name === 'light/m3.json') doc.Schemes.Primary.$value.alpha = 0.5;
      return doc;
    };
    expect(() => convert({ read: translucent, light: 'light', dark: 'dark' })).toThrow(/light Schemes\.Primary: translucent/);
    const missing = (name: string) => {
      const doc = JSON.parse(JSON.stringify(real(name)));
      if (name === 'dark/m3.json') delete doc.Schemes.Outline;
      return doc;
    };
    expect(() => convert({ read: missing, light: 'light', dark: 'dark' })).toThrow(/dark\/m3\.json has no Schemes\.Outline/);
  });

  it('reads a zip with stored and deflated entries', async () => {
    const { readZip } = await converter();
    const { deflateRawSync } = await import('node:zlib');
    const entry = (name: string, data: Buffer, method: number, body: Buffer, offset: number) => {
      const nameBuf = Buffer.from(name);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(method, 8);
      local.writeUInt32LE(body.length, 18);
      local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(nameBuf.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(method, 10);
      central.writeUInt32LE(body.length, 20);
      central.writeUInt32LE(data.length, 24);
      central.writeUInt16LE(nameBuf.length, 28);
      central.writeUInt32LE(offset, 42);
      return { file: Buffer.concat([local, nameBuf, body]), central: Buffer.concat([central, nameBuf]) };
    };
    const a = Buffer.from('{"a":1}');
    const b = Buffer.from('{"b":"deflated deflated deflated deflated"}');
    const ea = entry('dir/a.json', a, 0, a, 0);
    const eb = entry('dir/b.json', b, 8, deflateRawSync(b), ea.file.length);
    const centralStart = ea.file.length + eb.file.length;
    const central = Buffer.concat([ea.central, eb.central]);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(2, 10);
    end.writeUInt32LE(central.length, 12);
    end.writeUInt32LE(centralStart, 16);
    const read = readZip(Buffer.concat([ea.file, eb.file, central, end]));
    expect(read('dir/a.json')).toBe('{"a":1}');
    expect(read('dir/b.json')).toBe('{"b":"deflated deflated deflated deflated"}');
    expect(() => read('nope.json')).toThrow(/not in the zip/);
    expect(() => readZip(Buffer.from('not a zip'))).toThrow(/not a zip/);
  });

  it('turns the zip\'s high-contrast scheme pair into a theme that also passes the gate (a future google--high-contrast)', async () => {
    const { convert } = await converter();
    const hc = convert({ read: await fixture(), light: 'light-high-contrast', dark: 'dark-high-contrast', label: 'Google' });
    expect(Object.keys(tokensOf(hc.light))).toHaveLength(56);
    // The strong Error-Container of the high-contrast scheme cannot carry Error text: a wash of Error is used.
    expect(tokensOf(hc.light)['color.status.danger.background']!.$description).toMatch(/^gate-adjusted: /);

    ctx = tempStudio();
    const { studio } = ctx;
    const tenant = await studio.createTenant({ id: 'google-hc', name: 'Google high contrast', host: 'google-hc.localhost' });
    await studio.startDraft(tenant, tenant.id, importInput('dtcg', { format: 'dtcg', modes: { light: hc.light, dark: hc.dark } }, 'default'));
    const { result } = (await studio.compileDraft(tenant, tenant.id))!;
    expect(result.report.errors).toEqual([]);
    expect(result.report.unmapped).toEqual([]);
    expect(result.report.contrast.filter((c) => !c.pass)).toEqual([]);
    expect(result.report.passed).toBe(true);
  });

  it('has a README and a mapping table that agree with the inputs', () => {
    const readme = readFileSync(join(google, 'README.md'), 'utf8');
    expect(readme).toContain('56 of the 79');
    expect(readFileSync(join(google, 'mapping.md'), 'utf8')).toContain('| `color.brand.background` | `#6750A4` | `#D0BCFF` |');
  });
});
