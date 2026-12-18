import { decodeJwt } from 'jose';
import { describe, expect, it } from 'vitest';
import {
  createEmbedAuthApi,
  forwardedForAddress,
  InMemoryEmbedTenantRegistry,
  InMemoryReplayGuard,
  MAX_BODY_BYTES,
  TokenBucketLimiter,
  type EmbedAuthApiOptions,
  type RateLimiter,
} from '../src';
import { ACME_SECRET, acme, globex, HOST, ISSUER, keySet, OTHER_ALLOWED } from './fixtures';

const PANEL = 'https://embed.platform.test';
const CLIENT = '203.0.113.7';
const unlimited: RateLimiter = { take: () => true, check: () => true };

async function setup(overrides: Partial<EmbedAuthApiOptions> = {}) {
  const { keys } = await keySet('k1');
  const logged: string[] = [];
  const api = createEmbedAuthApi({
    registry: new InMemoryEmbedTenantRegistry([acme, globex]),
    issuer: ISSUER,
    keys,
    panelOrigin: PANEL,
    addressOf: forwardedForAddress(),
    limits: { authFailuresPerAddress: unlimited, mintsPerKey: unlimited },
    log: (event, detail) => logged.push(`${event} ${JSON.stringify(detail)}`),
    ...overrides,
  });
  return { api, keys, logged };
}

