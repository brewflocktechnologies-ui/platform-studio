/**
 * The edges of two low-level readers the importers sit on: DTCG 2025.10 structured values to CSS text (every refusal
 * is a reason, never a throw) and the top-level stylesheet reader (anything it does not interpret is reported).
 */
import { describe, expect, it } from 'vitest';
import { dtcgValueToCss } from '../src/importers/dtcg-values.ts';
import { parseStylesheet } from '../src/css/stylesheet.ts';
import { serialize } from '../src/css/tokenizer.ts';

describe('dtcgValueToCss', () => {
  it('refuses a type it does not know, including inherited property names', () => {
    expect(dtcgValueToCss('gradient', [])).toEqual({ ok: false, reason: '$type "gradient" is not supported' });
    expect(dtcgValueToCss('toString', 'x')).toEqual({ ok: false, reason: '$type "toString" is not supported' });
  });

  it('writes colours in each supported space, with alpha and "none" components', () => {
    expect(dtcgValueToCss('color', { colorSpace: 'srgb', components: [1, 0, 0.5] })).toEqual({ ok: true, css: 'rgb(255 0 127.5)' });
    expect(dtcgValueToCss('color', { colorSpace: 'hsl', components: [120, 50, 25], alpha: 0.5 })).toEqual({ ok: true, css: 'hsl(120 50% 25% / 0.5)' });
    expect(dtcgValueToCss('color', { colorSpace: 'oklch', components: [0.6, 0.1, 'none'] })).toEqual({ ok: true, css: 'oklch(0.6 0.1 none)' });
    expect(dtcgValueToCss('color', { colorSpace: 'oklab', components: [0.5, 0.1, -0.1], alpha: 1 })).toEqual({ ok: true, css: 'oklab(0.5 0.1 -0.1)' });
  });

  it("uses the sRGB hex fallback of a space it cannot express, but only for an opaque colour", () => {
    expect(dtcgValueToCss('color', { colorSpace: 'display-p3', components: [1, 0, 0], hex: '#ff0000' })).toEqual({ ok: true, css: '#ff0000' });
    expect(dtcgValueToCss('color', { colorSpace: 'display-p3', components: [1, 0, 0], hex: '#ff0000', alpha: 0.5 })).toEqual({
      ok: false,
      reason: 'colour space "display-p3" is not supported (use srgb, hsl, oklch or oklab)',
    });
    expect(dtcgValueToCss('color', { components: [1, 0, 0] })).toEqual({ ok: false, reason: 'colour space "undefined" is not supported (use srgb, hsl, oklch or oklab)' });
  });

  it('refuses malformed colours with a reason', () => {
    expect(dtcgValueToCss('color', 42)).toEqual({ ok: false, reason: 'colour must be a string or a DTCG colour object' });
    expect(dtcgValueToCss('color', { colorSpace: 'srgb', components: [1, 0, 0], alpha: '50%' })).toEqual({ ok: false, reason: 'colour alpha must be a number' });
    expect(dtcgValueToCss('color', { colorSpace: 'srgb', components: [1, 0] })).toEqual({ ok: false, reason: 'colour needs three components' });
    expect(dtcgValueToCss('color', { colorSpace: 'srgb', components: '1 0 0' })).toEqual({ ok: false, reason: 'colour needs three components' });
    expect(dtcgValueToCss('color', { colorSpace: 'srgb', components: [1, '0', 0] })).toEqual({ ok: false, reason: 'colour components must be numbers or "none"' });
  });

  it('writes and refuses measures, numbers and font families', () => {
    expect(dtcgValueToCss('dimension', { value: 4, unit: 'px' })).toEqual({ ok: true, css: '4px' });
    expect(dtcgValueToCss('duration', 200)).toEqual({ ok: true, css: 200 });
    expect(dtcgValueToCss('duration', { value: '200', unit: 'ms' })).toEqual({ ok: false, reason: 'duration must be a string or { value, unit }' });
    expect(dtcgValueToCss('number', '1.5')).toEqual({ ok: true, css: '1.5' });
    expect(dtcgValueToCss('number', null)).toEqual({ ok: false, reason: 'number must be a number' });
    expect(dtcgValueToCss('fontFamily', ['Inter', 'Segoe UI', 'sans-serif'])).toEqual({ ok: true, css: "Inter, 'Segoe UI', sans-serif" });
    expect(dtcgValueToCss('fontFamily', ['Inter', 3])).toEqual({ ok: false, reason: 'font family must be a string or an array of names' });
    expect(dtcgValueToCss('fontFamily', { family: 'Inter' })).toEqual({ ok: false, reason: 'font family must be a string or an array of names' });
  });

  it('maps DTCG weight names, passes other strings through for the sanitizer, and refuses other values', () => {
    expect(dtcgValueToCss('fontWeight', 'semi-bold')).toEqual({ ok: true, css: 600 });
    expect(dtcgValueToCss('fontWeight', 'extra-black')).toEqual({ ok: true, css: 950 });
    expect(dtcgValueToCss('fontWeight', 'constructor')).toEqual({ ok: true, css: 'constructor' });
    expect(dtcgValueToCss('fontWeight', 450)).toEqual({ ok: true, css: 450 });
    expect(dtcgValueToCss('fontWeight', true)).toEqual({ ok: false, reason: 'font weight must be a number or a DTCG weight name' });
  });

  it('writes cubic béziers and refuses anything but four numbers', () => {
    expect(dtcgValueToCss('cubicBezier', [0.4, 0, 0.2, 1])).toEqual({ ok: true, css: 'cubic-bezier(0.4, 0, 0.2, 1)' });
    expect(dtcgValueToCss('cubicBezier', 'ease-in')).toEqual({ ok: true, css: 'ease-in' });
    expect(dtcgValueToCss('cubicBezier', [0.4, 0, 0.2])).toEqual({ ok: false, reason: 'cubic bezier must be an array of four numbers' });
    expect(dtcgValueToCss('cubicBezier', [0.4, 0, '0.2', 1])).toEqual({ ok: false, reason: 'cubic bezier must be an array of four numbers' });
  });

  it('writes shadow layers, inset and partial ones, and stops at the first bad layer', () => {
    const colour = { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.2 };
    expect(dtcgValueToCss('shadow', { inset: true, offsetX: { value: 0, unit: 'px' }, offsetY: '1px', color: colour })).toEqual({ ok: true, css: 'inset 0px 1px rgb(0 0 0 / 0.2)' });
    expect(dtcgValueToCss('shadow', [{ blur: 2, color: 'black' }, { spread: '1px', color: 'red' }])).toEqual({ ok: true, css: '2 black, 1px red' });
    expect(dtcgValueToCss('shadow', [{ color: 'black' }, 'bad'])).toEqual({ ok: false, reason: 'shadow must be a string, a shadow object or an array of them' });
    expect(dtcgValueToCss('shadow', { blur: { value: '2' }, color: 'black' })).toEqual({ ok: false, reason: 'shadow blur must be a string or { value, unit }' });
    expect(dtcgValueToCss('shadow', { blur: 2, color: 7 })).toEqual({ ok: false, reason: 'colour must be a string or a DTCG colour object' });
  });
});

