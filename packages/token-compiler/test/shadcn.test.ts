import { describe, expect, it } from 'vitest';
import { findSystem } from '@ds/tokens/catalog';
import { colorModes } from '@ds/tokens';
import { compileDesignSystem, importShadcnCss, shadcnToCanonical } from '../src';
import { parseStylesheet } from '../src/css/stylesheet';
import { presets } from './fixtures';

/** The shadcn/ui v4 default (neutral) theme, as `shadcn init` writes it into globals.css. */
const shadcnDefault = `
@import "tailwindcss";
@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
  --radius-lg: var(--radius);
}

:root {
  --radius: 0.625rem;
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.145 0 0);
  --popover: oklch(1 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --secondary: oklch(0.97 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.556 0 0);
  --accent: oklch(0.97 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --border: oklch(0.922 0 0);
  --input: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --chart-1: oklch(0.646 0.222 41.116);
  --sidebar: oklch(0.985 0 0);
}

.dark {
  --background: oklch(0.145 0 0);
  --foreground: oklch(0.985 0 0);
  --card: oklch(0.205 0 0);
  --popover: oklch(0.205 0 0);
  --primary: oklch(0.922 0 0);
  --primary-foreground: oklch(0.205 0 0);
  --secondary: oklch(0.269 0 0);
  --muted: oklch(0.269 0 0);
  --muted-foreground: oklch(0.708 0 0);
  --accent: oklch(0.269 0 0);
  --destructive: oklch(0.704 0.191 22.216);
  --border: oklch(1 0 0 / 10%);
  --input: oklch(1 0 0 / 15%);
  --ring: oklch(0.556 0 0);
}

@layer base {
  * { @apply border-border outline-ring/50; }
}
`;

const values = (result: ReturnType<typeof importShadcnCss>, mode: 'light' | 'dark') =>
  Object.fromEntries(Object.entries(result.modes[mode] ?? {}).map(([n, t]) => [n, t.value]));

