/**
 * The embed auth HTTP API on our origin, as Fetch API handlers
 * (`Request` → `Response`), so a Next route handler can mount them as they are
 * (`export const POST = (req: Request) => api.token(req)`) and a Node server
 * through a small adapter.
 *
 *   POST /api/embed/token            tenant backend → JWT (server to server)
 *        Authorization: Bearer <tenant secret>
 *        { "tenant": "acme", "sub": "user-1", "origin": "https://shop.acme.com", "name"?: "Ada" }
 *        → 200 { "token", "exp" } | 400 | 401 | 403 origin_not_allowed | 405 | 413 | 415 | 429
 *   GET  /.well-known/embed-jwks.json  public keys, cacheable, CORS `*` (no credentials)
 *   POST /api/embed/session          panel (our origin only) → panel session
 *        Authorization: Bearer <JWT>
 *        { "origin": "<the panel's bound parent origin>", "system": "acme" }
 *        → 200 { "sessionId", "tenant", "sub", "name"?, "expiresIn" } | 400 | 401 | 403 | 405 | 503
 *
 * Session exchange: single-use per token (`jti`). The JWT's origin binding is
 * enforced by browsers only (see `token.ts`); single use limits a stolen token
 * to one panel session. The response carries an opaque `sessionId` for the
 * panel's later API calls and `expiresIn` (seconds, from this server's clock),
 * so the panel never compares `exp` with its own clock.
 *
 * Rate limits on the token endpoint:
 *   - failed authentications per client address (`addressOf`): when the
 *     address has none left, it gets 429 before its secret is even checked;
 *   - successful mints per tenant key (`tenant/keyId`): a quota, so a leaked
 *     secret can't mint without bound.
 *
 * Client address: `addressOf(request)` must return the address your own edge
 * saw, never a value the client controls. Behind exactly one trusted proxy
 * that appends to `X-Forwarded-For` (most load balancers), that is the last
 * entry: `forwardedForAddress({ trustedHops: 1 })`. With N trusted proxies,
 * the Nth entry from the right. Never the first entry: the client writes it.
 * A proxy that overwrites the header (e.g. Vercel's `x-forwarded-for` /
 * `x-real-ip`) makes its value trustworthy; reading any such header without a
 * proxy in front lets clients pick their own rate-limit bucket.
 *
 * CORS: the token and session endpoints send no CORS headers at all, so no
 * other origin can read them from a browser (and the `Authorization` header
 * fails preflight: OPTIONS gets 405 without CORS headers). The session endpoint
 * also rejects any request whose `Origin` isn't the panel's origin. Responses
 * are `no-store`. Errors name a code only; `log` gets fixed codes and
 * registry ids, never caller input, tokens or secrets.
 */
import { assertValidSystemId } from '@brewflocktechnologies-ui/design-tokens';
import { embedJwks, type EmbedKeySet } from './keys';
import { TokenBucketLimiter, type RateLimiter } from './rate-limit';
import { matchTenantSecret } from './secrets';
import { InMemoryEmbedSessionStore, InMemoryReplayGuard, ReplayGuardFullError, type EmbedSessionRecord, type EmbedSessionStore, type ReplayGuard } from './sessions';
import { frameAncestorsFor, isAllowedOriginFormat, type DevOptions, type EmbedTenantRegistry } from './tenants';
import { EmbedAuthError, mintEmbedToken, verifyEmbedToken } from './token';

export const EMBED_API_PATHS = {
  token: '/api/embed/token',
  session: '/api/embed/session',
  jwks: '/.well-known/embed-jwks.json',
} as const;

/** Request bodies are tiny JSON objects. */
export const MAX_BODY_BYTES = 4096;
export const JWKS_MAX_AGE_SECONDS = 300;

/** What the panel gets from the session exchange. */
export interface EmbedSessionResponse {
  /** Opaque, random; for the panel's later API calls. Memory only. */
  sessionId: string;
  tenant: string;
  sub: string;
  name?: string;
  /** Seconds until the session (and the token) expire, by the server's clock. */
  expiresIn: number;
}

export interface EmbedAuthLimits {
  /** Failed token-endpoint authentications per client address. Default: 10, refilling 1 per 6 s. */
  authFailuresPerAddress?: RateLimiter;
  /** Successful mints per tenant key. Default: bursts of 600, refilling 20 per second. */
  mintsPerKey?: RateLimiter;
}

