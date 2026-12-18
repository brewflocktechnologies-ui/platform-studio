import { describe, expect, it } from 'vitest';
import { builtInSystems } from '@ds/tokens/catalog';
import { canonicalTokens, colorModes } from '@ds/tokens';
import { parseColorValue, sanitizeValue, valueTypes, type ValueType } from '../src';
import { tokenize } from '../src/css/tokenizer';
import { prng } from './fixtures';

const accept = (type: ValueType, raw: unknown) => {
  const result = sanitizeValue(type, raw);
  if (!result.ok) throw new Error(`${type} "${String(raw)}" rejected: ${result.reason}`);
  return result.value;
};
const reason = (type: ValueType, raw: unknown) => {
  const result = sanitizeValue(type, raw);
  if (result.ok) throw new Error(`${type} "${String(raw)}" accepted as "${result.value}"`);
  return result.reason;
};

describe('allowed values are parsed and normalised', () => {
  it.each([
    ['#fff', '#FFFFFF'],
    ['#0f6cbd', '#0F6CBD'],
    ['#0F6CBDFF', '#0F6CBD'],
    ['rebeccapurple', '#663399'],
    ['RED', '#FF0000'],
    ['rgb(15, 23, 42)', '#0F172A'],
    ['rgb(15 23 42 / 100%)', '#0F172A'],
    ['rgba(15, 23, 42, 1)', '#0F172A'],
    ['hsl(222.2 47.4% 11.2%)', '#0F172A'],
    ['hsla(0, 100%, 50%, 1)', '#FF0000'],
    ['oklch(0.205 0 0)', '#171717'],
    ['oklch(0.577 0.245 27.325)', '#E7000B'],
    ['oklch(0.7 0.4 140deg)', expect.stringMatching(/^#[0-9A-F]{6}$/)],
    ['oklab(0.5 0.1 -0.1)', '#81459A'],
    ['  #abc  ', '#AABBCC'],
  ])('color %s → %s', (raw, expected) => {
    expect(accept('color', raw)).toEqual(expected);
  });

  it('dimensions, numbers, weights, durations and easing keep their spelling', () => {
    expect(accept('dimension', '16px')).toBe('16px');
    expect(accept('dimension', '0.5PX')).toBe('0.5px');
    expect(accept('dimension', '0')).toBe('0');
    expect(accept('number', 1.5)).toBe('1.5');
    expect(accept('fontWeight', 600)).toBe('600');
    expect(accept('duration', '150ms')).toBe('150ms');
    expect(accept('duration', '0.2S')).toBe('0.2s');
    expect(accept('cubicBezier', 'cubic-bezier(0.33,0,0.67,1)')).toBe('cubic-bezier(0.33, 0, 0.67, 1)');
  });

  it('font families: safe quoted names and plain identifiers', () => {
    expect(accept('fontFamily', `"Segoe UI Web (West European)", -apple-system, Helvetica Neue, sans-serif`)).toBe(
      `'Segoe UI Web (West European)', -apple-system, Helvetica Neue, sans-serif`,
    );
    expect(accept('fontFamily', `'Noto Sans JP', 'Söhne', system-ui`)).toBe(`'Noto Sans JP', 'Söhne', system-ui`);
  });

  it('shadows: px lengths and colours, translucent colours as rgba()', () => {
    expect(accept('shadow', '0 1px 2px rgba(15, 23, 42, 0.06)')).toBe('0 1px 2px rgba(15, 23, 42, 0.06)');
    expect(accept('shadow', 'inset 0px -1px 0 0 #000')).toBe('inset 0px -1px 0 0 #000000');
    expect(accept('shadow', 'oklch(0 0 0 / 50%) 0 4px 8px, 0 0 2px rgb(0 0 0 / 0.12)')).toBe('0 4px 8px rgba(0, 0, 0, 0.5), 0 0 2px rgba(0, 0, 0, 0.12)');
  });

  it('every built-in value is already in normal form (sanitizing is idempotent on the presets)', () => {
    const types = new Map(canonicalTokens.map((d) => [d.name, d.type]));
    for (const system of builtInSystems) {
      for (const mode of colorModes) {
        for (const [name, value] of Object.entries(system.tokens[mode])) expect(accept(types.get(name)!, value), `${system.manifest.id} ${name}`).toBe(value);
      }
    }
  });

  it('parseColorValue keeps alpha for importers that composite', () => {
    expect(parseColorValue('oklch(1 0 0 / 10%)')).toEqual({ ok: true, rgba: { r: 255, g: 255, b: 255, alpha: 0.1 } });
    expect(parseColorValue('url(x)')).toMatchObject({ ok: false, reason: 'url() is not allowed' });
  });
});

describe('malicious and disallowed values are rejected with a specific reason', () => {
  it.each<[ValueType, string, RegExp]>([
    ['color', 'url(https://evil.example/a.png)', /url\(\) is not allowed/],
    ['color', 'URL (javascript:alert(1))', /url\(\) is not allowed/],
    ['fontFamily', 'x; } body { background: url(//evil) }', /url\(\) is not allowed/],
    ['fontFamily', '@import "https://evil.example/x.css"', /@import is not allowed/],
    ['color', '@media screen', /@-rules are not allowed/],
    ['color', 'expression(alert(1))', /expression\(\) is not allowed/],
    ['color', 'var(--evil)', /var\(\) is not allowed/],
    ['dimension', 'calc(var(--x) * 2)', /var\(\) is not allowed/],
    ['color', 'red\\3b', /escapes/],
    ['fontFamily', "'Inter\\27 ; color: red'", /escapes/],
    ['color', '#fff /* sneaky */', /comments are not allowed/],
    ['color', 'red;', /the character ";" is not allowed/],
    ['color', 'red}', /the character "}" is not allowed/],
    ['fontFamily', '</style><script>alert(1)</script>', /the character "<" is not allowed/],
    ['color', 'red\n', /control characters/],
    ['color', 'red !important', /unexpected "!important" after the colour|unexpected/],
    ['dimension', '1rem', /only px lengths are allowed: rem resolves against the host page/],
    ['dimension', '2em', /only px lengths are allowed: em/],
    ['dimension', '50%', /only px lengths are allowed: %/],
    ['dimension', '10vw', /unsupported unit "vw"/],
    ['dimension', '12', /needs a px unit/],
    ['dimension', '-4px', /must not be negative/],
    ['dimension', '4px 8px', /expected a single value/],
    ['color', 'transparent', /colour tokens must be opaque/],
    ['color', 'rgba(0, 0, 0, 0.5)', /colour tokens must be opaque \(alpha 0\.5\)/],
    ['color', 'currentColor', /not a colour name/],
    ['color', 'color(display-p3 1 0 0)', /color\(\) is not an allowed colour function/],
    ['color', 'rgb(calc(1) 0 0)', /unexpected "calc\("/],
    ['color', '#ggg', /not a hex colour/],
    ['color', '#12345', /not a hex colour/],
    ['fontWeight', '1200', /1 to 1000/],
    ['fontWeight', 'bold', /1 to 1000/],
    ['fontFamily', `'Inter"`, /unexpected "'Inter""/],
    ['fontFamily', "'a{b'", /the character "\{" is not allowed/],
    ['fontFamily', "'Comic Sans' 12px", /unexpected "'Comic Sans'" in a font family/],
    ['fontFamily', 'Inter‮', /invisible formatting characters/],
    ['fontFamily', '﻿Inter', /invisible formatting characters/],
    ['fontFamily', 'inherit', /CSS-wide keyword/],
    ['fontFamily', 'Inter, , serif', /empty font family/],
    ['shadow', '0 1px 2px', /needs an explicit colour/],
    ['shadow', '0 1px -2px #000', /shadow blur must not be negative/],
    ['shadow', '0 0 1rem #000', /only px lengths are allowed: rem/],
    ['shadow', '1px #000', /needs 2 to 4 lengths, got 1/],
    ['shadow', '0 0 2px red blue', /more than one colour/],
    ['duration', '200', /ms or s/],
    ['cubicBezier', 'cubic-bezier(2, 0, 0.5, 1)', /x values must be between 0 and 1/],
    ['cubicBezier', 'steps(4)', /expected cubic-bezier/],
    ['color', '', /value is empty/],
  ])('%s %j', (type, raw, expected) => {
    expect(reason(type, raw)).toMatch(expected);
  });

  it('non-string input and oversized input', () => {
    expect(reason('color', null)).toMatch(/expected a string or number, got null/);
    expect(reason('color', { toString: () => 'red' })).toMatch(/got object/);
    expect(reason('number', Number.NaN)).toMatch(/not finite/);
    expect(reason('fontFamily', `'${'a'.repeat(600)}'`)).toMatch(/longer than 512/);
  });
});

describe('fuzz: no accepted value ever carries a dangerous construct', () => {
  const dangerous = /url\(|@|expression\(|var\(|\\|\/\*|[;{}<>"]|[\u0000-\u001F]/i;
  const shapes: Record<ValueType, RegExp> = {
    color: /^#[0-9A-F]{6}$/,
    dimension: /^(?:0|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?px)$/i,
    number: /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i,
    fontWeight: /^[+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i,
    fontFamily: /^(?:'[\p{L}\p{N} _.\-()&+]+'|[\p{L}\p{N}_ -]+)(?:, (?:'[\p{L}\p{N} _.\-()&+]+'|[\p{L}\p{N}_ -]+))*$/u,
    shadow: /^[a-z0-9 .,#()+-]+$/i,
    duration: /^[+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?m?s$/i,
    cubicBezier: /^cubic-bezier\([0-9eE., +-]+\)$/,
  };
  const fragments = [
    'url(', 'URL(', 'u\\rl(', '@import ', '@', 'expression(', 'var(--x)', '\\', '/*', '*/', ';', '{', '}', '<', '>', '"', "'",
    '\n', '\u0000', 'javascript:', 'data:', ')', '(', ',', '/', '!important', ' ', '#', 'rgb(', 'oklch(', '0.5', '12px', '1rem',
    'red', 'inset', 'Inter', '%', '-', 'calc(', 'attr(', 'image(', 'image-set(', 'src(', 'env(', '‮', 'ﬀ', '﻿',
  ];

  it('3000 random payloads per type are rejected or emitted in the allowed shape', () => {
    const random = prng(20261120);
    for (const type of valueTypes) {
      for (let i = 0; i < 3000; i++) {
        const raw = Array.from({ length: 1 + random.int(6) }, () => random.pick(fragments)).join('');
        const result = sanitizeValue(type, raw);
        if (!result.ok) {
          expect(result.reason.length).toBeGreaterThan(0);
          continue;
        }
        expect(result.value, `${type} ${JSON.stringify(raw)}`).not.toMatch(dangerous);
        expect(result.value, `${type} ${JSON.stringify(raw)}`).toMatch(shapes[type]);
        // Re-sanitizing the output is a fixed point.
        expect(sanitizeValue(type, result.value)).toEqual(result);
      }
    }
  });

  it('the tokenizer never decodes escapes and isolates url() and comments', () => {
    const escaped = tokenize('u\\72l(x)').map((t) => t.type);
    expect(escaped).toContain('escape');
    expect(escaped).not.toContain('url');
    expect(tokenize('url( evil )').map((t) => t.type)).toEqual(['url']);
    expect(tokenize('a/*x*/b').map((t) => t.type)).toEqual(['ident', 'comment', 'ident']);
    expect(tokenize("'unterminated").map((t) => t.type)).toEqual(['escape']);
  });
});
