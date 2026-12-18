import { describe, expect, it } from 'vitest';
import { assembleSystem, baseLayer, modeRecord } from '@ds/tokens/compile';
import { canonicalTokens, contrastRatio, type CanonicalTokenName } from '@ds/tokens';
import { colorRoles, contrastGate, generateBrandStates, generateFromSeed, generateModeFrom, mcuSpecVersion, planFixes, type Seed } from '../src';
import { hctOf } from '../src/generate/palette';
import { presetById, prng } from './fixtures';

const valuesOf = (mode: ReturnType<typeof generateFromSeed>['modes']['light']) =>
  Object.fromEntries(Object.entries(mode).map(([n, g]) => [n, g!.value]));

/** A seed system over the Default preset, with optional authored overrides per mode. */
function seedSystem(seed: Seed, authored: Partial<Record<'light' | 'dark', Record<string, string>>> = {}) {
  const { modes, errors } = generateFromSeed(seed);
  expect(errors).toEqual([]);
  const base = presetById('default');
  return assembleSystem(
    { id: 'corpus', label: 'Corpus', version: '1.0.0', extends: 'default' },
    modeRecord((m) => ({ authored: authored[m] ?? {}, generated: valuesOf(modes[m]), base: baseLayer(base, m) })),
  );
}

describe('mode generator', () => {
  it('has a role (palette + tone per mode) for every canonical colour token', () => {
    const colours = canonicalTokens.filter((d) => d.type === 'color').map((d) => d.name);
    expect(Object.keys(colorRoles).sort()).toEqual([...colours].sort());
  });

  it('pins the newest MCU spec version 0.4.0 offers and records it with rule and inputs', () => {
    expect(mcuSpecVersion).toBe('2025');
    const { modes } = generateFromSeed({ primary: '#6750A4', corner: 'rounded', density: 'comfortable' });
    // Tone 40 of M3's baseline primary is the primary itself.
    expect(modes.light['color.brand.background']).toEqual({
      value: '#6750A4',
      provenance: { rule: 'seed-role', inputs: { palette: 'brand', source: '#6750A4', hue: expect.any(Number), chroma: expect.any(Number), tone: 40 }, mcuSpecVersion: '2025' },
    });
    expect(modes.dark['color.brand.foreground']!.provenance.inputs.tone).toBe(80);
    expect(modes.light['radius.control']).toEqual({ value: '8px', provenance: { rule: 'seed-corner', inputs: { corner: 'rounded' }, mcuSpecVersion } });
  });

  it('is deterministic, so regeneration is reproducible', () => {
    const seed: Seed = { primary: '#0F6CBD', secondary: '#C2410C', neutral: '#64748B', corner: 'sharp', density: 'compact' };
    expect(generateFromSeed(seed)).toEqual(generateFromSeed(seed));
  });

  it('derives radius from corner, spacing and size.unit from density, and the font family', () => {
    const { modes } = generateFromSeed({ primary: '#0F6CBD', fontFamily: 'Inter, sans-serif', corner: 'pill', density: 'comfortable' });
    const light = valuesOf(modes.light);
    expect(light).toMatchObject({
      'radius.control': '9999px',
      'size.unit': '5px',
      'spacing.xxs': '3px',
      'spacing.s': '10px',
      'spacing.xxxl': '40px',
      'size.control-height': '40px',
      'font.family.base': 'Inter, sans-serif',
    });
    expect(valuesOf(modes.dark)['size.unit']).toBe('5px');
  });

  it('rejects an invalid seed field by field', () => {
    const { errors } = generateFromSeed({ primary: 'url(x)', neutral: 'nope', fontFamily: '{}', corner: 'round' as never, density: 'toString' as never });
    expect(errors.map((e) => e.token)).toEqual(['seed.primary', 'seed.neutral', 'seed.corner', 'seed.density', 'seed.fontFamily']);
    expect(errors[0].reason).toBe('url() is not allowed');
  });

  it('dark from light keeps each colour’s hue and chroma and moves it to the dark-role tone', () => {
    const light: Partial<Record<CanonicalTokenName, string>> = { 'color.brand.background': '#C2410C', 'color.brand.foreground': '#C2410C', 'color.surface.card': '#FFFFFF', 'shadow.4': '0 1px 2px rgba(0, 0, 0, 0.1)' };
    const dark = generateModeFrom('dark', light);
    const fg = hctOf(dark['color.brand.foreground']!.value);
    const source = hctOf('#C2410C');
    expect(fg.tone).toBeCloseTo(80, 0);
    expect(fg.hue).toBeCloseTo(source.hue, -1);
    expect(hctOf(dark['color.brand.background']!.value).tone).toBeCloseTo(40, 0);
    expect(hctOf(dark['color.surface.card']!.value).tone).toBeCloseTo(10, 0);
    expect(dark['shadow.4']).toMatchObject({ value: '0 1px 2px rgba(0, 0, 0, 0.1)', provenance: { rule: 'dark-from-light' } });
    expect(dark['color.brand.foreground']!.provenance).toMatchObject({ rule: 'dark-from-light', inputs: { source: 'color.brand.foreground', light: '#C2410C', tone: 80 } });
  });

  it('brand states step away from the on-brand text, so its contrast only grows', () => {
    for (const [fill, onBrand] of [['#C2410C', '#FFFFFF'], ['#E5E5E5', '#171717']]) {
      const states = generateBrandStates(fill, onBrand);
      const base = contrastRatio(fill, onBrand);
      const hover = contrastRatio(states['color.brand.background-hover']!.value, onBrand);
      const pressed = contrastRatio(states['color.brand.background-pressed']!.value, onBrand);
      expect(hover).toBeGreaterThan(base);
      expect(pressed).toBeGreaterThan(hover);
    }
  });
});

