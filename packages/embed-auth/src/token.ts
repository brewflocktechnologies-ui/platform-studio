/**
 * Embed session tokens: short-lived JWTs the platform signs for a tenant's end
 * user, bound to one allow-listed host origin.
 *
 *   header  { alg: "Ed25519", kid, typ: "ds-embed+jwt" }
 *   claims  { iss, aud: "embed-panel", sub, tenant, tkid, origin, name?, iat, exp, jti }
 *
 * `tkid` is the id of the tenant key (secret) that minted the token. Verification
 * requires it to be still active, so revoking a key revokes every token it minted.
 *
 * The explicit `typ` (RFC 8725 §3.11) keeps other JWTs signed by the platform
 * from being accepted as embed tokens, and vice versa.
 *
 * The `origin` binding is enforced by browsers, not by cryptography: the
 * panel reports the parent origin the browser gave it, and `frame-ancestors`
 * keeps other origins from framing it. A client outside a browser can claim
 * any origin, so a stolen token is a bearer credential until `exp`. The
 * session exchange is therefore single-use per `jti` (`api.ts`): a stolen
 * token opens at most one panel session, and never a second one after the
 * real panel used it.
 */
import { createLocalJWKSet, errors, jwtVerify, SignJWT, type JWTVerifyGetKey } from 'jose';
import { EMBED_ALG, type EmbedKeySet } from './keys';
import type { EmbedTenant } from './tenants';

export const EMBED_AUDIENCE = 'embed-panel';
export const EMBED_TOKEN_TYPE = 'ds-embed+jwt';
export const EMBED_TOKEN_TTL_SECONDS = 15 * 60;
/** Allowed clock difference between the minting and verifying servers. */
export const EMBED_CLOCK_TOLERANCE_SECONDS = 30;

export interface EmbedClaims {
  iss: string;
  aud: string;
  sub: string;
  tenant: string;
  /** The tenant key that minted the token. */
  tkid: string;
  origin: string;
  name?: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface MintInput {
  /** The tenant's id for its end user. */
  sub: string;
  /** The host page origin the token will be used on; must be in the tenant's `allowedOrigins`. */
  origin: string;
  /** Display name for the conversation. */
  name?: string;
  /** The tenant key that authenticated the mint, recorded as `tkid` (must be one of the tenant's keys). */
  keyId: string;
}

export type EmbedAuthErrorCode = 'invalid_request' | 'origin_not_allowed' | 'invalid_token';

/**
 * A rejection. `message` is a fixed sentence (never caller input), safe for
 * server logs; clients only ever see `code`.
 */
export class EmbedAuthError extends Error {
  constructor(
    readonly code: EmbedAuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'EmbedAuthError';
  }
}

// Printable, bounded identifiers. The name allows any text except control
// characters (C0, C1: \p{Cc}), format characters (\p{Cf}: bidi controls,
// zero-width and other invisible characters, which could spoof how the name
// reads) and line or paragraph separators (\p{Zl}, \p{Zp}).
const SUBJECT = /^[\x21-\x7e]{1,256}$/;
const JTI = /^[\x21-\x7e]{1,128}$/;
/** As tenant key ids (`tenants.ts`). */
const KEY_ID = /^[\w.-]{1,64}$/;
const NAME = /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]{1,100}$/u;

const isSubject = (value: unknown): value is string => typeof value === 'string' && SUBJECT.test(value);
const isName = (value: unknown): value is string => typeof value === 'string' && NAME.test(value);

export interface SignerOptions {
  issuer: string;
  keys: EmbedKeySet;
  /** Seconds since the epoch; tests only. */
  now?: () => number;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Mints a token for an authenticated tenant. Rejects origins the tenant hasn't allow-listed. */
export async function mintEmbedToken(tenant: EmbedTenant, input: MintInput, { issuer, keys, now = nowSeconds }: SignerOptions): Promise<{ token: string; exp: number }> {
  if (!isSubject(input.sub)) throw new EmbedAuthError('invalid_request', 'sub must be 1-256 printable ASCII characters');
  if (input.name !== undefined && !isName(input.name)) throw new EmbedAuthError('invalid_request', 'name must be 1-100 characters, no control characters');
  if (!tenant.keys.some((key) => key.id === input.keyId)) throw new EmbedAuthError('invalid_request', 'keyId is not a key of the tenant');
  if (typeof input.origin !== 'string' || !tenant.allowedOrigins.includes(input.origin)) {
    throw new EmbedAuthError('origin_not_allowed', 'origin is not in the allow-list');
  }
  const iat = now();
  const exp = iat + EMBED_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ tenant: tenant.tenantId, tkid: input.keyId, origin: input.origin, ...(input.name === undefined ? {} : { name: input.name }) })
    .setProtectedHeader({ alg: EMBED_ALG, kid: keys.signing.kid, typ: EMBED_TOKEN_TYPE })
    .setIssuer(issuer)
    .setAudience(EMBED_AUDIENCE)
    .setSubject(input.sub)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .setJti(crypto.randomUUID())
    .sign(keys.signing.privateKey);
  return { token, exp };
}

