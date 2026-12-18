/**
 * The two vendor rule tables run end to end in this package (the byte-for-byte reproduction of the committed files
 * also runs in apps/dashboard): the Material and Fluent 2 fixtures convert to the committed canonical inputs, and every
 * way an export can stop matching its rule table fails loudly with a message that names the offending token.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { convertFluent2, convertM3, exportReader, listSchemes, mappingTableFluent2, mappingTableM3, signOff, type ExportReader } from '../src/converters/index.ts';
import { onPrimaryContrast } from '../src/converters/rulesets/m3.ts';
import { cssLength, cssShadow, mergeInto, mergedExport, setPath, srgbHex } from '../src/converters/dtcg-read.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const onboarding = join(root, 'docs', 'onboarding');
const google = exportReader({ from: join(onboarding, 'google', 'fixture') });
const microsoft = exportReader({ from: join(onboarding, 'microsoft', 'fixture') });
const committed = (tenant: string, file: string) => JSON.parse(readFileSync(join(onboarding, tenant, 'inputs', file), 'utf8'));

/** A reader over `base` whose parsed documents pass through `edit` first (a copy: the base is never changed). */
function edited(base: ExportReader, edit: (name: string, doc: any) => void): ExportReader {
  const read: ExportReader = (name) => {
    const doc = structuredClone(base(name));
    edit(name, doc);
    return doc;
  };
  read.names = base.names;
  return read;
}

const srgb = (hex: string, alpha = 1) => ({ colorSpace: 'srgb', components: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), alpha });

