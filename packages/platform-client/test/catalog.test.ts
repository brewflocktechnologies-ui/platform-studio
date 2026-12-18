import { describe, expect, it } from 'vitest';
import { type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { cssProblem, fetchCatalog } from '../src/catalog';
import { config, entry, platform, TOKEN, tenantFiles } from './helpers';

describe('fetchCatalog', () => {
  it('is off (disabled, not an error) without a token, and makes no request', async () => {
    const stub = platform({ systems: [] });
    const catalog = await fetchCatalog(config({ token: undefined }), { fetch: stub.fetch });
    expect(catalog).toMatchObject({ status: 'disabled', systems: [], css: '' });
    expect(catalog.error).toMatch(/DS_CATALOG_TOKEN is not set/);
    expect(stub.calls).toEqual([]);
  });

  it('loads the tenant systems, sorted, with their css, and sends the token only to the catalogue', async () => {
    const stub = platform(
      { systems: [entry('github'), entry('brewflock'), entry('default', { kind: 'preset', tenant: undefined }), entry('acme--fluent2', { kind: 'fixture' }), entry('orphan', { kind: 'other' })] },
      { github: tenantFiles('github'), brewflock: tenantFiles('brewflock') },
    );
    const catalog = await fetchCatalog(config(), { fetch: stub.fetch, now: () => new Date('2026-11-21T10:00:00Z') });
    expect(catalog.status).toBe('ok');
    expect(catalog.scope).toBe('all');
    expect(catalog.fetchedAt).toBe('2026-11-21T10:00:00.000Z');
    expect(catalog.systems.map((s) => s.id)).toEqual(['brewflock', 'github']);
    expect(catalog.systems[1]).toMatchObject({ label: 'GITHUB', version: '1.0.0', kind: 'tenant', tenant: { id: 'github', name: 'GITHUB', host: 'github.localhost' } });
    expect(catalog.systems[1].system.manifest).toMatchObject({ id: 'github', version: '1.0.0' });
    expect(Object.keys(catalog.systems[1].system.tokens.light)).toHaveLength(Object.keys((findSystem('default') as DesignSystem).tokens.light).length);
    expect(catalog.css).toContain('[data-ds-system="github"][data-ds-mode="dark"]');
    expect(catalog.css).toContain('[data-ds-system="brewflock"]');
    expect(catalog.defaultSystem).toBeUndefined();
    // Presets, fixtures and orphans are never fetched, and only the catalogue request carries the token.
    expect(stub.calls.every((c) => !/default|acme|orphan/.test(c.url))).toBe(true);
    for (const call of stub.calls) {
      if (call.url.endsWith('/api/design-systems')) expect(call).toMatchObject({ auth: `Bearer ${TOKEN}`, redirect: 'error' });
      else expect(call).toMatchObject({ auth: null, redirect: 'error' });
    }
  });

  it('builds artifact URLs itself and ignores the "assets" a hostile response lists', async () => {
    const stub = platform({ systems: [entry('github', { assets: { 'tokens.css': 'https://evil.example/steal.css', 'manifest.json': 'http://169.254.169.254/' } })] }, { github: tenantFiles('github') });
    await fetchCatalog(config(), { fetch: stub.fetch });
    const urls = stub.calls.map((c) => c.url).filter((u) => !u.endsWith('/api/design-systems'));
    expect(urls.sort()).toEqual(['manifest.json', 'tokens.css', 'tokens.json'].map((f) => `http://localhost:3000/ds/github/1.0.0/${f}`).sort());
  });

  it('scope tenant loads only that tenant and selects it by default; an unknown tenant is an error', async () => {
    const stub = platform({ systems: [entry('github'), entry('brewflock')] }, { github: tenantFiles('github'), brewflock: tenantFiles('brewflock') });
    const own = await fetchCatalog(config({ scope: 'tenant', tenant: 'github' }), { fetch: stub.fetch });
    expect(own).toMatchObject({ status: 'ok', scope: 'tenant', defaultSystem: 'github' });
    expect(own.systems.map((s) => s.id)).toEqual(['github']);
    expect(own.css).not.toContain('brewflock');
    expect(stub.calls.some((c) => c.url.includes('/ds/brewflock/'))).toBe(false);

    const missing = await fetchCatalog(config({ scope: 'tenant', tenant: 'nobody' }), { fetch: stub.fetch });
    expect(missing).toMatchObject({ status: 'error', systems: [] });
    expect(missing.error).toMatch(/tenant "nobody" has no published design system/);
  });

  it.each([
    ['the catalogue is off on the platform', { status: 404 }, /no catalogue \(is DS_CATALOG_TOKEN set on the dashboard too\?\)/],
    ['the token is wrong', { status: 401 }, /rejected DS_CATALOG_TOKEN/],
    ['the platform fails', { status: 503 }, /HTTP 503/],
  ])('degrades to an error catalogue when %s', async (_name, opts, message) => {
    const catalog = await fetchCatalog(config(), { fetch: platform({}, {}, opts).fetch });
    expect(catalog).toMatchObject({ status: 'error', systems: [], css: '' });
    expect(catalog.error).toMatch(message);
    expect(catalog.error).not.toContain(TOKEN);
  });

  it('degrades when the platform is unreachable or too slow, never throwing', async () => {
    const down = await fetchCatalog(config(), { fetch: (async () => Promise.reject(new TypeError('fetch failed'))) as typeof fetch });
    expect(down).toMatchObject({ status: 'error' });
    expect(down.error).toMatch(/could not connect \(fetch failed\)/);

    const slow = await fetchCatalog(config({ timeoutMs: 100 }), {
      fetch: ((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)))) as unknown as typeof fetch,
    });
    expect(slow.error).toBe('timed out after 100 ms');
  });

  it.each([
    ['not JSON', 'not json', /not valid JSON/],
    ['without a systems list', '{"x":1}', /no "systems" list/],
    ['too large', `{"systems":[],"pad":"${'x'.repeat(1024 * 1024)}"}`, /larger than/],
  ])('rejects a catalogue that is %s', async (_name, body, message) => {
    expect((await fetchCatalog(config(), { fetch: platform(body).fetch })).error).toMatch(message);
  });

  it('drops list entries with an invalid id, version or kind, and keeps the valid ones', async () => {
    const stub = platform(
      { systems: [entry('../etc'), entry('github', { version: '../1' }), entry('x', { kind: 'weird' }), entry('Bad_Id'), { nope: true }, 'str', entry('brewflock')] },
      { brewflock: tenantFiles('brewflock') },
    );
    const catalog = await fetchCatalog(config(), { fetch: stub.fetch });
    expect(catalog.systems.map((s) => s.id)).toEqual(['brewflock']);
    expect(stub.calls.some((c) => c.url.includes('..'))).toBe(false);
  });

  it('skips a system whose files fail validation, warns, and still serves the rest', async () => {
    const base = findSystem('default') as DesignSystem;
    const incomplete = { light: { 'color.brand.background': '#fff' }, dark: base.tokens.dark };
    const stub = platform(
      { systems: [entry('github'), entry('wrongid'), entry('missingtokens'), entry('badcss'), entry('scopedelsewhere'), entry('gone')] },
      {
        github: tenantFiles('github'),
        wrongid: tenantFiles('wrongid', '1.0.0', { manifest: { id: 'someoneelse' } }),
        missingtokens: tenantFiles('missingtokens', '1.0.0', { tokens: incomplete }),
        badcss: tenantFiles('badcss', '1.0.0', { css: '[data-ds-system="badcss"] { background: url(https://evil.example/x) }' }),
        scopedelsewhere: tenantFiles('scopedelsewhere', '1.0.0', { css: '[data-ds-system="github"] { --ds-x: 1 }' }),
      },
    );
    const catalog = await fetchCatalog(config(), { fetch: stub.fetch });
    expect(catalog.status).toBe('ok');
    expect(catalog.systems.map((s) => s.id)).toEqual(['github']);
    expect(catalog.warnings).toEqual([
      'badcss: tokens.css contains something other than custom-property blocks',
      'gone: HTTP 404',
      'missingtokens: tokens.json light is missing "color.brand.background-hover"',
      'scopedelsewhere: tokens.css selector "[data-ds-system="github"]" is not scoped to scopedelsewhere',
      'wrongid: manifest.json does not describe wrongid@1.0.0',
    ]);
  });

  it("keeps a tenant's web fonts in its manifest (the page builds the @font-face rules, see browser.ts), never in css", async () => {
    const sha = 'a'.repeat(64);
    const font = { family: 'ds-github-mona-sans', src: `/fonts/github/${sha}.woff2`, weight: '400', display: 'swap' };
    const stub = platform({ systems: [entry('github')] }, { github: tenantFiles('github', '1.0.0', { fonts: [font] }) });
    const catalog = await fetchCatalog(config(), { fetch: stub.fetch });
    expect(catalog.systems[0].system.manifest.fonts).toEqual([font]);
    expect(catalog.css).not.toContain('@font-face');
  });

  describe('token maps', () => {
    const base = findSystem('default') as DesignSystem;
    const names = Object.keys(base.tokens.light);
    const subset = (keep: (name: string) => boolean) => {
      const pick = (mode: 'light' | 'dark') => Object.fromEntries(Object.entries(base.tokens[mode]).filter(([name]) => keep(name)));
      const origins = (mode: 'light' | 'dark') => Object.fromEntries(Object.keys(pick(mode)).map((name) => [name, 'authored']));
      return { tokens: { light: pick('light'), dark: pick('dark') }, manifest: { origins: { light: origins('light'), dark: origins('dark') } } };
    };
    const load = async (over: ReturnType<typeof tenantFiles> | { tokens?: unknown; manifest?: Record<string, unknown> }) => {
      const stub = platform({ systems: [entry('github')] }, { github: 'manifest.json' in over ? over : tenantFiles('github', '1.0.0', over) });
      return fetchCatalog(config(), { fetch: stub.fetch });
    };

    it('accepts a system published before a newer canonical minor: it lists fewer tokens than this checkout knows, consistently', async () => {
      const older = subset((name) => name !== 'size.unit' && name !== 'status.success.border');
      expect(Object.keys(older.tokens.light).length).toBeLessThan(names.length);
      const catalog = await load(older);
      expect(catalog.warnings).toEqual([]);
      expect(catalog.systems.map((s) => s.id)).toEqual(['github']);
    });

    it.each([
      ['a token the manifest lists but tokens.json lacks', () => ({ ...subset(() => true), tokens: subset((n) => n !== 'size.unit').tokens }), /^github: tokens.json light is missing "size.unit"$/],
      ['a token tokens.json has but the manifest does not list', () => ({ ...subset(() => true), manifest: subset((n) => n !== 'size.unit').manifest }), /^github: tokens.json light has "size.unit", which the manifest does not list$/],
      ['no origins in the manifest', () => ({ ...subset(() => true), manifest: { origins: undefined } }), /^github: manifest.json lists no light tokens$/],
      ['an essential token missing from both', () => subset((n) => n !== 'color.surface.canvas'), /^github: tokens.json light has no "color.surface.canvas"$/],
      ['a value that is not a string', () => ({ ...subset(() => true), tokens: { ...subset(() => true).tokens, dark: { ...base.tokens.dark, 'size.unit': 4 } } }), /unusable value for "size.unit"/],
      ['an empty value', () => ({ ...subset(() => true), tokens: { ...subset(() => true).tokens, light: { ...base.tokens.light, 'size.unit': '' } } }), /unusable value for "size.unit"/],
      ['an enormous value', () => ({ ...subset(() => true), tokens: { ...subset(() => true).tokens, light: { ...base.tokens.light, 'size.unit': 'x'.repeat(513) } } }), /unusable value for "size.unit"/],
      ['no dark tokens at all', () => ({ ...subset(() => true), tokens: { light: base.tokens.light } }), /^github: tokens.json has no dark tokens$/],
      ['tokens that are not an object', () => ({ ...subset(() => true), tokens: [] }), /^github: tokens.json is not an object$/],
    ])('skips a system with %s', async (_name, build, message) => {
      const catalog = await load(build() as never);
      expect(catalog.systems).toEqual([]);
      expect(catalog.warnings).toHaveLength(1);
      expect(catalog.warnings[0]).toMatch(message);
    });
  });

  describe('response size', () => {
    const MAX = 1024 * 1024;
    /** A body of `chunks` chunks of `size` bytes, counting how many were actually pulled. */
    function stream(chunks: number, size: number) {
      const state = { pulled: 0, cancelled: false };
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (state.pulled >= chunks) return controller.close();
          state.pulled++;
          controller.enqueue(new Uint8Array(size).fill(120));
        },
        cancel() {
          state.cancelled = true;
        },
      });
      return { state, body };
    }

    it('refuses a declared length over the cap without reading the body', async () => {
      const { state, body } = stream(10, 1024);
      const send: typeof fetch = async () => new Response(body, { headers: { 'content-length': String(MAX + 1) } });
      const catalog = await fetchCatalog(config(), { fetch: send });
      expect(catalog.error).toMatch(/larger than 1048576 bytes/);
      expect(state.pulled).toBeLessThanOrEqual(1); // a stream pre-pulls one chunk when it is created; the client reads none
      expect(state.cancelled).toBe(true);
    });

    it('cuts a stream with no declared length off at the cap, and stops reading', async () => {
      const { state, body } = stream(1000, 64 * 1024); // 64 MB offered
      const send: typeof fetch = async () => new Response(body);
      const catalog = await fetchCatalog(config(), { fetch: send });
      expect(catalog.error).toMatch(/larger than 1048576 bytes/);
      expect(state.cancelled).toBe(true);
      expect(state.pulled).toBeLessThan(40); // a few chunks past the 16 that fill the cap, never the whole body
    });

    it('reads a multi-chunk body in full below the cap', async () => {
      const list = JSON.stringify({ systems: [] });
      const half = Math.floor(list.length / 2);
      const parts = [list.slice(0, half), list.slice(half)];
      const send: typeof fetch = async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
              controller.close();
            },
          }),
        );
      const catalog = await fetchCatalog(config(), { fetch: send });
      expect(catalog).toMatchObject({ status: 'ok', systems: [] });
    });
  });

  it('loads many systems in bounded batches', async () => {
    const ids = Array.from({ length: 15 }, (_, i) => `tenant${String(i).padStart(2, '0')}`);
    const files = Object.fromEntries(ids.map((id) => [id, tenantFiles(id)]));
    let inFlight = 0;
    let peak = 0;
    const stub = platform({ systems: ids.map((id) => entry(id)) }, files);
    const counting: typeof fetch = async (input, init) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      try {
        return await stub.fetch(input, init);
      } finally {
        inFlight--;
      }
    };
    const catalog = await fetchCatalog(config(), { fetch: counting });
    expect(catalog.systems).toHaveLength(15);
    expect(peak).toBeLessThanOrEqual(6 * 3); // six systems at a time, three files each
  });
});

