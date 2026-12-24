/**
 * The dashboard's route handlers and request-scoped server modules on the app's real
 * module graph (storage.ts, design-systems.ts, the embed auth API), over temp stores:
 * the /ds CDN, public and Studio font routes, the embed build route (canonical paths,
 * panel CSP), the Studio proxy gate, robots.txt, and the Host/cookie request helpers.
 * Only Next's request APIs are mocked.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tenant } from '../src/tenants';
import { embedDistRoot } from '../src/server/built-in-root';
import { templateInput } from '../src/server/studio/inputs';
import { initech, woff2Bytes } from './helpers';

const request = vi.hoisted(() => ({ host: 'initech.localhost:3000', cookies: new Map<string, string>() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: request.host }),
  cookies: async () => ({
    get: (name: string) => {
      const value = request.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
  }),
}));

const dir = mkdtempSync(join(tmpdir(), 'ds-routes-'));
const storeRoot = join(dir, 'ds');
vi.stubEnv('DS_STORE_ROOT', storeRoot);
vi.stubEnv('STUDIO_DATA_ROOT', join(dir, 'studio'));
vi.stubEnv('DS_EMBED_DIST_ROOT', embedDistRoot());
vi.stubEnv('STUDIO_ENABLED', '1');
vi.stubEnv('DS_CATALOG_TOKEN', '');
vi.stubEnv('PLATFORM_ORIGIN', undefined);
vi.stubEnv('EMBED_SIGNING_JWK', undefined);
vi.stubEnv('TRUSTED_PROXY_HOPS', undefined);

const storage = await import('../src/server/storage');
const ds = await import('../src/server/design-systems');
const { publishedFontFaces } = await import('../src/server/published-font');
const req = await import('../src/server/request');
const { embedApi } = await import('../src/server/embed/platform');
const cdn = await import('../src/app/ds/[...path]/route');
const publicFonts = await import('../src/app/fonts/[tenant]/[file]/route');
const studioFonts = await import('../src/app/tenant-ds/fonts/[file]/route');
const embedRoute = await import('../src/app/embed/v1/[...path]/route');
const { proxy, config: proxyConfig } = await import('../src/proxy');
const { default: robots } = await import('../src/app/robots');

const routeContext = <T>(params: T) => ({ params: Promise.resolve(params) });
const get = (url: string) => new Request(url);
const cdnGet = (...path: string[]) => cdn.GET(get(`http://localhost:3000/ds/${path.join('/')}`), routeContext({ path }));
const fontGet = (tenant: string, file: string) => publicFonts.GET(get(`http://localhost:3000/fonts/${tenant}/${file}`), routeContext({ tenant, file }));
const studioFontGet = (file: string, query = '') => studioFonts.GET(get(`http://initech.localhost:3000/tenant-ds/fonts/${file}${query}`), routeContext({ file }));
const embedGet = (path: string) => embedRoute.GET(get(`http://localhost:3000${path}`));

const expectNotFound = async (response: Response) => {
  expect(response.status).toBe(404);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
};

let tenant: Tenant;
/** The font of initech's published 1.0.0 (public), and the draft-only font of its variant (private). */
let publishedSha: string;
let variantSha: string;
const publishedBytes = woff2Bytes(64, 1);
const variantBytes = woff2Bytes(64, 2);

beforeAll(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const created = await ds.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
  await ds.studio.startDraft(created, created.id, templateInput('default'));
  await ds.studio.setFont(created, created.id, { name: 'Brand Sans', fallback: 'system', bytes: publishedBytes });
  expect(await ds.studio.publish(created, created.id, 'minor')).toBe('1.0.0');
  tenant = await storage.tenantRegistry.forHost(initech.host);
  publishedSha = (await storage.repository.getDraft(tenant.id))?.font?.sha256 ?? '';
  const variant = await ds.studio.createSystem(tenant, 'night', 'Night');
  await ds.studio.setFont(tenant, variant, { name: 'Night Sans', fallback: 'system', bytes: variantBytes });
  variantSha = (await storage.repository.getDraft(variant))?.font?.sha256 ?? '';
  await ds.embedSettings.addOrigin(tenant, 'https://shop.example');
});