describe('Material 3 rule table', () => {
  const m3 = (read: ExportReader, light = 'light', dark = 'dark', extra: { label?: string; fontTheme?: string } = {}) => convertM3({ read, light, dark, ...extra });

  it('converts the Google fixture to the committed light and dark inputs; one light value moves to its second role', () => {
    const result = m3(google, 'light', 'dark', { label: 'Google' });
    expect(result.light).toEqual(committed('google', 'light.tokens.json'));
    expect(result.dark).toEqual(committed('google', 'dark.tokens.json'));
    expect(result.folders).toEqual({ light: 'light', dark: 'dark' });
    expect(result.warnings).toEqual([]);
    expect(result.rows.dark.every((r) => r.kind === 'zip')).toBe(true);
    // Light Outline is too faint on the card for secondary text: the blend, the second candidate, is used.
    expect(result.rows.light.filter((r) => r.kind !== 'zip').map((r) => [r.name, r.kind, r.source])).toEqual([
      ['color.foreground.3', 'gate-adjusted', 'Schemes.Outline with 50% Schemes.On-Surface-Variant (first choice Outline fails 4.5:1)'],
    ]);
    // M3 "Full" (1000 px) is raised to the platform's pill radius; type and shadows come from the shared files.
    expect(result.light.radius.circular.$value).toBe('9999px');
    expect(result.light.radius.circular.$description).toMatch(/raised to 9999 px/);
    expect(result.light.font.family.base.$value[0]).toBe('Roboto');
    expect(result.light.font.weight.semibold.$value).toBe(600);
    expect(result.light.shadow['2'].$value).not.toBe(result.dark.shadow['2'].$value);
  });

  it('defaults the label to Tenant, and names the scheme folder in the header', () => {
    const result = m3(google);
    expect(result.light.$description).toMatch(/^Tenant tenant, light mode\..*\(light\/m3\.json\)/);
    expect(result.dark.$description).toMatch(/\(dark\/m3\.json\)/);
  });

  it('takes the next role in a high-contrast scheme where the first fails the gate, and says so in the mapping table', () => {
    const result = m3(google, 'light-high-contrast', 'dark');
    const adjusted = result.rows.light.filter((r) => r.kind === 'gate-adjusted');
    expect(adjusted.map((r) => r.name)).toContain('color.status.danger.background');
    const danger = adjusted.find((r) => r.name === 'color.status.danger.background')!;
    expect(danger.source).toMatch(/\(first choice Error-Container fails 4\.5:1\)$/);
    const table = mappingTableM3(result, 'Google');
    expect(table).toContain('(light-high-contrast + dark)');
    expect(table).toContain('# Google: Material 3 to canonical token mapping');
    expect(table).toMatch(/\| `color\.status\.danger\.background` \| `#[0-9A-F]{6}` \| `#[0-9A-F]{6}` \| gate-adjusted \/ zip \| light: .*<br>dark: Schemes\.Error-Container \|/);
  });

  it('writes the mapping table with one row per token, both modes in one cell when they agree', () => {
    const result = m3(google);
    const table = mappingTableM3(result);
    expect(table).toContain('# Tenant: Material 3 to canonical token mapping');
    expect(table.endsWith('\n')).toBe(true);
    const rows = table.split('\n').filter((l) => l.startsWith('| `'));
    expect(rows).toHaveLength(result.rows.light.length);
    expect(table).toContain('| `font.family.base` | `Roboto, -apple-system, BlinkMacSystemFont, Segoe UI, Helvetica, Arial, sans-serif` |');
    expect(table).toMatch(/\| `color\.brand\.background` \| `#6750A4` \| `#[0-9A-F]{6}` \| zip \| Schemes\.Primary \|/);
    expect(table).toContain('light: shared/shadows.json M3.Elevation-Light.1<br>dark: shared/shadows.json M3.Elevation-Dark.1');
  });

  it('measures the on-primary contrast of a scheme', () => {
    const light = listSchemes(google).find((s) => s.folder === 'light')!;
    expect(onPrimaryContrast(light)).toBeGreaterThan(4.5);
  });

  it('fails when a scheme lacks a role, or a role is not an opaque srgb colour', () => {
    expect(() => m3(edited(google, (name, doc) => { if (name === 'dark/m3.json') delete doc.Schemes['Outline-Variant']; }))).toThrow('dark/m3.json has no Schemes.Outline-Variant');
    expect(() => m3(edited(google, (name, doc) => { if (name === 'light/m3.json') doc.Schemes.Primary.$value.alpha = 0.5; }))).toThrow('light Schemes.Primary: translucent colours are not supported (alpha 0.5)');
    expect(() => m3(edited(google, (name, doc) => { if (name === 'light/m3.json') doc.Schemes.Surface.$value.colorSpace = 'display-p3'; }))).toThrow('light Schemes.Surface: not an srgb colour');
  });

  it('fails when no candidate of a pick reaches the contrast it needs', () => {
    // Every foreground.3 candidate is the surface itself: nothing can be read on it.
    const flat = edited(google, (name, doc) => {
      if (name !== 'light/m3.json') return;
      for (const role of ['Outline', 'On-Surface-Variant', 'Surface-Container-Lowest']) doc.Schemes[role].$value = srgb('#FFFFFF');
      doc.Schemes.Surface.$value = srgb('#FFFFFF');
    });
    expect(() => m3(flat)).toThrow('light: no role for color.foreground.3 reaches 4.5:1 (Surface, Surface-Container-Lowest)');
    // A pick with `text`: the error lists the text role.
    const noDangerTint = edited(google, (name, doc) => {
      if (name !== 'light/m3.json') return;
      doc.Schemes.Error.$value = srgb('#FFFFFF');
      doc.Schemes['Error-Container'].$value = srgb('#FFFFFF');
      doc.Schemes['Surface-Container-Lowest'].$value = srgb('#FFFFFF');
    });
    expect(() => m3(noDangerTint)).toThrow('light: no role for color.status.danger.background reaches 4.5:1 (Error)');
  });

  it('fails on a corner that is not in px, a missing type-scale step and an unknown font weight', () => {
    expect(() => m3(edited(google, (name, doc) => { if (name === 'shared/shape.json') doc.Corner.Small.$value.unit = 'rem'; }))).toThrow('Corner Small is not in px');
    expect(() => m3(edited(google, (name, doc) => { if (name === 'shared/shape.json') delete doc.Corner['Extra-large']; }))).toThrow('the export has no Corner/Extra-large/$value');
    expect(() => m3(edited(google, (name, doc) => { if (name === 'shared/typescale.json') delete doc.Static['Title-Large']; }))).toThrow('the export has no Static/Title-Large/Size/$value');
    expect(() => m3(edited(google, (name, doc) => { if (name === 'baseline/font-theme.json') doc.Static.Weight.Medium.$value = 'Heavy'; }))).toThrow('unknown font weight "Heavy"');
  });

  it('fails on an inset shadow layer, and reads the font theme from the folder it is given', () => {
    expect(() => m3(edited(google, (name, doc) => { if (name === 'shared/shadows.json') doc.M3['Elevation-Dark']['2'].$value[0].inset = true; }))).toThrow('shared/shadows.json M3.Elevation-Dark.2: unsupported shadow layer');
    const moved: ExportReader = (name) => google(name === 'brand/font-theme.json' ? 'baseline/font-theme.json' : name);
    const result = m3(moved, 'light', 'dark', { fontTheme: 'brand' });
    expect(result.light.font.family.base.$description).toMatch(/^zip: brand\/font-theme\.json Static\.Font\.Plain = Roboto/);
    expect(result.light.font.weight.regular.$description).toBe('zip: brand/font-theme.json Static.Weight.Regular = Regular');
  });

  it('warns, without failing, when the scheme chosen as dark is a light one', () => {
    const result = m3(google, 'light', 'light-high-contrast');
    expect(result.warnings).toEqual([
      'scheme "light-high-contrast" is chosen as the dark scheme but its surface #FDF7FF is light.',
      'Dark schemes in this export closest to #6750A4: dark (#D0BCFF).',
    ]);
    expect(result.dark.$description).toMatch(/light-high-contrast\/m3\.json/);
  });
});

