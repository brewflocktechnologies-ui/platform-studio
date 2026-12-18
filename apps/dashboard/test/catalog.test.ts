/**
 * The all-tenants catalogue (`GET /api/design-systems`, server/catalog-api.ts): access control, what it lists,
 * that a newly published tenant appears on the next request, and the production refusal of its token.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateEmbedSigningKey } from '@ds/embed-auth';
import { canonicalVersion } from '@brewflocktechnologies-ui/design-tokens';
import { createCatalogApi, type CatalogResponse } from '../src/server/catalog-api';
import { builtInKinds } from '../src/server/catalog';
import { catalogToken, catalogTokenProblem } from '../src/server/config';
import { validateStartup } from '../src/server/startup';
import { seedInput } from '../src/server/studio/inputs';
import { tempStudio } from './helpers';

const TOKEN = 'a'.repeat(16) + 'B'.repeat(16) + '0123456789abcdef'; // 48 characters
const URL_ = 'http://localhost:3000/api/design-systems';
const request = (authorization?: string) => new Request(URL_, { headers: authorization === undefined ? {} : { authorization } });

let ctx: ReturnType<typeof tempStudio>;
afterEach(() => ctx?.cleanup());

/** Publishes a minimal system straight into the store (a stand-in for a built-in or an orphan). */
async function put(id: string, version: string, manifest: Record<string, unknown> = {}) {
  const full = { id, version, label: id, canonicalVersion: '1.1.0', ...manifest };
  await ctx.store.publishVersion(id, version, { 'tokens.css': ':root{}', 'tokens.json': '{}', 'manifest.json': JSON.stringify(full) });
  await ctx.store.setCurrent(id, version);
}

/** `token` null = the catalogue is off (an omitted argument would take the default). */
function setup(token: string | null = TOKEN, log: (m: string, e?: unknown) => void = () => undefined) {
  ctx = tempStudio();
  let current: string | undefined = token ?? undefined;
  const api = createCatalogApi({ store: ctx.store, tenants: ctx.tenants, token: () => current, builtIns: builtInKinds, log });
  return { ...ctx, api, setToken: (t: string | undefined) => (current = t) };
}

const catalog = async (response: Response) => (await response.json()) as CatalogResponse;

