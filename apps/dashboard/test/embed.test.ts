import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateEmbedSigningKey, hashTenantSecret, matchTenantSecret } from '@ds/embed-auth';
import { embedAllowsLocalhost, embedConfig, platformOrigin, studioMutationsAllowed, TEST_ONLY_FLAGS } from '../src/server/embed/config';
import { validateStartup } from '../src/server/startup';
import { createStudioEmbedRegistry, embedOwner } from '../src/server/embed/registry';
import { createEmbedSettingsService, MAX_EMBED_KEYS } from '../src/server/studio/embed-settings';
import type { Tenant } from '../src/tenants';
import { initech, seedTenants, tempStudio } from './helpers';

const prod = { NODE_ENV: 'production' };

describe('embed configuration', () => {
  afterEach(() => vi.unstubAllEnvs());
  /** A build made for the e2e suite (`DS_E2E_BUILD=1` at `next build`); without it, a release build. */
  const e2eBuild = () => vi.stubEnv('DS_E2E_BUILD', '1');
  const real = { ...prod, PLATFORM_ORIGIN: 'https://app.example.com', TRUSTED_PROXY_HOPS: '1' };

  it('development defaults: localhost origin, local origins allowed, an ephemeral key, no proxy', () => {
    expect(embedConfig({ NODE_ENV: 'development' })).toEqual({
      origin: 'http://localhost:3000',
      allowLocalhost: true,
      trustedHops: 0,
      signing: { kind: 'ephemeral' },
    });
  });

  it('production requires a platform origin, an explicit TRUSTED_PROXY_HOPS and a signing key; no local origins', async () => {
    expect(() => embedConfig(prod)).toThrow(/TRUSTED_PROXY_HOPS is required/);
    expect(() => embedConfig({ ...prod, TRUSTED_PROXY_HOPS: '0' })).toThrow(/PLATFORM_ORIGIN is required/);
    expect(() => embedConfig({ ...real, TRUSTED_PROXY_HOPS: undefined })).toThrow(/TRUSTED_PROXY_HOPS is required/);
    expect(() => embedConfig(real)).toThrow(/EMBED_SIGNING_JWK is required/);
    expect(() => platformOrigin({ ...prod, PLATFORM_ORIGIN: 'http://localhost:3000' })).toThrow(/not an exact https origin/);
    expect(embedAllowsLocalhost(prod)).toBe(false);
    const { privateJwk } = await generateEmbedSigningKey('prod-2026-11');
    expect(embedConfig({ ...real, EMBED_SIGNING_JWK: JSON.stringify(privateJwk) })).toMatchObject({
      origin: 'https://app.example.com',
      allowLocalhost: false,
      trustedHops: 1,
      signing: { kind: 'env', previous: [] },
    });
    // 0 is a valid explicit choice (no proxy in front).
    expect(embedConfig({ ...real, TRUSTED_PROXY_HOPS: '0', EMBED_SIGNING_JWK: JSON.stringify(privateJwk) }).trustedHops).toBe(0);
  });

  it.each(['EMBED_ALLOW_LOCALHOST', 'EMBED_EPHEMERAL_SIGNING_KEY', 'STUDIO_E2E_UNAUTHENTICATED'])(
    'the test-only %s is refused in production unless PLATFORM_ORIGIN is loopback',
    (flag) => {
      for (const origin of ['https://app.example.com', 'https://127.0.0.1.example.com', 'https://localhost.example.com']) {
        expect(() => embedConfig({ ...real, PLATFORM_ORIGIN: origin, [flag]: '1' }), origin).toThrow(/test-only: refused in production/);
      }
      const loopback = { ...prod, TRUSTED_PROXY_HOPS: '0', EMBED_ALLOW_LOCALHOST: '1', EMBED_EPHEMERAL_SIGNING_KEY: '1', [flag]: '1' };
      e2eBuild();
      for (const origin of ['http://127.0.0.1:3170', 'http://localhost:3170', 'http://[::1]:3170']) {
        expect(() => embedConfig({ ...loopback, PLATFORM_ORIGIN: origin }), origin).not.toThrow();
      }
    },
  );

  it('a release build (built without DS_E2E_BUILD=1) accepts no test-only flag, even on a loopback origin, whatever the runtime environment says', async () => {
    const loopback = { ...prod, PLATFORM_ORIGIN: 'http://127.0.0.1:3170', TRUSTED_PROXY_HOPS: '0' };
    for (const flag of TEST_ONLY_FLAGS) {
      expect(() => embedConfig({ ...loopback, [flag]: '1' }), flag).toThrow(/test-only: refused in production, and this release build never accepts them/);
    }
    // Setting it at run time does nothing: only the build decides (Next inlines it).
    const all = { ...loopback, DS_E2E_BUILD: '1', EMBED_ALLOW_LOCALHOST: '1', EMBED_EPHEMERAL_SIGNING_KEY: '1', STUDIO_E2E_UNAUTHENTICATED: '1' };
    expect(studioMutationsAllowed(all)).toBe(false);
    expect(embedAllowsLocalhost(all)).toBe(false);
    await expect(validateStartup({ ...all, STUDIO_ENABLED: '1' })).rejects.toThrow(/release build/);
    // Development is unaffected.
    expect(studioMutationsAllowed({ NODE_ENV: 'development' })).toBe(true);
  });

  it('the e2e production build opts in on a loopback origin only', () => {
    e2eBuild();
    const e2e = { ...prod, PLATFORM_ORIGIN: 'http://127.0.0.1:3170', TRUSTED_PROXY_HOPS: '0', EMBED_ALLOW_LOCALHOST: '1', EMBED_EPHEMERAL_SIGNING_KEY: '1' };
    expect(embedConfig(e2e)).toMatchObject({ allowLocalhost: true, signing: { kind: 'ephemeral' } });
    expect(studioMutationsAllowed(e2e)).toBe(false);
    expect(studioMutationsAllowed({ ...e2e, STUDIO_E2E_UNAUTHENTICATED: '1' })).toBe(true);
    expect(studioMutationsAllowed({ ...e2e, STUDIO_E2E_UNAUTHENTICATED: '1', PLATFORM_ORIGIN: 'https://app.example.com' })).toBe(false);
    expect(studioMutationsAllowed({ NODE_ENV: 'development' })).toBe(true);
  });

  it('the production server listens on loopback unless told otherwise: the test-only flags count on a loopback PLATFORM_ORIGIN, so the server must not be reachable from elsewhere by default', () => {
    const { scripts } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(scripts.start).toMatch(/^next start\b/);
    expect(scripts.start).toMatch(/(^|\s)-H 127\.0\.0\.1(\s|$)/);
  });

  it('rejects malformed keys and hop counts without echoing secrets', async () => {
    expect(() => embedConfig({ ...real, EMBED_SIGNING_JWK: '{"d":"secret-material' })).toThrow(/^\[embed\] EMBED_SIGNING_JWK is not valid JSON$/);
    expect(() => embedConfig({ ...real, EMBED_SIGNING_JWK: '{"kty":"OKP","x":"abc"}' })).toThrow(/must be a private JWK/);
    const { privateJwk } = await generateEmbedSigningKey('current');
    const { privateJwk: old } = await generateEmbedSigningKey('previous');
    expect(embedConfig({ ...real, EMBED_SIGNING_JWK: JSON.stringify(privateJwk), EMBED_SIGNING_JWK_PREVIOUS: JSON.stringify([old]) }).signing).toMatchObject({
      previous: [{ kid: 'previous' }],
    });
    expect(() => embedConfig({ ...real, EMBED_SIGNING_JWK: JSON.stringify(privateJwk), TRUSTED_PROXY_HOPS: 'many' })).toThrow(/TRUSTED_PROXY_HOPS/);
  });
});