describe('shadcn theme CSS importer', () => {
  it('maps the default v4 theme: oklch, rem radius, translucent dark borders', () => {
    const result = importShadcnCss(shadcnDefault);
    expect(result.errors).toEqual([]);
    expect(values(result, 'light')).toMatchObject({
      'color.brand.background': 'oklch(0.205 0 0)',
      'color.surface.canvas': 'oklch(1 0 0)',
      'radius.medium': '10px',
    });
    // .dark only overrides: --radius still applies; translucent strokes are composited over --background.
    expect(values(result, 'dark')).toMatchObject({ 'radius.medium': '10px', 'color.stroke.2': '#232323', 'color.stroke.1': '#2F2F2F' });
    expect(result.unmapped).toEqual(['--card-foreground', '--chart-1', '--sidebar']);
    expect(result.warnings.map((w) => w.reason)).toEqual(
      expect.arrayContaining([
        'skipped @import',
        'skipped @custom-variant',
        'skipped @theme',
        'skipped @layer',
        '0.625rem converted to 10px (16px root)',
        'translucent oklch(1 0 0 / 10%) composited over --background to #232323',
      ]),
    );
  });

  it('compiles over a preset; the gate flags shadcn’s low-contrast pairs, each with a passing suggestion', async () => {
    const { system, report } = await compileDesignSystem(
      { id: 'shadcn', label: 'shadcn', version: '1.0.0', extends: 'default', source: { format: 'shadcn-css', css: shadcnDefault } },
      { presets },
    );
    expect(report.errors).toEqual([]);
    expect(system!.tokens.light).toMatchObject({ 'color.brand.background': '#171717', 'color.foreground.on-brand': '#FAFAFA', 'radius.medium': '10px' });
    expect(system!.manifest.origins.light['color.brand.background-hover']).toBe('generated');
    // shadcn's grey ring on white measures 2.6:1, and its destructive red on the base preset's
    // danger tint falls below 4.5:1 (caught by the danger-on-danger-background pair).
    const failures = report.contrast.filter((r) => !r.pass).map((r) => `${r.mode} ${r.fg} on ${r.bg}`);
    expect(failures.sort()).toEqual([
      'light color.focus.stroke-outer on color.surface.canvas',
      'light color.status.danger.foreground on color.status.danger.background',
    ]);
    expect(report.passed).toBe(false);
    expect(report.suggestions.map((s) => s.token).sort()).toEqual(['color.focus.stroke-outer', 'color.status.danger.foreground']);
    for (const s of report.suggestions) expect(s.suggestedRatio).toBeGreaterThanOrEqual(s.min);
  });

  it('round-trips: a system written as shadcn variables imports back to the same canonical values', () => {
    const system = findSystem('default')!;
    const block = (mode: 'light' | 'dark') =>
      Object.entries(shadcnToCanonical)
        .map(([variable, canonical]) => `  ${variable}: ${system.tokens[mode][canonical]};`)
        .join('\n');
    const result = importShadcnCss(`:root {\n${block('light')}\n}\n.dark {\n${block('dark')}\n}\n`);
    expect(result.errors).toEqual([]);
    for (const mode of colorModes) {
      const expected = Object.fromEntries(Object.values(shadcnToCanonical).map((c) => [c, system.tokens[mode][c]]));
      expect(values(result, mode)).toEqual(expected);
    }
  });

  it('resolves var() to declared or canonical variables, and bare HSL channels', () => {
    const result = importShadcnCss(`
      :root { --brand: 24 95% 39%; --primary: var(--brand); --ring: var(--ds-color-brand-background); --radius: 8px; }
      .dark { --brand: 24 95% 60%; }
    `);
    expect(result.errors).toEqual([]);
    expect(values(result, 'light')).toMatchObject({ 'color.brand.background': 'hsl(24 95% 39%)', 'color.focus.stroke-outer': 'hsl(24 95% 39%)' });
    expect(values(result, 'dark')).toMatchObject({ 'color.brand.background': 'hsl(24 95% 60%)' });
  });

  it('reports var() cycles, unresolved references and fallbacks', () => {
    const result = importShadcnCss(':root { --primary: var(--ring); --ring: var(--primary); --card: var(--nope); --border: var(--x, red); }');
    expect(result.errors.map((e) => `${e.token}: ${e.reason}`)).toEqual([
      '--primary: var() cycle: --primary → --ring → --primary',
      // --ring is cached as part of the cycle found from --primary (each variable resolves once).
      '--ring: var() cycle: --primary → --ring → --primary',
      '--card: var(--nope) does not resolve to a declared variable or a mapped canonical token',
      '--border: unsupported var() "var(--x, red)" (fallbacks are not supported)',
    ]);
  });

  it('never passes CSS through: hostile values reach the sanitizer and are rejected', async () => {
    const css = `
      :root {
        --primary: url(https://evil.example/track.png);
        --background: red /* x */ blue;
        --radius: expression(alert(1));
        color: red;
      }
      body { --primary: blue; }
    `;
    const { report } = await compileDesignSystem(
      { id: 'evil', label: 'Evil', version: '1.0.0', extends: 'default', source: { format: 'shadcn-css', css } },
      { presets },
    );
    expect(report.passed).toBe(false);
    expect(report.errors.map((e) => `${e.mode} ${e.token}: ${e.reason}`)).toEqual(
      expect.arrayContaining([
        'light color.brand.background: url() is not allowed (from --primary)',
        'light color.surface.canvas: comments are not allowed (from --background)',
        'light radius.medium: expression() is not allowed (from --radius)',
      ]),
    );
    expect(report.warnings.map((w) => w.reason)).toEqual(
      expect.arrayContaining(['rule ignored (only :root and .dark are read)', 'skipped property color in :root']),
    );
  });

  it('the stylesheet reader skips at-rules and nested rules without interpreting them', () => {
    const sheet = parseStylesheet('@media (x) { :root { --primary: red; } } :root { --a: 1; .x { --b: 2; } --c: 3 }');
    expect(sheet.rules).toHaveLength(1);
    expect(sheet.rules[0].declarations.map((d) => d.name)).toEqual(['--a', '--c']);
    expect(sheet.skipped).toEqual(['@media', 'nested rule ".x" in :root']);
  });
});