describe('access', () => {
  it('does not exist (404) when no token is configured, whatever the caller sends', async () => {
    const { api } = setup(null);
    for (const auth of [undefined, `Bearer ${TOKEN}`, 'Bearer ']) {
      const response = await api(request(auth));
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('answers 401 with a Bearer challenge to a missing, wrong, malformed or extended token', async () => {
    const { api } = setup();
    for (const auth of [undefined, '', 'Bearer', 'Bearer wrong', `Basic ${TOKEN}`, `bearer ${TOKEN}`, `Bearer ${TOKEN}x`, `Bearer ${TOKEN.slice(0, -1)}`, `Bearer ${TOKEN} extra`]) {
      const response = await api(request(auth));
      expect(response.status, String(auth)).toBe(401);
      expect(response.headers.get('www-authenticate')).toMatch(/^Bearer /);
      expect(await response.text()).toBe('Unauthorized'); // never reveals the catalogue or the token
    }
  });

  it('reads the token on every request, so turning it off or rotating it takes effect at once', async () => {
    const { api, setToken } = setup();
    expect((await api(request(`Bearer ${TOKEN}`))).status).toBe(200);
    setToken('z'.repeat(40));
    expect((await api(request(`Bearer ${TOKEN}`))).status).toBe(401);
    expect((await api(request(`Bearer ${'z'.repeat(40)}`))).status).toBe(200);
    setToken(undefined);
    expect((await api(request(`Bearer ${'z'.repeat(40)}`))).status).toBe(404);
  });

  it('sends no CORS headers (browsers on other origins cannot read it) and is never cached', async () => {
    const { api } = setup();
    for (const response of [await api(request(`Bearer ${TOKEN}`)), await api(request()), await api(request('Bearer nope'))]) {
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });
});

describe('contents', () => {
  it('lists published systems by kind (presets, tenants, other), sorted, at their current version', async () => {
    const { api, studio } = setup();
    await put('default', '1.0.0', { label: 'Default' });
    await put('orphan', '1.0.0', { label: 'Orphan' });
    const tenant = await studio.createTenant({ id: 'github', name: 'GitHub', host: 'github.localhost' });
    await studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1F883D', corner: 'rounded', density: 'compact' }));
    await studio.publish(tenant, tenant.id, 'minor');
    await studio.publish(tenant, tenant.id, 'minor'); // 1.1.0 is now current
    await studio.rollback(tenant, tenant.id, '1.0.0'); // and now 1.0.0 again

    const body = await catalog(await api(request(`Bearer ${TOKEN}`)));
    expect(body.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(body.systems.map((s) => `${s.kind}:${s.id}`)).toEqual(['preset:default', 'tenant:github', 'other:orphan']);

    const github = body.systems.find((s) => s.id === 'github')!;
    expect(github).toMatchObject({ label: 'GitHub', version: '1.0.0', extends: 'default', canonicalVersion, tenant: { id: 'github', name: 'GitHub', host: 'github.localhost' } });
    expect(github.assets).toEqual({
      'tokens.css': '/ds/github/1.0.0/tokens.css',
      'tokens.json': '/ds/github/1.0.0/tokens.json',
      'manifest.json': '/ds/github/1.0.0/manifest.json',
    });
    expect(body.systems.find((s) => s.id === 'orphan')!.tenant).toBeUndefined();
  });

  it('does not report the Default preset as the platform tenant\'s system, nor a tenant that has not published yet', async () => {
    const { api, studio } = setup();
    await put('default', '1.0.0');
    await studio.createTenant({ id: 'brewflock', name: 'Brewflock', host: 'brewflock.localhost' }); // renders `default` until it publishes
    const body = await catalog(await api(request(`Bearer ${TOKEN}`)));
    expect(body.systems).toHaveLength(1);
    expect(body.systems[0]).toMatchObject({ id: 'default', kind: 'preset' });
    expect(body.systems[0].tenant).toBeUndefined();
  });

  it('shows a newly published tenant on the very next request', async () => {
    const { api, studio } = setup();
    await put('default', '1.0.0');
    expect((await catalog(await api(request(`Bearer ${TOKEN}`)))).systems.map((s) => s.id)).toEqual(['default']);

    const tenant = await studio.createTenant({ id: 'newtenant', name: 'New Tenant', host: 'newtenant.localhost' });
    await studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    await studio.publish(tenant, tenant.id, 'minor');
    expect((await catalog(await api(request(`Bearer ${TOKEN}`)))).systems.map((s) => s.id)).toEqual(['default', 'newtenant']);
  });

  it('skips a system it cannot read, logs it, and still serves the rest', async () => {
    const logged: string[] = [];
    const { api } = setup(TOKEN, (message) => logged.push(message));
    await put('default', '1.0.0');
    await put('broken', '1.0.0');
    // The store refuses a bad manifest on publish, so damage the file afterwards, as a corrupted store would.
    writeFileSync(join(ctx.dir, 'ds', 'broken', '1.0.0', 'manifest.json'), '{not json');
    const body = await catalog(await api(request(`Bearer ${TOKEN}`)));
    expect(body.systems.map((s) => s.id)).toEqual(['default']);
    expect(logged).toEqual(['[catalog] skipping "broken": unreadable']);
  });
});

describe('configuration', () => {
  it('accepts only a token of at least 32 characters, and treats a weak one as off', () => {
    expect(catalogToken({})).toBeUndefined();
    expect(catalogToken({ DS_CATALOG_TOKEN: '  ' })).toBeUndefined();
    expect(catalogTokenProblem({ DS_CATALOG_TOKEN: 'short' })).toMatch(/at least 32 characters/);
    expect(catalogToken({ DS_CATALOG_TOKEN: 'short' })).toBeUndefined();
    expect(catalogTokenProblem({ DS_CATALOG_TOKEN: TOKEN })).toBeUndefined();
    expect(catalogToken({ DS_CATALOG_TOKEN: ` ${TOKEN} ` })).toBe(TOKEN);
  });

  it('is refused at start in production (like the Studio), allowed in development and the loopback e2e build, and never weak', async () => {
    const { privateJwk } = await generateEmbedSigningKey('prod-1');
    const real = { NODE_ENV: 'production', PLATFORM_ORIGIN: 'https://app.example.com', TRUSTED_PROXY_HOPS: '1', EMBED_SIGNING_JWK: JSON.stringify(privateJwk) };
    await expect(validateStartup(real)).resolves.toBeUndefined();
    await expect(validateStartup({ ...real, DS_CATALOG_TOKEN: TOKEN })).rejects.toThrow(/\[catalog\] DS_CATALOG_TOKEN is refused in production/);
    await expect(validateStartup({ ...real, DS_CATALOG_TOKEN: TOKEN, STUDIO_E2E_UNAUTHENTICATED: '1' })).rejects.toThrow(/refused in production/);

    const loopbackE2e = { NODE_ENV: 'production', PLATFORM_ORIGIN: 'http://127.0.0.1:3170', TRUSTED_PROXY_HOPS: '0', EMBED_ALLOW_LOCALHOST: '1', EMBED_EPHEMERAL_SIGNING_KEY: '1' };
    // Only a build made for the e2e suite (DS_E2E_BUILD=1 at `next build`) accepts the loopback opt-in.
    await expect(validateStartup({ ...loopbackE2e, DS_CATALOG_TOKEN: TOKEN, STUDIO_E2E_UNAUTHENTICATED: '1' })).rejects.toThrow(/release build/);
    vi.stubEnv('DS_E2E_BUILD', '1');
    await expect(validateStartup({ ...loopbackE2e, DS_CATALOG_TOKEN: TOKEN, STUDIO_E2E_UNAUTHENTICATED: '1' })).resolves.toBeUndefined();
    vi.unstubAllEnvs();
    await expect(validateStartup({ NODE_ENV: 'development', DS_CATALOG_TOKEN: TOKEN })).resolves.toBeUndefined();
    await expect(validateStartup({ NODE_ENV: 'development', DS_CATALOG_TOKEN: 'weak' })).rejects.toThrow(/\[catalog\] DS_CATALOG_TOKEN must be at least 32 characters/);
  });
});