describe('startup validation', () => {
  const loopbackE2e = {
    ...prod,
    PLATFORM_ORIGIN: 'http://127.0.0.1:3170',
    TRUSTED_PROXY_HOPS: '0',
    EMBED_ALLOW_LOCALHOST: '1',
    EMBED_EPHEMERAL_SIGNING_KEY: '1',
  };

  it('the unauthenticated Studio is refused in production; dev and the loopback e2e opt-in run', async () => {
    vi.stubEnv('DS_E2E_BUILD', '1');
    const { privateJwk } = await generateEmbedSigningKey('prod-1');
    const real = { ...prod, PLATFORM_ORIGIN: 'https://app.example.com', TRUSTED_PROXY_HOPS: '1', EMBED_SIGNING_JWK: JSON.stringify(privateJwk) };
    await expect(validateStartup(real)).resolves.toBeUndefined();
    await expect(validateStartup({ ...real, STUDIO_ENABLED: '1' })).rejects.toThrow(/STUDIO_ENABLED=1 is refused in production/);
    await expect(validateStartup({ ...real, STUDIO_ENABLED: '1', STUDIO_E2E_UNAUTHENTICATED: '1' })).rejects.toThrow(/refused in production/);
    await expect(validateStartup({ ...loopbackE2e, STUDIO_ENABLED: '1' })).rejects.toThrow(/STUDIO_ENABLED=1 is refused/);
    await expect(validateStartup({ ...loopbackE2e, STUDIO_ENABLED: '1', STUDIO_E2E_UNAUTHENTICATED: '1' })).resolves.toBeUndefined();
    await expect(validateStartup({ NODE_ENV: 'development', STUDIO_ENABLED: '1' })).resolves.toBeUndefined();
  });

  it('imports the signing keys: a malformed key fails at start', async () => {
    const real = { ...prod, PLATFORM_ORIGIN: 'https://app.example.com', TRUSTED_PROXY_HOPS: '1' };
    const { privateJwk } = await generateEmbedSigningKey('prod-1');
    await expect(validateStartup({ ...real, EMBED_SIGNING_JWK: JSON.stringify({ ...privateJwk, d: 'AAAA' }) })).rejects.toThrow(/invalid signing keys/);
    await expect(validateStartup({ ...real, EMBED_SIGNING_JWK: JSON.stringify({ ...privateJwk, kid: 'bad kid!' }) })).rejects.toThrow(/invalid signing keys/);
    await expect(
      validateStartup({ ...real, EMBED_SIGNING_JWK: JSON.stringify(privateJwk), EMBED_SIGNING_JWK_PREVIOUS: JSON.stringify({ kty: 'RSA', kid: 'old', n: 'x', e: 'AQAB' }) }),
    ).rejects.toThrow(/invalid signing keys/);
  });
});