beforeEach(() => {
  vi.stubEnv('STUDIO_ENABLED', '1');
  request.host = 'initech.localhost:3000';
  request.cookies.clear();
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('fixture', () => {
  it('published initech with its own system, a public font and a draft variant', () => {
    expect(tenant).toMatchObject({ id: 'initech', systemId: 'initech', systems: ['initech'] });
    expect(publishedSha).toMatch(/^[0-9a-f]{64}$/);
    expect(variantSha).toMatch(/^[0-9a-f]{64}$/);
    expect(variantSha).not.toBe(publishedSha);
  });
});

describe('GET /ds/[...path] (design-system CDN)', () => {
  it('answers 503, never cached, and logs it when the store (the database) cannot be read', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fail = vi.spyOn(storage.store, 'getCurrent').mockRejectedValue(new Error('MongoServerSelectionError: timed out'));
    const response = await cdnGet('initech', 'current.json');
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(JSON.parse(String(log.mock.calls[0]![0]))).toMatchObject({ level: 'error', event: 'design_store_unavailable', path: '/ds/initech/current.json' });
    fail.mockRestore();
    const versionFail = vi.spyOn(storage.store, 'getVersion').mockRejectedValue(new Error('down'));
    expect((await cdnGet('initech', '1.0.0', 'tokens.css')).status).toBe(503);
    versionFail.mockRestore();
    log.mockRestore();
    expect((await cdnGet('initech', 'current.json')).status).toBe(200);
  });

  it('serves current.json as a short-TTL, CORS-open pointer', async () => {
    const response = await cdnGet('initech', 'current.json');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"version":"1.0.0"}\n');
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe(`public, max-age=${storage.CURRENT_TTL_SECONDS}, stale-while-revalidate=600`);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('serves each artifact of a version, immutable, with its content type', async () => {
    const artifacts = await storage.store.getVersion('initech', '1.0.0');
    expect(artifacts).toBeDefined();
    const types = { 'tokens.css': 'text/css; charset=utf-8', 'tokens.json': 'application/json; charset=utf-8', 'manifest.json': 'application/json; charset=utf-8' } as const;
    for (const [name, type] of Object.entries(types) as [keyof typeof types, string][]) {
      const response = await cdnGet('initech', '1.0.0', name);
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe(type);
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(await response.text()).toBe(artifacts?.[name]);
    }
    expect(await (await cdnGet('initech', '1.0.0', 'tokens.css')).text()).toContain('--ds-');
  });

  it('is a 404 for a system without a pointer, an unknown version or an unknown artifact', async () => {
    await expectNotFound(await cdnGet('nobody', 'current.json'));
    await expectNotFound(await cdnGet('initech', '9.9.9', 'tokens.css'));
    await expectNotFound(await cdnGet('nobody', '1.0.0', 'tokens.css'));
    await expectNotFound(await cdnGet('initech', '1.0.0', 'secrets.json'));
  });

  it('refuses traversal and malformed segments before touching the store', async () => {
    const getVersion = vi.spyOn(storage.store, 'getVersion');
    const getCurrent = vi.spyOn(storage.store, 'getCurrent');
    try {
      await expectNotFound(await cdnGet('..', 'current.json'));
      await expectNotFound(await cdnGet('..', '..', 'tokens.css'));
      await expectNotFound(await cdnGet('Initech', 'current.json'));
      await expectNotFound(await cdnGet('initech', '..', 'tokens.css'));
      await expectNotFound(await cdnGet('initech', '1.0', 'tokens.css'));
      await expectNotFound(await cdnGet('initech', '1.0.0', '../current.json'));
      expect(getVersion).not.toHaveBeenCalled();
      expect(getCurrent).not.toHaveBeenCalled();
    } finally {
      getVersion.mockRestore();
      getCurrent.mockRestore();
    }
  });

  it('is a 404 for any other shape of path', async () => {
    await expectNotFound(await cdnGet());
    await expectNotFound(await cdnGet('initech'));
    await expectNotFound(await cdnGet('initech', 'current.json', 'extra'));
    await expectNotFound(await cdnGet('initech', '1.0.0'));
    await expectNotFound(await cdnGet('initech', '1.0.0', 'tokens.css', 'extra'));
  });
});

describe('GET /fonts/[tenant]/[file] (published fonts)', () => {
  it('serves a published font: woff2, immutable, CORS-open', async () => {
    const response = await fontGet('initech', `${publishedSha}.woff2`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('font/woff2');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(publishedBytes);
  });

  it('never serves a draft font, another tenant’s font or an unknown hash', async () => {
    await expectNotFound(await fontGet('initech', `${variantSha}.woff2`));
    await expectNotFound(await fontGet('initech--night', `${variantSha}.woff2`));
    await expectNotFound(await fontGet('acme', `${publishedSha}.woff2`));
    await expectNotFound(await fontGet('initech', `${'0'.repeat(64)}.woff2`));
  });

  it('refuses an invalid tenant id or a file that is not <sha256>.woff2', async () => {
    const get = vi.spyOn(storage.fonts, 'get');
    try {
      await expectNotFound(await fontGet('..', `${publishedSha}.woff2`));
      await expectNotFound(await fontGet('Initech', `${publishedSha}.woff2`));
      await expectNotFound(await fontGet('initech', `${publishedSha.toUpperCase()}.woff2`));
      await expectNotFound(await fontGet('initech', `${publishedSha}.ttf`));
      await expectNotFound(await fontGet('initech', `${publishedSha.slice(1)}.woff2`));
      await expectNotFound(await fontGet('initech', `../${publishedSha}.woff2`));
      expect(get).not.toHaveBeenCalled();
    } finally {
      get.mockRestore();
    }
  });
});

describe('GET /tenant-ds/fonts/[file] (Studio draft fonts)', () => {
  it('serves the host tenant’s draft font privately', async () => {
    const response = await studioFontGet(`${publishedSha}.woff2`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('font/woff2');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(publishedBytes);
  });

  it('serves a variant’s draft font with ?system=<tenant>--<variant>, and only there', async () => {
    const response = await studioFontGet(`${variantSha}.woff2`, '?system=initech--night');
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(variantBytes);
    await expectNotFound(await studioFontGet(`${variantSha}.woff2`));
  });

  it('never resolves another tenant’s system or an undrafted variant', async () => {
    await expectNotFound(await studioFontGet(`${publishedSha}.woff2`, '?system=acme'));
    await expectNotFound(await studioFontGet(`${publishedSha}.woff2`, '?system=acme--night'));
    await expectNotFound(await studioFontGet(`${publishedSha}.woff2`, '?system=default'));
    await expectNotFound(await studioFontGet(`${publishedSha}.woff2`, '?system=initech--day'));
  });

  it('is a 404 when the Studio is off, on an unregistered host, or for a malformed or unknown file', async () => {
    vi.stubEnv('STUDIO_ENABLED', '');
    await expectNotFound(await studioFontGet(`${publishedSha}.woff2`));
    vi.stubEnv('STUDIO_ENABLED', '1');
    request.host = 'evil.localhost:3000';
    await expectNotFound(await studioFontGet(`${publishedSha}.woff2`));
    request.host = '127.0.0.1:3000';
    await expectNotFound(await studioFontGet(`${publishedSha}.woff2`));
    request.host = 'initech.localhost:3000';
    await expectNotFound(await studioFontGet(`${publishedSha}.ttf`));
    await expectNotFound(await studioFontGet(`${'f'.repeat(64)}.woff2`));
  });
});

describe('GET /embed/v1/[...path] (embed build)', () => {
  it('serves the loader with a short TTL and the right content type', async () => {
    const response = await embedGet('/embed/v1/loader.js');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toMatch(/javascript/);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Security-Policy')).toBeNull();
    expect(await response.text()).toBe(readFileSync(join(embedDistRoot(), 'v1', 'loader.js'), 'utf8'));
  });

  it('serves content-hashed assets as immutable', async () => {
    const asset = readdirSync(join(embedDistRoot(), 'v1', 'assets')).find((name) => name.endsWith('.js'));
    expect(asset).toBeDefined();
    const response = await embedGet(`/embed/v1/assets/${asset}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });

  it('serves the panel privately with the system tenant’s frame-ancestors', async () => {
    const response = await embedGet('/embed/v1/panel.html?system=initech');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toMatch(/^text\/html/);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const csp = response.headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain('frame-ancestors https://shop.example');
  });

  it('frames the panel nowhere for an unknown, invalid or missing system', async () => {
    for (const query of ['?system=nobody', '?system=..', '?system=default', '']) {
      const response = await embedGet(`/embed/v1/panel.html${query}`);
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    }
  });

  it('only resolves canonical paths that exist, spelled exactly', async () => {
    for (const path of [
      '/embed/v1/missing.js',
      '/embed/v1/Loader.js',
      '/embed/v1/loader.js/',
      '/embed/v1//loader.js',
      '/embed/v1/%6coader.js',
      '/embed/v1/assets/',
      '/embed/v1',
      '/embed/v1/.hidden',
    ]) {
      const response = await embedGet(path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    }
  });

  it('shares one embed auth API per process', async () => {
    const [a, b] = await Promise.all([embedApi(), embedApi()]);
    expect(a).toBe(b);
    const jwks = await a.jwks(get('http://localhost:3000/.well-known/embed-jwks.json'));
    expect(jwks.status).toBe(200);
    const body = (await jwks.json()) as { keys: { kid?: string; d?: unknown }[] };
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0]?.kid).toMatch(/^ephemeral-/);
    expect(body.keys[0]?.d).toBeUndefined();
  });
});

describe('proxy (Studio gate)', () => {
  const proxied = (host: string, path = '/tenant-ds') => proxy(new NextRequest(`http://${host}${path}`, { headers: { host } }));

  it('lets Studio requests through on a registered tenant host', async () => {
    const response = await proxied('initech.localhost:3000');
    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('is a 404 on an unknown host or with the Studio off', async () => {
    for (const response of [await proxied('evil.localhost:3000'), await proxied('127.0.0.1:3000', '/tenant-ds/themes')]) {
      expect(response.status).toBe(404);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    }
    vi.stubEnv('STUDIO_ENABLED', '');
    expect((await proxied('initech.localhost:3000')).status).toBe(404);
  });

  it('matches the Studio and every Server Action POST', () => {
    expect(proxyConfig.matcher).toEqual(['/tenant-ds', '/tenant-ds/:path*', '/chat-widget-customisation', '/chat-widget-customisation/:path*', { source: '/:path*', has: [{ type: 'header', key: 'next-action' }] }]);
  });
});

describe('robots.txt', () => {
  it('allows the app and disallows the Studio, APIs, embed runtime, CDN and fonts', () => {
    expect(robots()).toEqual({ rules: { userAgent: '*', allow: '/', disallow: ['/tenant-ds', '/chat-widget-customisation', '/api/', '/embed/', '/ds/', '/fonts/'] } });
  });
});

describe('request helpers (request.ts)', () => {
  it('picks the tenant from Host only, falling back to Platform', async () => {
    expect((await req.requestTenant()).id).toBe('initech');
    request.host = 'INITECH.localhost:3000';
    expect((await req.requestTenant()).id).toBe('initech');
    request.host = 'unknown.example';
    expect((await req.requestTenant()).id).toBe('platform');
  });

  it('reads the colour-mode cookie, defaulting to system', async () => {
    expect(await req.requestModePreference()).toBe('system');
    request.cookies.set('ds-mode', 'dark');
    expect(await req.requestModePreference()).toBe('dark');
    request.cookies.set('ds-mode', 'sepia');
    expect(await req.requestModePreference()).toBe('system');
  });

  it('lets the ds-system cookie pick only among the tenant’s own systems', async () => {
    const withVariant: Tenant = { ...tenant, systems: ['initech', 'initech--night'] };
    expect(await req.requestSystemId(withVariant)).toBe('initech');
    request.cookies.set('ds-system', 'initech--night');
    expect(await req.requestSystemId(withVariant)).toBe('initech--night');
    request.cookies.set('ds-system', 'acme');
    expect(await req.requestSystemId(withVariant)).toBe('initech');
    request.cookies.set('ds-system', 'default');
    expect(await req.requestSystemId(withVariant)).toBe('initech');
  });
});

describe('published fonts (published-font.ts)', () => {
  it('builds the @font-face rule of a published version from its manifest', async () => {
    const css = await publishedFontFaces({ systemId: 'initech', version: '1.0.0' });
    expect(css).toMatch(/^@font-face\{/);
    expect(css).toContain(`/fonts/initech/${publishedSha}.woff2`);
    expect(css).toContain('format("woff2")');
    expect(await publishedFontFaces({ systemId: 'initech', version: '1.0.0' })).toBe(css);
  });

  it('is empty for an unknown version, and for a version without fonts', async () => {
    expect(await publishedFontFaces({ systemId: 'initech', version: '9.9.9' })).toBe('');
    expect(await publishedFontFaces({ systemId: 'nobody', version: '1.0.0' })).toBe('');
  });

  it('logs and returns empty for unreadable artifacts, without caching the failure', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = join(storeRoot, 'broken', '1.0.0');
    mkdirSync(broken, { recursive: true });
    for (const name of ['tokens.css', 'tokens.json', 'manifest.json']) writeFileSync(join(broken, name), 'not json');
    try {
      expect(await publishedFontFaces({ systemId: 'broken', version: '1.0.0' })).toBe('');
      expect(await publishedFontFaces({ systemId: 'broken', version: '1.0.0' })).toBe('');
      expect(error).toHaveBeenCalledTimes(2);
      expect(String(error.mock.calls[0]?.[0])).toContain('broken@1.0.0');
    } finally {
      error.mockRestore();
    }
  });
});

describe('app wiring (storage.ts, design-systems.ts)', () => {
  it('fingerprints a system’s current.json, and validates the id', async () => {
    expect(await storage.pointerStamp('initech')).toEqual(expect.any(String));
    expect(await storage.pointerStamp('nobody')).toBeUndefined();
    expect(() => storage.pointerStamp('../escape')).toThrow();
  });

  it('serves the Studio’s tenant records through the registry, beside the Platform seed', async () => {
    expect(await storage.tenantRegistry.find('initech.localhost:3000')).toMatchObject({ id: 'initech' });
    expect(await storage.tenantRegistry.find('nobody.localhost')).toBeUndefined();
    expect((await storage.tenantRegistry.forHost('nobody.localhost')).id).toBe('platform');
  });

  it('exposes the embed registry only for a tenant on its own system', async () => {
    expect(await ds.embedRegistry.bySystem('initech')).toMatchObject({ tenantId: 'initech', allowedOrigins: ['https://shop.example'] });
    expect(await ds.embedRegistry.bySystem('default')).toBeUndefined();
  });

  it('resolves the published version and sees this process’s next publish at once', async () => {
    expect(await ds.resolvePublished('initech')).toEqual({ systemId: 'initech', version: '1.0.0' });
    const current = await storage.tenantRegistry.forHost(initech.host);
    expect(await ds.studio.publish(current, current.id, 'minor')).toBe('1.1.0');
    expect(await ds.resolvePublished('initech')).toEqual({ systemId: 'initech', version: '1.1.0' });
    const pointer = await cdnGet('initech', 'current.json');
    expect(await pointer.text()).toBe('{"version":"1.1.0"}\n');
  });

  it('keeps the catalogue off without DS_CATALOG_TOKEN, and on with it outside production', async () => {
    const list = (token?: string) =>
      ds.catalogApi(new Request('http://localhost:3000/api/design-systems', token ? { headers: { authorization: `Bearer ${token}` } } : {}));
    expect((await list()).status).toBe(404);
    const token = 'x'.repeat(40);
    vi.stubEnv('DS_CATALOG_TOKEN', token);
    try {
      expect((await list()).status).toBe(401);
      expect((await list('y'.repeat(40))).status).toBe(401);
      const response = await list(token);
      expect(response.status).toBe(200);
      expect(JSON.stringify(await response.json())).toContain('"initech"');
    } finally {
      vi.stubEnv('DS_CATALOG_TOKEN', '');
    }
  });
});

afterEach(() => {
  vi.stubEnv('STUDIO_ENABLED', '1');
});