export interface VerifierOptions {
  issuer: string;
  /** The published public keys (`EmbedKeySet.publicKeys`, or a fetched JWKS's `keys`). */
  publicKeys: EmbedKeySet['publicKeys'];
  now?: () => number;
}

/** A key resolver that requires a `kid` (no guessing among several keys). */
function keyResolver(publicKeys: VerifierOptions['publicKeys']): JWTVerifyGetKey {
  const local = createLocalJWKSet({ keys: publicKeys });
  return (header, token) => {
    if (typeof header.kid !== 'string') throw new EmbedAuthError('invalid_token', 'token has no kid');
    return local(header, token);
  };
}

/**
 * Verifies a token for a panel running on `expectedOrigin` for `tenant`:
 * signature (by `kid`), `typ`, `alg`, `iss`, `aud` (exactly), `iat`/`exp` (with clock
 * tolerance, and no longer-lived than we mint), `tenant`, and `origin`, which
 * must equal the panel's bound origin and still be allow-listed.
 */
export async function verifyEmbedToken(
  token: string,
  expected: { expectedOrigin: string; tenant: EmbedTenant },
  { issuer, publicKeys, now = nowSeconds }: VerifierOptions,
): Promise<EmbedClaims> {
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, keyResolver(publicKeys), {
      algorithms: [EMBED_ALG],
      typ: EMBED_TOKEN_TYPE,
      issuer,
      audience: EMBED_AUDIENCE,
      clockTolerance: EMBED_CLOCK_TOLERANCE_SECONDS,
      maxTokenAge: EMBED_TOKEN_TTL_SECONDS,
      requiredClaims: ['sub', 'iat', 'exp', 'jti', 'tenant', 'tkid', 'origin'],
      currentDate: new Date(now() * 1000),
    }));
  } catch (error) {
    if (error instanceof EmbedAuthError) throw error;
    const reason = error instanceof errors.JOSEError ? error.code : 'malformed';
    throw new EmbedAuthError('invalid_token', `token rejected (${reason})`);
  }
  const { aud, sub, tenant, tkid, origin, name, iat, exp, jti } = payload;
  // jose also accepts an array that contains the audience; we require exactly this one.
  if (aud !== EMBED_AUDIENCE) throw new EmbedAuthError('invalid_token', 'token audience is not exactly the panel');
  if (!isSubject(sub) || typeof jti !== 'string' || !JTI.test(jti) || typeof iat !== 'number' || typeof exp !== 'number' || exp - iat > EMBED_TOKEN_TTL_SECONDS) {
    throw new EmbedAuthError('invalid_token', 'token claims are malformed');
  }
  if (name !== undefined && !isName(name)) throw new EmbedAuthError('invalid_token', 'token name claim is malformed');
  if (tenant !== expected.tenant.tenantId) throw new EmbedAuthError('invalid_token', 'token is for another tenant');
  if (typeof tkid !== 'string' || !KEY_ID.test(tkid)) throw new EmbedAuthError('invalid_token', 'token key claim is malformed');
  if (!expected.tenant.keys.some((key) => key.id === tkid)) throw new EmbedAuthError('invalid_token', 'token was minted with a revoked key');
  if (origin !== expected.expectedOrigin) throw new EmbedAuthError('invalid_token', 'token is bound to another origin');
  if (!expected.tenant.allowedOrigins.includes(origin)) throw new EmbedAuthError('invalid_token', 'token origin is no longer allowed');
  return { iss: issuer, aud: EMBED_AUDIENCE, sub, tenant, tkid, origin, ...(name === undefined ? {} : { name }), iat, exp, jti };
}