const tokenRequest = (body: unknown, { secret = ACME_SECRET, contentType = 'application/json', method = 'POST', address = CLIENT } = {}) =>
  new Request(`${PANEL}/api/embed/token`, {
    method,
    headers: { 'content-type': contentType, 'x-forwarded-for': `198.51.100.99, ${address}`, ...(secret ? { authorization: `Bearer ${secret}` } : {}) },
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

const sessionRequest = (token: string | undefined, body: unknown, { origin = PANEL }: { origin?: string | null } = {}) =>
  new Request(`${PANEL}/api/embed/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

const validMint = { tenant: 'acme', sub: 'user-1', origin: HOST, name: 'Ada' };
const onHost = { origin: HOST, system: 'acme' };

/** A request body streamed in chunks, with no Content-Length (chunked transfer). */
function chunkedRequest(bytes: number): Request {
  const chunk = new TextEncoder().encode('x'.repeat(1024));
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= bytes) return controller.close();
      controller.enqueue(chunk);
      sent += chunk.byteLength;
    },
  });
  return new Request(`${PANEL}/api/embed/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${ACME_SECRET}` },
    body,
    duplex: 'half',
  } as RequestInit);
}

describe('POST /api/embed/token', () => {
  it('mints a token for an authenticated tenant, uncacheable and without CORS', async () => {
    const { api, logged } = await setup();
    const response = await api.token(tokenRequest(validMint));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    const { token, exp } = (await response.json()) as { token: string; exp: number };
    expect(decodeJwt(token)).toMatchObject({ tenant: 'acme', sub: 'user-1', origin: HOST, name: 'Ada', exp });
    expect(logged.join('\n')).not.toContain(token);
    expect(logged.join('\n')).not.toContain(ACME_SECRET);
  });

  it.each([
    ['no secret', validMint, { secret: '' }, 401, 'invalid_client'],
    ['a wrong secret', validMint, { secret: 'wrong' }, 401, 'invalid_client'],
    ["another tenant's secret", { ...validMint, tenant: 'globex' }, {}, 401, 'invalid_client'],
    ['an unknown tenant', { ...validMint, tenant: 'initech' }, {}, 401, 'invalid_client'],
    ['an origin that is not allow-listed', { ...validMint, origin: 'https://evil.test' }, {}, 403, 'origin_not_allowed'],
    ['a missing sub', { tenant: 'acme', origin: HOST }, {}, 400, 'invalid_request'],
    ['a name with a bidi override', { ...validMint, name: `Ada${String.fromCharCode(0x202e)}ecilam` }, {}, 400, 'invalid_request'],
    ['invalid JSON', '{"tenant":', {}, 400, 'invalid_request'],
    ['a JSON array', [validMint], {}, 400, 'invalid_request'],
    ['a form body', validMint, { contentType: 'application/x-www-form-urlencoded' }, 415, 'unsupported_media_type'],
    ['GET', validMint, { method: 'GET' }, 405, 'method_not_allowed'],
  ] as const)('refuses %s', async (_case, body, options, status, error) => {
    const { api, logged } = await setup();
    const response = await api.token(tokenRequest(body, options));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(logged.join('\n')).not.toContain(ACME_SECRET);
  });

  it('logs fixed codes and registry ids only, never what the caller sent', async () => {
    const { api, logged } = await setup();
    await api.token(tokenRequest({ ...validMint, origin: 'https://attacker-chosen.test' }));
    await api.token(tokenRequest({ ...validMint, tenant: 'attacker-tenant' }));
    await api.session(sessionRequest('attacker.token.value', { origin: 'https://attacker-origin.test', system: 'acme' }));
    expect(logged.length).toBeGreaterThan(0);
    expect(logged.join('\n')).not.toMatch(/attacker/);
  });

  it('refuses an oversized body, with or without Content-Length, without reading all of it', async () => {
    const { api } = await setup();
    expect((await api.token(tokenRequest({ ...validMint, sub: 'x'.repeat(MAX_BODY_BYTES) }))).status).toBe(413);
    expect((await api.token(chunkedRequest(MAX_BODY_BYTES + 1024))).status).toBe(413);
  });

  it('limits failed authentications per client address, before checking the secret', async () => {
    const { api } = await setup({ limits: { authFailuresPerAddress: new TokenBucketLimiter({ capacity: 2, refillPerSecond: 0.001 }), mintsPerKey: unlimited } });
    expect((await api.token(tokenRequest(validMint, { secret: 'wrong' }))).status).toBe(401);
    expect((await api.token(tokenRequest(validMint))).status).toBe(200); // successes don't count
    expect((await api.token(tokenRequest(validMint, { secret: 'wrong' }))).status).toBe(401);
    const limited = await api.token(tokenRequest(validMint)); // even the right secret
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'rate_limited' });
    expect((await api.token(tokenRequest(validMint, { address: '198.51.100.1' }))).status).toBe(200);
  });

  it('enforces a mint quota per tenant key, whatever the client address', async () => {
    const { api } = await setup({ limits: { authFailuresPerAddress: unlimited, mintsPerKey: new TokenBucketLimiter({ capacity: 2, refillPerSecond: 0.001 }) } });
    expect((await api.token(tokenRequest(validMint, { address: '198.51.100.1' }))).status).toBe(200);
    expect((await api.token(tokenRequest(validMint, { address: '198.51.100.2' }))).status).toBe(200);
    const over = await api.token(tokenRequest(validMint, { address: '198.51.100.3' }));
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: 'quota_exceeded' });
  });
});

describe('forwardedForAddress', () => {
  const request = (xff?: string) => new Request('https://x.test', { headers: xff ? { 'x-forwarded-for': xff } : {} });
  it('takes the entry the outermost trusted proxy appended, never the client-written first one', () => {
    expect(forwardedForAddress()(request('6.6.6.6, 203.0.113.7'))).toBe('203.0.113.7');
    expect(forwardedForAddress({ trustedHops: 2 })(request('6.6.6.6, 203.0.113.7, 10.0.0.2'))).toBe('203.0.113.7');
    expect(forwardedForAddress({ trustedHops: 2 })(request('10.0.0.2'))).toBe('unknown');
    expect(forwardedForAddress()(request())).toBe('unknown');
  });
});

describe('POST /api/embed/session', () => {
  async function minted(api: Awaited<ReturnType<typeof setup>>['api'], body = validMint) {
    return ((await (await api.token(tokenRequest(body))).json()) as { token: string }).token;
  }

  it('returns a panel session with an opaque id and a server-clock expiresIn', async () => {
    const T0 = 1_800_000_000;
    const { api } = await setup({ now: () => T0 });
    const token = await minted(api);
    const response = await api.session(sessionRequest(token, onHost));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    const body = (await response.json()) as { sessionId: string };
    expect(body).toEqual({ sessionId: expect.stringMatching(/^[\w-]{43}$/), tenant: 'acme', sub: 'user-1', name: 'Ada', expiresIn: 900 });
    expect(body.sessionId).not.toContain(token.slice(0, 20));
    expect(await api.sessionFor(body.sessionId)).toEqual({ tenant: 'acme', tenantKeyId: 'acme-1', sub: 'user-1', name: 'Ada', origin: HOST, exp: T0 + 900 });
    expect(await api.sessionFor('not-a-session')).toBeUndefined();
  });

  it('revocation: a token minted before its key was revoked gets no session; a live session ends when its key or origin goes', async () => {
    const tenants = { acme: { ...acme }, globex };
    const registry = {
      byId: async (id: string) => (id === 'acme' ? tenants.acme : undefined),
      bySystem: async (system: string) => (system === acme.systemId ? tenants.acme : undefined),
    };
    const { api, logged } = await setup({ registry });
    const before = await minted(api);
    const live = (await (await api.session(sessionRequest(await minted(api), onHost))).json()) as { sessionId: string };
    expect(await api.sessionFor(live.sessionId)).toBeDefined();

    tenants.acme = { ...acme, keys: [{ id: 'acme-2', sha256: acme.keys[0].sha256 }] };
    expect((await api.session(sessionRequest(before, onHost))).status).toBe(401);
    expect(await api.sessionFor(live.sessionId)).toBeUndefined();
    expect(logged).toContain('session.revoked {"tenant":"acme"}');

    tenants.acme = { ...acme, allowedOrigins: [OTHER_ALLOWED] };
    expect(await api.sessionFor(live.sessionId)).toBeUndefined();
    tenants.acme = { ...acme };
    expect(await api.sessionFor(live.sessionId)).toBeDefined();
  });

  it('is single use: a token opens one panel session, a replay gets 401', async () => {
    const { api, logged } = await setup();
    const token = await minted(api);
    expect((await api.session(sessionRequest(token, onHost))).status).toBe(200);
    const replay = await api.session(sessionRequest(token, onHost));
    expect(replay.status).toBe(401);
    expect(await replay.json()).toEqual({ error: 'invalid_token' });
    expect(logged.some((line) => line.startsWith('session.replayed'))).toBe(true);
    // A fresh token works again.
    expect((await api.session(sessionRequest(await minted(api), onHost))).status).toBe(200);
  });

  it('503 rather than forgetting a used token when the replay guard is full', async () => {
    const { api } = await setup({ replayGuard: new InMemoryReplayGuard({ maxEntries: 1 }) });
    expect((await api.session(sessionRequest(await minted(api), onHost))).status).toBe(200);
    expect((await api.session(sessionRequest(await minted(api), onHost))).status).toBe(503);
  });

  it.each([
    ['another allowed origin than the token is bound to', { origin: OTHER_ALLOWED, system: 'acme' }],
    ['a non-allow-listed origin', { origin: 'https://evil.test', system: 'acme' }],
    ["another tenant's design system", { origin: HOST, system: 'globex' }],
    ['an unknown design system', { origin: HOST, system: 'initech' }],
  ])('401 for %s', async (_case, body) => {
    const { api } = await setup();
    const response = await api.session(sessionRequest(await minted(api), body));
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toMatch(/error="invalid_token"/);
    expect(await response.json()).toEqual({ error: 'invalid_token' });
  });

  it('401 without a token, 400 for a malformed body', async () => {
    const { api } = await setup();
    expect((await api.session(sessionRequest(undefined, onHost))).status).toBe(401);
    expect((await api.session(sessionRequest(await minted(api), { origin: `${HOST}/`, system: 'acme' }))).status).toBe(400);
    expect((await api.session(sessionRequest(await minted(api), { origin: HOST, system: '../x' }))).status).toBe(400);
  });

  it('403 for any caller but the panel origin', async () => {
    const { api } = await setup();
    const token = await minted(api);
    for (const origin of [HOST, 'https://evil.test', 'null', null]) {
      const response = await api.session(sessionRequest(token, onHost, { origin }));
      expect(response.status).toBe(403);
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  it('answers a CORS preflight with 405 and no CORS headers', async () => {
    const { api } = await setup();
    const preflight = await api.session(
      new Request(`${PANEL}/api/embed/session`, {
        method: 'OPTIONS',
        headers: { origin: 'https://evil.test', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type' },
      }),
    );
    expect(preflight.status).toBe(405);
    for (const header of ['access-control-allow-origin', 'access-control-allow-methods', 'access-control-allow-headers', 'access-control-allow-credentials']) {
      expect(preflight.headers.get(header)).toBeNull();
    }
  });
});

describe('localhost only behind the dev flag', () => {
  const local = { ...acme, allowedOrigins: ['http://localhost:5174'] };

  it('rejects localhost tenants and panel origins by default', async () => {
    expect(() => new InMemoryEmbedTenantRegistry([local])).toThrow(/allowedOrigins/);
    await expect(setup({ panelOrigin: 'http://localhost:5175' })).rejects.toThrow(/panel origin/);
  });

  it('accepts them with allowLocalhost', async () => {
    const { api } = await setup({ registry: new InMemoryEmbedTenantRegistry([local], { allowLocalhost: true }), panelOrigin: 'http://localhost:5175', allowLocalhost: true });
    expect(await api.panelFrameAncestors('acme')).toBe('http://localhost:5174');
  });
});

describe('GET /.well-known/embed-jwks.json', () => {
  it('serves the public keys, cacheable and readable cross-origin without credentials', async () => {
    const { api, keys } = await setup();
    const response = await api.jwks(new Request(`${PANEL}/.well-known/embed-jwks.json`));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
    expect(await response.json()).toEqual({ keys: keys.publicKeys });
  });
});

describe('panel frame-ancestors', () => {
  it("is the tenant's allow-list for its design system, and 'none' otherwise", async () => {
    const { api } = await setup();
    expect(await api.panelFrameAncestors('acme')).toBe(acme.allowedOrigins.join(' '));
    expect(await api.panelFrameAncestors('initech')).toBe("'none'");
    expect(await api.panelFrameAncestors("acme' https://evil.test")).toBe("'none'");
    expect(await api.panelFrameAncestors(null)).toBe("'none'");
  });
});

describe('a tenant with several design systems', () => {
  const multi = { ...acme, systemIds: ['acme--dark'] };
  const registry = () => new InMemoryEmbedTenantRegistry([multi, globex]);

  it('opens a session for a variant system with a token of the same tenant, and frames only the tenant’s origins', async () => {
    const { api } = await setup({ registry: registry() });
    const token = ((await (await api.token(tokenRequest(validMint))).json()) as { token: string }).token;
    const response = await api.session(sessionRequest(token, { origin: HOST, system: 'acme--dark' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ tenant: 'acme', sub: 'user-1' });
    expect(await api.panelFrameAncestors('acme--dark')).toBe(acme.allowedOrigins.join(' '));
    expect(await api.panelFrameAncestors('acme')).toBe(acme.allowedOrigins.join(' '));
  });

  it('a token of another tenant is refused on this tenant’s variant, and an unknown variant frames nothing', async () => {
    const { api } = await setup({ registry: registry() });
    const globexToken = ((await (await api.token(tokenRequest({ tenant: 'globex', sub: 'u', origin: HOST }, { secret: 'globex-secret' }))).json()) as { token: string }).token;
    expect((await api.session(sessionRequest(globexToken, { origin: HOST, system: 'acme--dark' }))).status).toBe(401);
    expect(await api.panelFrameAncestors('acme--unknown')).toBe("'none'");
    expect(await api.panelFrameAncestors('globex--dark')).toBe("'none'");
  });
});
