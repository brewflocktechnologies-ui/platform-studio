import { describe, expect, it } from 'vitest';
import { canonicalToDtcg } from '@ds/tokens/adapters';
import { findSystem } from '@ds/tokens/catalog';
import { colorModes } from '@ds/tokens';
import { compileDesignSystem, importDtcg, resolveModes, type DtcgDocument, type ResolverDocument } from '../src';
import { presets } from './fixtures';

const values = (result: ReturnType<typeof importDtcg>, mode: 'light' | 'dark') =>
  Object.fromEntries(Object.entries(result.modes[mode] ?? {}).map(([n, t]) => [n, t.value]));

describe('DTCG 2025.10 importer', () => {
  it('round-trips a compiled system: tokens.json → DTCG → import → compile gives the same tokens', async () => {
    const source = findSystem('default')!;
    const modes = Object.fromEntries(colorModes.map((m) => [m, canonicalToDtcg(source.tokens[m]) as DtcgDocument]));
    const imported = importDtcg(modes);
    expect(imported.errors).toEqual([]);
    expect(imported.unmapped).toEqual([]);
    for (const mode of colorModes) expect(values(imported, mode)).toEqual(source.tokens[mode]);
    const { system, report } = await compileDesignSystem({ id: 'acme', label: 'Acme', version: '1.0.0', source: { format: 'dtcg', modes } }, { presets });
    expect(report.passed).toBe(true);
    expect(system!.tokens).toEqual(source.tokens);
  });

  it('inherits $type from the nearest group and resolves aliases, including inside composite values', () => {
    const doc: DtcgDocument = {
      palette: { $type: 'color', orange: { 600: { $value: '#C2410C' } }, ink: { $value: '#000000' } },
      color: {
        brand: { background: { $value: '{palette.orange.600}' }, stroke: { $value: '{color.brand.background}' } },
      },
      shadow: {
        $type: 'shadow',
        4: { $value: { color: '{palette.ink}', offsetX: { value: 0, unit: 'px' }, offsetY: { value: 2, unit: 'px' }, blur: { value: 4, unit: 'px' }, spread: { value: 0, unit: 'px' } } },
      },
    };
    const result = importDtcg({ light: doc });
    expect(result.errors).toEqual([]);
    expect(result.modes.light!['color.brand.stroke']).toEqual({ value: '#C2410C', source: 'color.brand.stroke', sourceType: 'color' });
    expect(values(result, 'light')['shadow.4']).toBe('0px 2px 4px 0px #000000');
    expect(result.unmapped).toEqual(['palette.ink', 'palette.orange.600']);
  });

  it('converts 2025.10 structured values to CSS for the sanitizer', () => {
    const result = importDtcg({
      light: {
        color: { brand: { background: { $type: 'color', $value: { colorSpace: 'srgb', components: [1, 0.5, 0], alpha: 1, hex: '#ff8000' } } } },
        font: {
          family: { base: { $type: 'fontFamily', $value: ['Inter Variable', 'system-ui', 'sans-serif'] } },
          weight: { bold: { $type: 'fontWeight', $value: 'extra-bold' } },
        },
        radius: { medium: { $type: 'dimension', $value: { value: 6, unit: 'px' } } },
      },
    });
    expect(result.errors).toEqual([]);
    expect(values(result, 'light')).toEqual({
      'color.brand.background': 'rgb(255 127.5 0)',
      'font.family.base': "'Inter Variable', system-ui, sans-serif",
      'font.weight.bold': 800,
      'radius.medium': '6px',
    });
  });

  it('detects alias cycles and dangling aliases with the token path', () => {
    const result = importDtcg({
      light: {
        color: {
          $type: 'color',
          brand: { background: { $value: '{color.brand.stroke}' }, stroke: { $value: '{color.brand.foreground}' }, foreground: { $value: '{color.brand.background}' } },
          surface: { card: { $value: '{color.nowhere}' } },
        },
      },
    });
    expect(result.errors).toEqual(
      expect.arrayContaining([
        { token: 'color.brand.background', mode: 'light', reason: 'alias cycle: color.brand.background → color.brand.stroke → color.brand.foreground → color.brand.background' },
        { token: 'color.surface.card', mode: 'light', reason: 'alias {color.nowhere} points at no token' },
      ]),
    );
    expect(result.modes.light).toEqual({});
  });

  it('applies a user mapping and reports unmapped tokens and bad mapping entries', () => {
    const doc: DtcgDocument = { brand: { $type: 'color', primary: { $value: '#1D4ED8' }, accent: { $value: '#F59E0B' } } };
    const result = importDtcg({ light: doc }, { 'color.brand.background': 'brand.primary', 'color.brand.nope': 'brand.accent', 'color.brand.stroke': 'brand.missing' });
    expect(values(result, 'light')).toEqual({ 'color.brand.background': '#1D4ED8' });
    expect(result.unmapped).toEqual(['brand.accent']);
    expect(result.errors).toEqual([
      { token: 'color.brand.nope', reason: 'mapping targets an unknown canonical token' },
      { token: 'color.brand.stroke', value: 'brand.missing', reason: 'mapping points at "brand.missing", which no mode defines' },
    ]);
  });

  it('rejects invalid names, non-token leaves and unsupported colour spaces', () => {
    const result = importDtcg({
      light: {
        'bad.name': { $value: '#000000' },
        color: { brand: { background: { $type: 'color', $value: { colorSpace: 'display-p3', components: [1, 0, 0] } }, stroke: 'red' } },
      },
    });
    expect(result.errors.map((e) => `${e.token}: ${e.reason}`)).toEqual([
      'bad.name: DTCG names must not contain "{", "}" or "." or be a prototype key',
      'color.brand.stroke: expected a group or a token object',
      'color.brand.background: colour space "display-p3" is not supported (use srgb, hsl, oklch or oklab)',
    ]);
  });
});

