import { describe, expect, it } from 'vitest';
import { builtInSystems } from '../src/catalog';
import { designSystemFontProblem, fontFaceRule, type DesignSystemFont } from '../src/system';

const sha = '0123456789abcdef'.repeat(4);
const font: DesignSystemFont = { family: 'ds-acme-brand-sans', src: `/fonts/acme/${sha}.woff2`, display: 'swap' };

describe('manifest web fonts', () => {
  it('built-in systems declare no fonts (the field is optional and omitted)', () => {
    for (const system of builtInSystems) expect(system.manifest).not.toHaveProperty('fonts');
  });

  it('a font must belong to its system', () => {
    expect(designSystemFontProblem('acme', font)).toBeUndefined();
    expect(designSystemFontProblem('globex', font)).toMatch(/family must be "ds-globex-<name>"/);
    expect(designSystemFontProblem('acme', { ...font, src: `/fonts/globex/${sha}.woff2` })).toMatch(/src must be/);
    expect(designSystemFontProblem('acme', null)).toMatch(/object/);
  });

  it('serialises @font-face from validated parts, relative to the CDN base', () => {
    expect(fontFaceRule('acme', font)).toBe(`@font-face{font-family:"ds-acme-brand-sans";src:url("/fonts/acme/${sha}.woff2") format("woff2");font-display:swap}`);
    expect(fontFaceRule('acme', { ...font, weight: '100 900', style: 'italic' }, 'https://cdn.example/')).toBe(
      `@font-face{font-family:"ds-acme-brand-sans";src:url("https://cdn.example/fonts/acme/${sha}.woff2") format("woff2");font-weight:100 900;font-style:italic;font-display:swap}`,
    );
  });

  it('refuses to serialise anything that could inject CSS', () => {
    expect(() => fontFaceRule('acme', { ...font, display: 'swap}*{color:red' as never })).toThrow(/Invalid font/);
    expect(() => fontFaceRule('acme', font, 'javascript:alert(1)')).toThrow(/Invalid CDN base/);
    expect(() => fontFaceRule('acme', font, 'https://x") ; }')).toThrow(/Invalid CDN base/);
    expect(() => fontFaceRule('../acme', font)).toThrow(/Invalid design-system id/);
  });
});