describe('embed registry backed by the Studio', () => {
  const own = (id: string): Tenant => ({ id, host: `${id}.localhost`, systemId: id, systems: [id], name: id });
  const fresh = (id: string): Tenant => ({ id, host: `${id}.localhost`, systemId: 'default', systems: ['default'], name: id });

  let ctx: ReturnType<typeof tempStudio>;
  afterEach(() => ctx?.cleanup());

  it('only a tenant with its own system embeds; built-ins (default) belong to nobody, whoever else exists', () => {
    const tenants = [...seedTenants, own('wonka'), fresh('newco')];
    expect(embedOwner(tenants, 'wonka')?.id).toBe('wonka');
    expect(embedOwner(tenants, 'acme')).toBeUndefined();
    expect(embedOwner(tenants, 'default')).toBeUndefined();
    // The platform tenant never becomes embeddable, alone or not.
    expect(embedOwner([seedTenants[0]], 'default')).toBeUndefined();
  });

  it('serves Studio tenants with their stored origins and key hashes, and sees changes at once', async () => {
    ctx = tempStudio();
    const tenants = { all: async () => [...seedTenants, own('wonka'), fresh('newco')] };
    const registry = createStudioEmbedRegistry({ tenants, repository: ctx.repository, allowLocalhost: false });
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: true });
    expect(await registry.bySystem('wonka')).toEqual({ tenantId: 'wonka', systemId: 'wonka', systemIds: [], allowedOrigins: [], keys: [] });

    await service.addOrigin(own('wonka'), 'https://shop.wonka.example');
    // A local origin stored in development never applies under a production policy.
    await service.addOrigin(own('wonka'), 'http://localhost:5555');
    const { id, secret } = await service.issueKey(own('wonka'));
    const tenant = (await registry.byId('wonka'))!;
    expect(tenant.allowedOrigins).toEqual(['https://shop.wonka.example']);
    expect(tenant.keys).toEqual([{ id, sha256: hashTenantSecret(secret) }]);
    expect(matchTenantSecret(tenant, secret)?.id).toBe(id);

    // A tenant on a shared system can't mint or open a panel.
    await service.issueKey(fresh('newco'));
    expect(await registry.byId('newco')).toBeUndefined();
    expect(await registry.bySystem('default')).toBeUndefined();
  });

  it('a tenant whose settings file is unreadable allows nothing (no origin, no key) instead of failing, and others are untouched', async () => {
    ctx = tempStudio();
    const tenants = { all: async () => [...seedTenants, own('wonka'), own('slugworth')] };
    const registry = createStudioEmbedRegistry({ tenants, repository: ctx.repository, allowLocalhost: false });
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    await service.addOrigin(own('wonka'), 'https://shop.wonka.example');
    const { secret } = await service.issueKey(own('wonka'));
    await service.addOrigin(own('slugworth'), 'https://shop.slugworth.example');
    expect(matchTenantSecret((await registry.byId('wonka'))!, secret)).toBeDefined();

    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writeFileSync(join(ctx.dir, 'studio', 'embed', 'wonka.json'), '{ not json');
    const wonka = (await registry.byId('wonka'))!;
    expect(wonka).toMatchObject({ tenantId: 'wonka', allowedOrigins: [], keys: [] });
    expect(matchTenantSecret(wonka, secret)).toBeUndefined();
    expect((await registry.byId('slugworth'))!.allowedOrigins).toEqual(['https://shop.slugworth.example']);
    logged.mockRestore();
  });
});