export interface EmbedAuthApiOptions extends DevOptions {
  registry: EmbedTenantRegistry;
  /** `iss` of every token, e.g. `https://platform.example`. */
  issuer: string;
  keys: EmbedKeySet;
  /** The origin that serves the panel: the only caller of the session endpoint. */
  panelOrigin: string;
  /** The client address that rate limits key on (see the header comment for which header to trust). */
  addressOf: (request: Request) => string;
  limits?: EmbedAuthLimits;
  /** Default: in memory (single process). */
  replayGuard?: ReplayGuard;
  /** Default: in memory (single process). */
  sessions?: EmbedSessionStore;
  /** Seconds since the epoch; tests only. */
  now?: () => number;
  /** Rejection and mint log: fixed codes and registry ids only. */
  log?: (event: string, detail: Record<string, string>) => void;
}

/**
 * `addressOf` for deployments behind `trustedHops` proxies that each append to
 * `X-Forwarded-For`: the entry the outermost trusted proxy added. 'unknown'
 * when the header is missing or shorter (all such requests share one bucket).
 */
export function forwardedForAddress({ trustedHops = 1 }: { trustedHops?: number } = {}): (request: Request) => string {
  return (request) => {
    const hops = (request.headers.get('x-forwarded-for') ?? '')
      .split(',')
      .map((hop) => hop.trim())
      .filter(Boolean);
    return hops[hops.length - trustedHops] ?? 'unknown';
  };
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(code);
  }
}

const BEARER = /^Bearer ([\x21-\x7e]{1,8192})$/;

function isValidSystemId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    assertValidSystemId(value);
    return true;
  } catch {
    return false;
  }
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

function bearer(request: Request): string | undefined {
  return BEARER.exec(request.headers.get('authorization') ?? '')?.[1];
}

function allowMethod(request: Request, method: string): void {
  if (request.method !== method) throw new HttpError(405, 'method_not_allowed', { Allow: method });
}

/** Reads a JSON object body of at most `MAX_BODY_BYTES`, without buffering more than that (chunked bodies too). */
async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) throw new HttpError(415, 'unsupported_media_type');
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) throw new HttpError(413, 'payload_too_large');
  const body = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      if (size + chunk.value.byteLength > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new HttpError(413, 'payload_too_large');
      }
      body.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body.subarray(0, size)));
  } catch {
    throw new HttpError(400, 'invalid_request');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new HttpError(400, 'invalid_request');
  return value as Record<string, unknown>;
}

const TOKEN_CHALLENGE = 'Bearer realm="embed-token", error="invalid_token"';
const SESSION_CHALLENGE = 'Bearer realm="embed-session", error="invalid_token"';