describe('Fluent 2 rule table', () => {
  it('converts the Microsoft fixture to the committed inputs and lists every value that is not from the export', () => {
    const trace = new Set<string>();
    const result = convertFluent2({ read: microsoft, trace });
    expect(result.light).toEqual(committed('microsoft', 'light.tokens.json'));
    expect(result.dark).toEqual(committed('microsoft', 'dark.tokens.json'));
    expect(result.warnings).toEqual([]);
    // The trace has every token an alias chain visits, primitives included.
    expect(trace.has('semantic.Neutral.Foreground.1.Rest')).toBe(true);
    expect([...trace].some((p) => p.startsWith('primitive.Colors.'))).toBe(true);

    const pending = signOff(result);
    expect(pending.every((p) => p.kind !== 'zip')).toBe(true);
    expect(new Set(pending.map((p) => p.kind))).toEqual(new Set(['dark-theme', 'gate-adjusted', 'inferred']));
    expect(pending.find((p) => p.kind === 'gate-adjusted')).toMatchObject({ mode: 'dark', name: 'color.status.danger.foreground' });
    // The two control sizes are inferred in both modes.
    expect(pending.filter((p) => p.name === 'size.control-height').map((p) => p.mode)).toEqual(['light', 'dark']);
  });

  it('doubles every shadow alpha in dark, and converts line heights from numbers to px', () => {
    const result = convertFluent2({ read: microsoft });
    expect(result.light.shadow['2'].$value).toBe('0 0 2px 0 rgba(0, 0, 0, 0.12), 0 1px 2px 0 rgba(0, 0, 0, 0.14)');
    expect(result.dark.shadow['2'].$value).toBe('0 0 2px 0 rgba(0, 0, 0, 0.24), 0 1px 2px 0 rgba(0, 0, 0, 0.28)');
    expect(result.light.$description).toMatch(/^Microsoft \(Fluent 2\) tenant, light mode\./);
    expect(convertFluent2({ read: microsoft, label: 'Contoso' }).dark.$description).toMatch(/^Contoso tenant, dark mode\./);
    expect(result.light['line-height']['200'].$value).toMatch(/^\d+px$/);
    expect(result.light['line-height']['200'].$description).toMatch(/\(number, converted to px\)$/);
  });

  it('writes the mapping table: one cell for a value both modes share, separate cells otherwise', () => {
    const result = convertFluent2({ read: microsoft });
    const table = mappingTableFluent2(result);
    expect(table.startsWith('<!-- Generated by scripts/onboard/fluent2-to-canonical.mjs')).toBe(true);
    expect(table.split('\n').filter((l) => l.startsWith('| `'))).toHaveLength(result.rows.light.length);
    expect(table).toMatch(/\| `radius\.small` \| `\d+px` \(both\) \| zip \| zip: semantic\.Corner-radius\.Small \|/);
    expect(table).toMatch(/\| `color\.brand\.background` \| light `#[0-9A-F]{6}`, dark `#[0-9A-F]{6}` \| zip \/ dark-theme \| light: zip: semantic\.Brand\.Background\.1\.Rest<br>dark: dark-theme: primitive\.Brand-70 /);
    expect(table).toMatch(/\| `font\.family\.base` \| `Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Helvetica, Arial, sans-serif` \(both\) \|/);
  });

  it('accepts a plain read function', () => {
    const read = (name: string) => microsoft(name);
    expect(convertFluent2({ read }).light).toEqual(committed('microsoft', 'light.tokens.json'));
  });

  const fluent = (edit: (name: string, doc: any) => void) => () => convertFluent2({ read: edited(microsoft, edit) });

  it('fails when two export files define the same token, or a token is missing', () => {
    expect(fluent((name, doc) => { if (name === 'typography.json') doc.semantic = { Neutral: { Foreground: { '1': { Rest: { $type: 'color', $value: '#000' } } } } }; })).toThrow(
      'typography.semantic.Neutral.Foreground.1.Rest is defined in two of the export\'s files',
    );
    expect(fluent((name, doc) => { if (name === 'semantic-mode-light.json') delete doc.semantic.Brand.Stroke; })).toThrow('the export has no semantic.Brand.Stroke.1.Rest');
  });

  it('fails on an alias that points at a missing token, and on an alias cycle', () => {
    expect(fluent((name, doc) => { if (name === 'semantic-shape.json') doc.component.Button.Container.$value = '{semantic.Corner-radius.Nope}'; })).toThrow('the export has no semantic.Corner-radius.Nope');
    expect(fluent((name, doc) => { if (name === 'semantic-shape.json') doc.component.Button.Container.$value = '{component.Button.Container}'; })).toThrow('alias chain from component.Button.Container is deeper than 32');
  });

  it('fails on a colour of the wrong type, a length that is not px and a weight or font that is not the right kind', () => {
    expect(fluent((name, doc) => { if (name === 'semantic-mode-light.json') doc.semantic.Neutral.Foreground['1'].Rest = { $type: 'dimension', $value: { value: 1, unit: 'px' } }; })).toThrow(
      'semantic.Neutral.Foreground.1.Rest: not an srgb colour',
    );
    expect(fluent((name, doc) => { if (name === 'primitive-primitive.json') doc.primitive.Typography['Font-size']['300'].$value = { value: 1, unit: 'rem' }; })).toThrow(
      'primitive.Typography.Font-size.300: expected a px length or a number, got dimension {"value":1,"unit":"rem"}',
    );
    expect(fluent((name, doc) => { if (name === 'primitive-primitive.json') doc.primitive.Typography.Weight.Bold.$value = 'bold'; })).toThrow('primitive.Typography.Weight.Bold: expected a number');
    expect(fluent((name, doc) => { if (name === 'primitive-primitive.json') doc.primitive.Typography['Font-family'].Base.$value = ['Inter']; })).toThrow(
      'primitive.Typography.Font-family.Base: expected a font name',
    );
  });

  it('fails when a gate adjustment is no longer needed', () => {
    // The dark danger text now passes on the dark card: the adjustment must be dropped from the table.
    expect(fluent((name, doc) => { if (name === 'semantic-mode-light.json') doc.semantic.Status.Danger.Foreground.Inverted.Rest.$value = '{primitive.Colors.Shared.Cranberry.Tint-40}'; })).toThrow(
      /semantic\.Status\.Danger\.Foreground\.Inverted\.Rest \(#[0-9A-F]{6}\) now passes 4\.5:1/,
    );
  });
});

describe('DTCG reading helpers', () => {
  it('nests dotted names, keeping existing branches', () => {
    const doc: Record<string, any> = {};
    setPath(doc, 'a.b.c', 1);
    setPath(doc, 'a.b.d', 2);
    setPath(doc, 'e', 3);
    expect(doc).toEqual({ a: { b: { c: 1, d: 2 } }, e: 3 });
  });

  it('reads opaque srgb only', () => {
    expect(srgbHex({ colorSpace: 'srgb', components: [1, 0, 0] }, 'x')).toBe('#FF0000');
    expect(srgbHex({ colorSpace: 'srgb', components: [0, 0, 1], alpha: 1 }, 'x')).toBe('#0000FF');
    expect(() => srgbHex({ colorSpace: 'srgb', components: [1, 0] }, 'x')).toThrow('x: not an srgb colour');
    expect(() => srgbHex('#FF0000', 'x')).toThrow('x: not an srgb colour');
    expect(() => srgbHex([1, 0, 0], 'x')).toThrow('x: not an srgb colour');
  });

  it('writes lengths and shadow layers as CSS, a single layer as well as a list', () => {
    expect(cssLength({ value: 0, unit: 'px' })).toBe('0');
    expect(cssLength({ value: 1.5, unit: 'rem' })).toBe('1.5rem');
    const layer = { color: { components: [0, 0, 0], alpha: 0.3333333 }, offsetX: { value: 0, unit: 'px' }, offsetY: { value: 2, unit: 'px' }, blur: { value: 4, unit: 'px' }, spread: { value: 0, unit: 'px' } };
    expect(cssShadow(layer, 's')).toBe('0 2px 4px 0 rgba(0, 0, 0, 0.3333)');
    expect(cssShadow([layer, layer], 's', 2)).toBe('0 2px 4px 0 rgba(0, 0, 0, 0.6667), 0 2px 4px 0 rgba(0, 0, 0, 0.6667)');
    expect(() => cssShadow([layer, 'nope'], 's')).toThrow('s: unsupported shadow layer');
  });

  it('merges trees, skipping $ keys, and refuses a token defined twice', () => {
    const target: Record<string, any> = { a: { b: { $value: 1 } } };
    mergeInto(target, { $schema: 'x', a: { c: { $value: 2 } }, d: { $value: 3 } }, 'f');
    expect(target).toEqual({ a: { b: { $value: 1 }, c: { $value: 2 } }, d: { $value: 3 } });
    expect(() => mergeInto(target, { a: { b: { $value: 9 } } }, 'g')).toThrow("g.a.b is defined in two of the export's files");
    // A group in one file cannot extend a token of another.
    expect(() => mergeInto(target, { d: { e: { $value: 4 } } }, 'h')).toThrow("h.d is defined in two of the export's files");
  });

  it('resolves aliases across merged files and refuses a path through a non-token', () => {
    const files: Record<string, any> = { one: { x: { $type: 'color', $value: '{y.z}' } }, two: { y: { z: { $type: 'color', $value: 'end' } } } };
    const exp = mergedExport((name) => files[name.replace(/\.json$/, '')], ['one', 'two']);
    expect(exp.resolve('x')).toEqual({ type: 'color', value: 'end', path: 'y.z' });
    expect(() => exp.resolve('y')).toThrow('the export has no y');
    expect(() => exp.resolve('x.$value.deeper')).toThrow('the export has no x.$value.deeper');
    // The source documents are cloned, never changed.
    expect(files.one.x.$value).toBe('{y.z}');
  });
});