describe('embed settings', () => {
  let ctx: ReturnType<typeof tempStudio>;
  afterEach(() => ctx?.cleanup());
  const tenant = { ...initech, systemId: 'initech' };

  it('origins: exact and unique; https only unless local origins are allowed', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    await service.addOrigin(tenant, 'https://shop.example.com');
    await expect(service.addOrigin(tenant, 'https://shop.example.com')).rejects.toThrow(/already allowed/);
    for (const bad of ['http://shop.example.com', 'https://shop.example.com/', 'https://shop.example.com/path', 'https://*.example.com', 'http://localhost:3000', 'javascript:alert(1)']) {
      await expect(service.addOrigin(tenant, bad), bad).rejects.toThrow(/not an exact origin/);
    }
    await service.removeOrigin(tenant, 'https://shop.example.com');
    await expect(service.removeOrigin(tenant, 'https://shop.example.com')).rejects.toThrow(/not an allowed origin/);
    const local = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: true });
    await local.addOrigin(tenant, 'http://localhost:3000');
    expect((await local.get(tenant)).allowedOrigins).toEqual(['http://localhost:3000']);
  });

  it('keys: the secret is returned once and only its hash is stored; several can be active; revoke removes one', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    const first = await service.issueKey(tenant);
    const second = await service.issueKey(tenant);
    expect(first.secret).toMatch(/^[\w-]{43}$/);
    const stored = JSON.stringify(await ctx.repository.getEmbedSettings('initech'));
    expect(stored).not.toContain(first.secret);
    expect(stored).not.toContain(second.secret);
    expect((await service.get(tenant)).keys.map((k) => k.id)).toEqual([first.id, second.id]);
    await service.revokeKey(tenant, first.id);
    expect((await service.get(tenant)).keys.map((k) => k.id)).toEqual([second.id]);
    await expect(service.revokeKey(tenant, first.id)).rejects.toThrow(/no active key/);
    for (let i = 1; i < MAX_EMBED_KEYS; i++) await service.issueKey(tenant);
    await expect(service.issueKey(tenant)).rejects.toThrow(/At most 5 keys/);
  });

  it('concurrent changes are serialised (locked read-modify-write): none is lost', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    await Promise.all(Array.from({ length: 8 }, (_, i) => service.addOrigin(tenant, `https://shop${i}.example.com`)));
    expect((await service.get(tenant)).allowedOrigins).toHaveLength(8);
  });
});