export function createEmbedAuthApi(options: EmbedAuthApiOptions) {
  const { registry, issuer, keys, panelOrigin, addressOf, now, log = () => {} } = options;
  const dev: DevOptions = { allowLocalhost: options.allowLocalhost ?? false };
  if (!isAllowedOriginFormat(panelOrigin, dev)) throw new Error('[embed-auth] invalid panel origin');
  const authFailures = options.limits?.authFailuresPerAddress ?? new TokenBucketLimiter({ capacity: 10, refillPerSecond: 1 / 6 });
  const mints = options.limits?.mintsPerKey ?? new TokenBucketLimiter({ capacity: 600, refillPerSecond: 20 });
  const replayGuard = options.replayGuard ?? new InMemoryReplayGuard({ now });
  const sessions = options.sessions ?? new InMemoryEmbedSessionStore({ now });
  const clock = now ?? (() => Math.floor(Date.now() / 1000));
  const signer = { issuer, keys, now };
  const verifier = { issuer, publicKeys: keys.publicKeys, now };

  const handle =
    (endpoint: string, run: (request: Request) => Promise<Response>) =>
    async (request: Request): Promise<Response> => {
      try {
        return await run(request);
      } catch (error) {
        if (error instanceof HttpError) {
          log(`${endpoint}.rejected`, { status: String(error.status), code: error.code });
          return json(error.status, { error: error.code }, error.headers);
        }
        throw error;
      }
    };

  return {
    /** Tenant backend → token. */
    token: handle('token', async (request) => {
      allowMethod(request, 'POST');
      const address = addressOf(request);
      if (!authFailures.check(address)) throw new HttpError(429, 'rate_limited', { 'Retry-After': '60' });
      const unauthorized = (): never => {
        authFailures.take(address);
        throw new HttpError(401, 'invalid_client', { 'WWW-Authenticate': TOKEN_CHALLENGE });
      };
      const secret = bearer(request) ?? unauthorized();
      const body = await readJsonObject(request);
      const tenant = typeof body.tenant === 'string' ? await registry.byId(body.tenant) : undefined;
      // An unknown tenant is compared against a dummy key: same work, same failure.
      const key = matchTenantSecret(tenant, secret);
      if (!tenant || !key) return unauthorized();
      if (!mints.take(`${tenant.tenantId}/${key.id}`)) {
        log('token.quota', { tenant: tenant.tenantId, key: key.id });
        throw new HttpError(429, 'quota_exceeded', { 'Retry-After': '1' });
      }
      try {
        const { token, exp } = await mintEmbedToken(
          tenant,
          { sub: body.sub as string, origin: body.origin as string, name: body.name as string | undefined, keyId: key.id },
          signer,
        );
        log('token.minted', { tenant: tenant.tenantId, key: key.id });
        return json(200, { token, exp });
      } catch (error) {
        if (!(error instanceof EmbedAuthError)) throw error;
        log('token.refused', { tenant: tenant.tenantId, code: error.code, reason: error.message });
        throw new HttpError(error.code === 'origin_not_allowed' ? 403 : 400, error.code);
      }
    }),

    /** Panel → session. Same-origin only; single use per token. */
    session: handle('session', async (request) => {
      allowMethod(request, 'POST');
      if (request.headers.get('origin') !== panelOrigin) throw new HttpError(403, 'forbidden');
      const invalid = new HttpError(401, 'invalid_token', { 'WWW-Authenticate': SESSION_CHALLENGE });
      const token = bearer(request);
      if (!token) throw invalid;
      const { origin, system } = await readJsonObject(request);
      if (!isAllowedOriginFormat(origin, dev) || !isValidSystemId(system)) throw new HttpError(400, 'invalid_request');
      const tenant = await registry.bySystem(system);
      if (!tenant) throw invalid;
      let claims;
      try {
        claims = await verifyEmbedToken(token, { expectedOrigin: origin, tenant }, verifier);
      } catch (error) {
        if (!(error instanceof EmbedAuthError)) throw error;
        log('session.refused', { tenant: tenant.tenantId, reason: error.message });
        throw invalid;
      }
      let first: boolean;
      try {
        first = await replayGuard.consume(claims.jti, claims.exp);
      } catch (error) {
        if (!(error instanceof ReplayGuardFullError)) throw error;
        log('session.replay-guard-full', { tenant: tenant.tenantId });
        throw new HttpError(503, 'unavailable', { 'Retry-After': '5' });
      }
      if (!first) {
        log('session.replayed', { tenant: tenant.tenantId });
        throw invalid;
      }
      const name = claims.name === undefined ? {} : { name: claims.name };
      const sessionId = await sessions.create({ tenant: claims.tenant, tenantKeyId: claims.tkid, sub: claims.sub, ...name, origin: claims.origin, exp: claims.exp });
      const response: EmbedSessionResponse = { sessionId, tenant: claims.tenant, sub: claims.sub, ...name, expiresIn: Math.max(0, claims.exp - clock()) };
      return json(200, response);
    }),

    /** Public keys. Cacheable; readable from any origin (no credentials). */
    jwks: handle('jwks', async (request) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', { Allow: 'GET, HEAD' });
      return json(200, embedJwks(keys), { 'Cache-Control': `public, max-age=${JWKS_MAX_AGE_SECONDS}`, 'Access-Control-Allow-Origin': '*' });
    }),

    /** The panel's `frame-ancestors` for the system in its URL; `'none'` for an invalid or unknown one. */
    async panelFrameAncestors(system: string | null): Promise<string> {
      return frameAncestorsFor(isValidSystemId(system) ? await registry.bySystem(system) : undefined, dev);
    },

    /**
     * The live panel session for an id from the session exchange (for the chat API).
     * Re-checked against the registry on every use: a session ends as soon as its
     * tenant key is revoked or its origin is no longer allowed.
     */
    async sessionFor(sessionId: string): Promise<EmbedSessionRecord | undefined> {
      const record = await sessions.get(sessionId);
      if (!record) return undefined;
      const tenant = await registry.byId(record.tenant);
      const live =
        tenant !== undefined &&
        tenant.keys.some((key) => key.id === record.tenantKeyId) &&
        tenant.allowedOrigins.includes(record.origin) &&
        isAllowedOriginFormat(record.origin, dev);
      if (!live) log('session.revoked', { tenant: record.tenant });
      return live ? record : undefined;
    },
  };
}

export type EmbedAuthApi = ReturnType<typeof createEmbedAuthApi>;
