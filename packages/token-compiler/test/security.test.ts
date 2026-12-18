/** Resource exhaustion, prototype keys and number spellings (security review fixes). */
import { describe, expect, it } from 'vitest';
import { compileDesignSystem, importDtcg, importShadcnCss, importSource, inputLimits, resolveModes, sanitizeValue, type DtcgDocument } from '../src';
import { presets } from './fixtures';

/** Runs `fn`, asserting it finishes in under `ms`. */
function fast<T>(fn: () => T, ms = 200): T {
  const start = performance.now();
  const result = fn();
  expect(performance.now() - start).toBeLessThan(ms);
  return result;
}

const reasons = (result: { errors: { reason: string }[] }) => result.errors.map((e) => e.reason);

describe('alias and var() expansion is linear and capped', () => {
  it('DTCG: 22 doubling levels of composite aliases fail fast with a clear issue', () => {
    const level: DtcgDocument = { $type: 'shadow', l0: { $value: '0 0 1px #000000' } };
    for (let i = 1; i <= 22; i++) level[`l${i}`] = { $value: [`{level.l${i - 1}}`, `{level.l${i - 1}}`] };
    const result = fast(() => importDtcg({ light: { level, shadow: { 4: { $value: '{level.l22}' } } } }));
    expect(result.errors).toEqual([{ token: 'shadow.4', mode: 'light', reason: `value expands beyond ${inputLimits.expandedLength} characters` }]);
  });

  it('DTCG: a long alias chain is capped', () => {
    const color: DtcgDocument = { $type: 'color', c0: { $value: '#000000' } };
    for (let i = 1; i <= 40; i++) color[`c${i}`] = { $value: `{color.c${i - 1}}` };
    color.brand = { background: { $value: '{color.c40}' } };
    const result = fast(() => importDtcg({ light: { color } }));
    expect(reasons(result)).toEqual([`alias chain is deeper than ${inputLimits.aliasDepth}`]);
  });

  it('shadcn: 22 doubling levels of var() fail fast with a clear issue', () => {
    const lines = ['--v0: red;'];
    for (let i = 1; i <= 22; i++) lines.push(`--v${i}: var(--v${i - 1}) var(--v${i - 1});`);
    const result = fast(() => importShadcnCss(`:root { ${lines.join(' ')} --primary: var(--v22); }`));
    expect(result.errors).toEqual([{ token: '--primary', mode: 'light', reason: `value expands beyond ${inputLimits.expandedLength} characters` }]);
  });

  it('shadcn: a long var() chain is capped', () => {
    const lines = ['--v0: red;'];
    for (let i = 1; i <= 40; i++) lines.push(`--v${i}: var(--v${i - 1});`);
    const result = fast(() => importShadcnCss(`:root { ${lines.join(' ')} --primary: var(--v40); }`));
    expect(reasons(result)).toEqual([`var() chain is deeper than ${inputLimits.aliasDepth}`]);
  });
});

describe('input limits are enforced before importing', () => {
  const dtcgOf = (light: DtcgDocument) => ({ format: 'dtcg', modes: { light } }) as const;

  it('20,000 nested groups are rejected without blowing the stack', () => {
    const root: DtcgDocument = {};
    let node = root;
    for (let i = 0; i < 20_000; i++) node = node.g = {} as DtcgDocument;
    const result = fast(() => importSource(dtcgOf(root)));
    expect(reasons(result)).toEqual([`nesting is deeper than ${inputLimits.depth} levels`]);
  });

  it('size and token count', () => {
    expect(reasons(importSource(dtcgOf({ a: { $value: 'x'.repeat(inputLimits.bytes + 1) } })))).toEqual([
      `source is larger than ${inputLimits.bytes} characters`,
    ]);
    const many = Object.fromEntries(Array.from({ length: inputLimits.tokens + 1 }, (_, i) => [`t${i}`, { $value: '1px' }]));
    expect(reasons(fast(() => importSource(dtcgOf(many))))).toEqual([`source has more than ${inputLimits.tokens} tokens`]);
  });

  it('stylesheets: size, declaration count and brace depth', () => {
    const css = (body: string) => importSource({ format: 'shadcn-css', css: body });
    expect(reasons(css(' '.repeat(inputLimits.bytes + 1)))).toEqual([`stylesheet is larger than ${inputLimits.bytes} characters`]);
    expect(reasons(css(`:root{${Array.from({ length: inputLimits.tokens + 1 }, (_, i) => `--v${i}:1px;`).join('')}}`))).toEqual([
      `stylesheet has more than ${inputLimits.tokens} declarations`,
    ]);
    expect(reasons(css(`${'@media x {'.repeat(40)}${'}'.repeat(40)}`))).toEqual([`stylesheet nesting is deeper than ${inputLimits.depth} levels`]);
    expect(reasons(importSource({ format: 'shadcn-css', css: 42 } as never))).toEqual(['stylesheet must be a string']);
  });

  it('a throwing importer becomes an issue, not an exception', async () => {
    const result = importSource({ format: 'dtcg-resolver', resolver: null } as never);
    expect(result.errors[0].token).toMatch(/resolver|source/);
    const compiled = await compileDesignSystem({ id: 't', label: 'T', version: '1.0.0', source: undefined } as never, { presets });
    expect(compiled.report.passed).toBe(false);
  });
});