describe('DTCG Resolver 2025.10', () => {
  const resolver: ResolverDocument = {
    sets: { foundation: { sources: [{ $ref: 'foundation.json' }] } },
    modifiers: {
      theme: { contexts: { light: [{ $ref: 'light.json' }], dark: [{ color: { $type: 'color', brand: { background: { $value: '#9A3412' } } } }] }, default: 'light' },
      density: { contexts: { compact: [{ radius: { $type: 'dimension', medium: { $value: '2px' } } }] }, default: 'compact' },
    },
    resolutionOrder: [{ $ref: '#/sets/foundation' }, { $ref: '#/modifiers/theme' }, { $ref: '#/modifiers/density' }],
  };
  const files = {
    'foundation.json': { radius: { $type: 'dimension', medium: { $value: '6px' } }, color: { $type: 'color', brand: { background: { $value: '#000000' } } } },
    'light.json': { color: { $type: 'color', brand: { background: { $value: '#C2410C' } } } },
  };

  it('maps the light/dark modifier contexts to modes; other modifiers use their default; later entries win', () => {
    const modes = resolveModes(resolver, files);
    const result = importDtcg(modes);
    expect(values(result, 'light')).toEqual({ 'color.brand.background': '#C2410C', 'radius.medium': '2px' });
    expect(values(result, 'dark')).toEqual({ 'color.brand.background': '#9A3412', 'radius.medium': '2px' });
  });

  it('reports unsupported or broken documents', () => {
    expect(() => resolveModes({ resolutionOrder: [{ $ref: 'other.json#/x' }] })).toThrow(/unsupported \$ref/);
    expect(() => resolveModes({ ...resolver, resolutionOrder: [{ $ref: '#/sets/foundation' }] }, files)).toThrow(/exactly one modifier needs light\/dark contexts, found 0/);
    expect(() => resolveModes(resolver, {})).toThrow(/no file "foundation.json" was supplied/);
  });

  it('compiles through compileDesignSystem with the resolver format', async () => {
    const { report } = await compileDesignSystem(
      { id: 'acme', label: 'Acme', version: '1.0.0', extends: 'default', source: { format: 'dtcg-resolver', resolver, files } },
      { presets },
    );
    expect(report.errors).toEqual([]);
    const broken = await compileDesignSystem(
      { id: 'acme', label: 'Acme', version: '1.0.0', extends: 'default', source: { format: 'dtcg-resolver', resolver, files: {} } },
      { presets },
    );
    expect(broken.report.errors[0]).toMatchObject({ token: 'resolver', reason: expect.stringMatching(/foundation\.json/) });
  });
});