describe('cssProblem', () => {
  const ok = '[data-ds-system="x"][data-ds-mode="light"], [data-ds-system="x"]:not([data-ds-mode]) {\n  --ds-a: #fff;\n}\n[data-ds-system="x"][data-ds-mode="dark"] {\n  --ds-a: #000;\n}\n';
  it('accepts plain scoped custom-property blocks', () => expect(cssProblem(ok, 'x')).toBeUndefined());
  it('accepts the OS-dark media query a published tokens.css wraps its no-mode block in (and only that)', () => {
    const published = `${ok}
@media (prefers-color-scheme: dark) {
[data-ds-system="x"]:not([data-ds-mode]) {
  --ds-a: #000;
}
}
`;
    expect(cssProblem(published, 'x')).toBeUndefined();
    expect(cssProblem(published.replace('(prefers-color-scheme: dark)', '(prefers-color-scheme:dark)'), 'x')).toBeUndefined();
  });
  it.each([
    ['an empty file', '  ', /empty/],
    ['an @-rule', '@import "x"; [data-ds-system="x"] { --a: 1 }', /other than custom-property blocks/],
    ['a different media query', '@media (min-width: 1px) { [data-ds-system="x"] { --a: 1 } }', /other than custom-property blocks/],
    ['a media query that hides an unscoped rule', '@media (prefers-color-scheme: dark) { body { --a: 1 } }', /not scoped to x/],
    ['a media query with a missing closing brace', '@media (prefers-color-scheme: dark) { [data-ds-system="x"] { --a: 1 }', /unbalanced/],
    ['a url()', '[data-ds-system="x"] { --a: url(x) }', /other than custom-property blocks/],
    ['an HTML tag', '[data-ds-system="x"] { --a: 1 } </style><script>', /other than custom-property blocks/],
    ['a CSS escape', '[data-ds-system="x"] { --a: \\41 }', /other than custom-property blocks/],
    ['unbalanced braces', '[data-ds-system="x"] { --a: 1', /unbalanced/],
    ['a selector for another system', '[data-ds-system="y"] { --a: 1 }', /not scoped to x/],
    ['an unscoped selector', 'body { --a: 1 }', /not scoped to x/],
    ['a second, unscoped selector in the group', '[data-ds-system="x"], body { --a: 1 }', /"body" is not scoped to x/],
  ])('rejects %s', (_name, css, message) => expect(cssProblem(css, 'x')).toMatch(message));
});