describe('prototype keys never reach a prototype', () => {
  const parse = (json: string) => JSON.parse(json) as DtcgDocument;

  it('DTCG groups, $type and structured values', () => {
    const result = importDtcg({
      light: parse(`{
        "__proto__": { "polluted": { "$value": "#000000" } },
        "constructor": { "$value": "#000000" },
        "color": { "brand": {
          "background": { "$type": "constructor", "$value": "#000000" },
          "stroke": { "$type": "color", "$value": { "colorSpace": "constructor", "components": [0, 0, 0] } }
        } },
        "font": { "weight": { "bold": { "$type": "fontWeight", "$value": "toString" } } }
      }`),
    });
    // Prototype-keyed groups are dropped while merging documents; typed lookups only read own keys.
    expect(result.errors.map((e) => `${e.token}: ${e.reason}`)).toEqual([
      'color.brand.background: $type "constructor" is not supported',
      'color.brand.stroke: colour space "constructor" is not supported (use srgb, hsl, oklch or oklab)',
    ]);
    expect(result.unmapped).toEqual([]);
    expect(result.modes.light!['font.weight.bold'].value).toBe('toString'); // left for the sanitizer to reject
    expect(sanitizeValue('fontWeight', 'toString')).toMatchObject({ ok: false });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('resolver sets, modifiers, contexts and files', () => {
    expect(() => resolveModes({ resolutionOrder: [{ $ref: '#/sets/constructor' }] })).toThrow(/no set "constructor"/);
    expect(() => resolveModes({ resolutionOrder: [{ $ref: '#/modifiers/toString' }] })).toThrow(/no modifier "toString"/);
    const doc = { sets: { s: { sources: [{ $ref: 'toString' }] } }, modifiers: { m: { contexts: { light: [] } } }, resolutionOrder: [{ $ref: '#/sets/s' }, { $ref: '#/modifiers/m' }] };
    expect(() => resolveModes(doc, {})).toThrow(/no file "toString"/);
    const noDefault = { modifiers: { m: { contexts: { light: [] } }, x: { contexts: {}, default: 'constructor' } }, resolutionOrder: [{ $ref: '#/modifiers/m' }, { $ref: '#/modifiers/x' }] };
    expect(() => resolveModes(noDefault)).toThrow(/modifier "x" has no default context/);
  });

  it('mapping keys and stylesheet selectors', () => {
    const mapped = importDtcg({ light: { a: { $value: '#000000' } } }, parse('{"constructor": "a", "__proto__": "a"}') as never);
    expect(mapped.modes.light).toEqual({});
    expect(reasons(mapped)).toContain('mapping targets an unknown canonical token');
    const css = importShadcnCss('constructor { --primary: red; } toString { --primary: red; }');
    expect(css.modes).toEqual({});
    expect(css.warnings.filter((w) => w.reason.startsWith('rule ignored'))).toHaveLength(2);
  });
});

describe('number spellings and surrogates', () => {
  it.each([
    ['dimension', '1.px'],
    ['dimension', '1e3px'],
    ['dimension', '1e400px'],
    ['number', '1e999'],
    ['number', 1e21],
    ['fontWeight', '4e2'],
    ['color', 'rgb(1e2 0 0)'],
    ['shadow', '0 0 1e1px #000'],
  ] as const)('%s %j is rejected', (type, raw) => {
    const result = sanitizeValue(type, raw);
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/numbers must be finite plain decimals/) });
  });

  it('lone surrogates are rejected; paired ones are fine', () => {
    expect(sanitizeValue('fontFamily', "'Inter\uD800'")).toMatchObject({ ok: false, reason: 'lone surrogate characters are not allowed' });
    expect(sanitizeValue('fontFamily', "'Noto 𝒜'")).toEqual({ ok: true, value: "'Noto 𝒜'" });
  });

  it('shadcn rem radius: plain decimals are converted and rounded; anything else reaches the sanitizer', async () => {
    const plain = importShadcnCss(':root { --radius: 0.3rem; }');
    expect(plain.modes.light!['radius.medium'].value).toBe('5px');
    const { report } = await compileDesignSystem(
      { id: 'r', label: 'R', version: '1.0.0', extends: 'default', source: { format: 'shadcn-css', css: ':root { --radius: 1e1rem; }' } },
      { presets },
    );
    expect(report.errors).toContainEqual(expect.objectContaining({ token: 'radius.medium', reason: expect.stringMatching(/numbers must be finite plain decimals/) }));
  });
});