describe('WCAG corpus: 200 random seeds × both modes', () => {
  const random = prng(1_000_003);
  const seeds = Array.from({ length: 200 }, (): Seed => ({
    primary: random.hex(),
    ...(random.next() < 0.5 ? { secondary: random.hex() } : {}),
    ...(random.next() < 0.5 ? { neutral: random.hex() } : {}),
    corner: random.pick(['sharp', 'rounded', 'pill'] as const),
    density: random.pick(['compact', 'comfortable'] as const),
  }));

  it('every generated system passes the gate in every mode', () => {
    const failures = seeds.flatMap((seed) =>
      contrastGate(seedSystem(seed))
        .results.filter((r) => !r.pass)
        .map((r) => `${seed.primary} ${r.mode} ${r.fg}/${r.bg} ${r.ratio.toFixed(2)}`),
    );
    expect(failures).toEqual([]);
  });

  it('with random authored brand colours, every failure yields a suggestion that passes once applied', () => {
    let failures = 0;
    for (const seed of seeds) {
      const authored = modeRecord(() => ({ 'color.brand.foreground': random.hex(), 'color.brand.background': random.hex() }));
      const system = seedSystem(seed, authored);
      const gate = contrastGate(system);
      const failing = gate.results.filter((r) => !r.pass);
      failures += failing.length;
      expect(gate.suggestions).toHaveLength(failing.length);
      for (const s of gate.suggestions) {
        expect(s.suggestedRatio, `${seed.primary} ${s.mode} ${s.fg}`).toBeGreaterThanOrEqual(s.min);
        const tokens = { ...system.tokens[s.mode], [s.token]: s.suggested };
        expect(contrastRatio(tokens[s.fg], tokens[s.bg])).toBeGreaterThanOrEqual(s.min);
      }
      // Applied together (with brand states regenerated), the suggestions make the whole system pass.
      const plan = planFixes(system);
      expect(plan.passed, seed.primary).toBe(true);
      const patched = { ...system, tokens: modeRecord((m) => ({ ...system.tokens[m], ...plan.patches[m] })) } as typeof system;
      expect(contrastGate(patched).passed, seed.primary).toBe(true);
    }
    expect(failures).toBeGreaterThan(50); // the corpus really exercises suggestions
  });
});