describe('parseStylesheet', () => {
  it('reports a malformed declaration, a regular property and a nested rule, and keeps the custom properties', () => {
    const { rules, skipped } = parseStylesheet(':root { color: red; 42px; --gap; --a: 1px ; .x { --b: 2 } --c:3 }');
    expect(rules).toHaveLength(1);
    expect(rules[0]!.selector).toBe(':root');
    expect(rules[0]!.declarations.map((d) => [d.name, serialize(d.value)])).toEqual([['--a', '1px'], ['--c', '3']]);
    expect(skipped).toEqual(['property color in :root', 'malformed declaration "42px" in :root', 'malformed declaration "--gap" in :root', 'nested rule ".x" in :root']);
  });

  it('reports stray text and at-rules, and reads an unclosed block to the end', () => {
    expect(parseStylesheet('oops; @import "x.css"; @layer base { :root { --a: 1 } }').skipped).toEqual(['stray "oops"', '@import', '@layer']);
    const unclosed = parseStylesheet(':root { --a: 1; .nested { --b: 2;');
    expect(unclosed.rules.map((r) => [r.selector, r.declarations.map((d) => d.name)])).toEqual([[':root', ['--a']]]);
    expect(unclosed.skipped).toEqual(['nested rule ".nested" in :root']);
  });

  it('keeps the last value of an unclosed final block', () => {
    const { rules, skipped } = parseStylesheet(':root { --a: 1px; --b: 12px');
    expect(rules[0]!.declarations.map((d) => [d.name, serialize(d.value)])).toEqual([['--a', '1px'], ['--b', '12px']]);
    expect(skipped).toEqual([]);
    // A closed block is unchanged: the `}` is never part of the last value.
    expect(parseStylesheet(':root { --b: 12px }').rules[0]!.declarations.map((d) => serialize(d.value))).toEqual(['12px']);
  });
});
