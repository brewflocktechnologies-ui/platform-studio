import { decodeJwt, decodeProtectedHeader, SignJWT, type JWTPayload } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import {
  createEmbedKeySet,
  EMBED_ALG,
  EMBED_AUDIENCE,
  EMBED_CLOCK_TOLERANCE_SECONDS,
  EMBED_TOKEN_TTL_SECONDS,
  EMBED_TOKEN_TYPE,
  embedJwks,
  EmbedAuthError,
  mintEmbedToken,
  verifyEmbedToken,
  type EmbedKeySet,
} from '../src';
import { acme, globex, HOST, ISSUER, keySet, OTHER_ALLOWED } from './fixtures';

const T0 = 1_800_000_000;
const at = (seconds: number) => () => seconds;

const mint = (keys: EmbedKeySet, input: Partial<{ sub: string; origin: string; name: string }> = {}, now = T0) =>
  mintEmbedToken(acme, { sub: 'user-1', origin: HOST, keyId: 'acme-1', ...input }, { issuer: ISSUER, keys, now: at(now) });

const verify = (token: string, keys: Pick<EmbedKeySet, 'publicKeys'>, { origin = HOST, tenant = acme, now = T0 + 1 } = {}) =>
  verifyEmbedToken(token, { expectedOrigin: origin, tenant }, { issuer: ISSUER, publicKeys: keys.publicKeys, now: at(now) });

async function rejection(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(EmbedAuthError);
  return (error as EmbedAuthError).code;
}

/** Signs arbitrary claims and header with a key set's signing key (a compromised-or-buggy minter). */
function forge(keys: EmbedKeySet, claims: JWTPayload, header: Record<string, unknown> = {}) {
  return new SignJWT(claims).setProtectedHeader({ alg: EMBED_ALG, kid: keys.signing.kid, typ: EMBED_TOKEN_TYPE, ...header }).sign(keys.signing.privateKey);
}

const validClaims = (): JWTPayload => ({
  iss: ISSUER,
  aud: EMBED_AUDIENCE,
  sub: 'user-1',
  tenant: 'acme',
  tkid: 'acme-1',
  origin: HOST,
  iat: T0,
  exp: T0 + EMBED_TOKEN_TTL_SECONDS,
  jti: 'j-1',
});

describe('mintEmbedToken', () => {
  it('signs the documented claims with kid and an explicit typ', async () => {
    const { keys } = await keySet('k1');
    const { token, exp } = await mint(keys, { name: 'Ada Lovelace' });
    expect(decodeProtectedHeader(token)).toEqual({ alg: 'Ed25519', kid: 'k1', typ: 'ds-embed+jwt' });
    const claims = decodeJwt(token);
    expect(claims).toEqual({
      iss: ISSUER,
      aud: 'embed-panel',
      sub: 'user-1',
      tenant: 'acme',
      tkid: 'acme-1',
      origin: HOST,
      name: 'Ada Lovelace',
      iat: T0,
      exp: T0 + 15 * 60,
      jti: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(exp).toBe(claims.exp);
    expect(decodeJwt((await mint(keys)).token).jti).not.toBe(claims.jti);
  });

  it('records the minting tenant key; a key the tenant does not have cannot mint; revoking it revokes the token', async () => {
    const { keys } = await keySet('k1');
    const { token } = await mint(keys);
    expect(decodeJwt(token).tkid).toBe('acme-1');
    expect(await rejection(mint(keys, { keyId: 'globex-1' } as never))).toBe('invalid_request');
    const rotated = { ...acme, keys: [{ id: 'acme-2', sha256: acme.keys[0].sha256 }] };
    expect(await rejection(verify(token, keys, { tenant: rotated }))).toBe('invalid_token');
  });

  it.each([
    ['an origin that is not allow-listed', { origin: 'https://evil.test' }, 'origin_not_allowed'],
    ['an allow-listed origin with a trailing slash', { origin: `${HOST}/` }, 'origin_not_allowed'],
    ['another scheme of an allowed host', { origin: HOST.replace('https:', 'http:') }, 'origin_not_allowed'],
    ['an empty sub', { sub: '' }, 'invalid_request'],
    ['a sub with whitespace', { sub: 'user 1' }, 'invalid_request'],
    ['an overlong sub', { sub: 'x'.repeat(257) }, 'invalid_request'],
    ['a name with a control character', { name: 'Ada\nLovelace' }, 'invalid_request'],
    ['a name with a C1 control', { name: `Ada${String.fromCharCode(0x85)}` }, 'invalid_request'],
    ['a name with a bidi override', { name: `Ada${String.fromCharCode(0x202e)}ecalevoL` }, 'invalid_request'],
    ['a name with a bidi isolate', { name: `Ada${String.fromCharCode(0x2066)}x` }, 'invalid_request'],
    ['a name with a zero-width space', { name: `Ad${String.fromCharCode(0x200b)}a` }, 'invalid_request'],
    ['a name with a zero-width joiner', { name: `Ad${String.fromCharCode(0x200d)}a` }, 'invalid_request'],
    ['a name with a byte-order mark', { name: `${String.fromCharCode(0xfeff)}Ada` }, 'invalid_request'],
    ['a name with a line separator', { name: `Ada${String.fromCharCode(0x2028)}x` }, 'invalid_request'],
    ['an overlong name', { name: 'n'.repeat(101) }, 'invalid_request'],
  ])('rejects %s', async (_case, input, code) => {
    const { keys } = await keySet();
    expect(await rejection(mint(keys, input))).toBe(code);
  });
});

describe('verifyEmbedToken', () => {
  it('returns the claims of a valid token', async () => {
    const { keys } = await keySet();
    const { token } = await mint(keys, { name: 'Ada' });
    expect(await verify(token, keys)).toMatchObject({ sub: 'user-1', tenant: 'acme', origin: HOST, name: 'Ada', exp: T0 + EMBED_TOKEN_TTL_SECONDS });
  });

  it('accepts expiry within the clock tolerance, and rejects it after', async () => {
    const { keys } = await keySet();
    const { token, exp } = await mint(keys);
    await expect(verify(token, keys, { now: exp + EMBED_CLOCK_TOLERANCE_SECONDS - 1 })).resolves.toBeTruthy();
    expect(await rejection(verify(token, keys, { now: exp + EMBED_CLOCK_TOLERANCE_SECONDS + 1 }))).toBe('invalid_token');
  });

  it('rejects a token issued in the future (beyond the tolerance)', async () => {
    const { keys } = await keySet();
    const { token } = await mint(keys, {}, T0 + 120);
    expect(await rejection(verify(token, keys, { now: T0 }))).toBe('invalid_token');
  });

  it('rejects a token bound to another (also allowed) origin', async () => {
    const { keys } = await keySet();
    const { token } = await mint(keys, { origin: OTHER_ALLOWED });
    expect(await rejection(verify(token, keys, { origin: HOST }))).toBe('invalid_token');
  });

  it('rejects a token for another tenant', async () => {
    const { keys } = await keySet();
    const { token } = await mint(keys);
    expect(await rejection(verify(token, keys, { tenant: globex }))).toBe('invalid_token');
  });

  it('rejects a token whose origin was removed from the allow-list after minting', async () => {
    const { keys } = await keySet();
    const { token } = await mint(keys);
    const narrowed = { ...acme, allowedOrigins: [OTHER_ALLOWED] };
    expect(await rejection(verify(token, keys, { tenant: narrowed }))).toBe('invalid_token');
  });

  it('rejects a tampered signature or payload', async () => {
    const { keys } = await keySet();
    const { token } = await mint(keys);
    const [header, payload, signature] = token.split('.');
    const flipped = signature.slice(0, 10) + (signature[10] === 'A' ? 'B' : 'A') + signature.slice(11);
    expect(await rejection(verify(`${header}.${payload}.${flipped}`, keys))).toBe('invalid_token');
    const forgedPayload = Buffer.from(JSON.stringify({ ...decodeJwt(token), sub: 'admin' })).toString('base64url');
    expect(await rejection(verify(`${header}.${forgedPayload}.${signature}`, keys))).toBe('invalid_token');
  });

  it('rejects a token signed by a key that is not published', async () => {
    const { keys } = await keySet('k1');
    const { keys: stranger } = await keySet('k1'); // same kid, different key
    const { token } = await mint(stranger);
    expect(await rejection(verify(token, keys))).toBe('invalid_token');
  });

  it('never puts caller input in error messages (they go to server logs)', async () => {
    const { keys } = await keySet();
    const error = (await mint(keys, { origin: 'https://attacker.test' }).catch((e: unknown) => e)) as Error;
    expect(error.message).not.toContain('attacker');
  });

  it('accepts names in any script, with spaces and punctuation', async () => {
    const { keys } = await keySet();
    for (const name of ['Ada Lovelace', 'José Müller-Lüdenscheidt', '山田 太郎', 'محمد علي', "O'Brien (Support)"]) {
      await expect(mint(keys, { name })).resolves.toBeTruthy();
    }
  });

  it.each([
    ['wrong audience', { aud: 'dashboard' }, {}],
    ['an array audience that contains the panel', { aud: [EMBED_AUDIENCE, 'dashboard'] }, {}],
    ['an array audience of just the panel', { aud: [EMBED_AUDIENCE] }, {}],
    ['alg EdDSA (same key, not the alg we sign with)', {}, { alg: 'EdDSA' }],
    ['an overlong jti', { jti: 'j'.repeat(129) }, {}],
    ['iat in the future', { iat: T0 + 120 }, {}],
    ['wrong issuer', { iss: 'https://evil.test' }, {}],
    ['no typ', {}, { typ: undefined }],
    ['a generic typ', {}, { typ: 'JWT' }],
    ['no kid', {}, { kid: undefined }],
    ['an unknown kid', {}, { kid: 'k9' }],
    ['a lifetime longer than we mint', { exp: T0 + EMBED_TOKEN_TTL_SECONDS + 60 }, {}],
    ['no jti', { jti: undefined }, {}],
    ['no origin claim', { origin: undefined }, {}],
    ['no tenant key claim', { tkid: undefined }, {}],
    ['a malformed tenant key claim', { tkid: 'acme 1' }, {}],
    ['a tenant key the tenant does not have (revoked)', { tkid: 'acme-0' }, {}],
    ['a non-string tenant', { tenant: ['acme'] }, {}],
  ])('rejects %s', async (_case, claims, header) => {
    const { keys } = await keySet('k1');
    const token = await forge(keys, { ...validClaims(), ...claims }, header);
    expect(await rejection(verify(token, keys))).toBe('invalid_token');
  });

  it('rejects unsigned and HMAC tokens', async () => {
    const { keys } = await keySet();
    const body = Buffer.from(JSON.stringify(validClaims())).toString('base64url');
    const none = `${Buffer.from(JSON.stringify({ alg: 'none', typ: EMBED_TOKEN_TYPE, kid: 'k1' })).toString('base64url')}.${body}.`;
    expect(await rejection(verify(none, keys))).toBe('invalid_token');
    // HS256 keyed with the public key bytes (the classic alg-confusion attack).
    const hmac = await new SignJWT(validClaims())
      .setProtectedHeader({ alg: 'HS256', kid: 'k1', typ: EMBED_TOKEN_TYPE })
      .sign(new TextEncoder().encode(keys.publicKeys[0].x));
    expect(await rejection(verify(hmac, keys))).toBe('invalid_token');
    expect(await rejection(verify('not-a-jwt', keys))).toBe('invalid_token');
  });
});

describe('key rotation (kid)', () => {
  it('publishes public keys only, each with its kid', async () => {
    const { privateJwk: previous } = await keySet('k1');
    const { keys } = await keySet('k2', [previous]);
    const jwks = embedJwks(keys);
    expect(jwks.keys.map((k) => k.kid)).toEqual(['k2', 'k1']);
    for (const key of jwks.keys) {
      expect(key).toEqual({ kty: 'OKP', crv: 'Ed25519', x: expect.any(String), kid: key.kid, alg: 'Ed25519', use: 'sig' });
    }
    expect(JSON.stringify(jwks)).not.toMatch(/"d"/);
  });

  it('verifies tokens of the previous key while it is published, and not after', async () => {
    const { privateJwk: oldJwk, keys: oldKeys } = await keySet('k1');
    const oldToken = (await mint(oldKeys)).token;

    const rotated = await createEmbedKeySet((await keySet('k2')).privateJwk, [oldJwk]);
    const newToken = (await mint(rotated)).token;
    expect(decodeProtectedHeader(newToken).kid).toBe('k2');
    await expect(verify(oldToken, rotated)).resolves.toBeTruthy();
    await expect(verify(newToken, rotated)).resolves.toBeTruthy();
    // Before the switch, verifiers that already have the next key accept both too.
    const announced = await createEmbedKeySet(oldJwk, [rotated.publicKeys[0]]);
    await expect(verify(newToken, announced)).resolves.toBeTruthy();

    const dropped = { publicKeys: rotated.publicKeys.filter((k) => k.kid !== 'k1') };
    expect(await rejection(verify(oldToken, dropped))).toBe('invalid_token');
    await expect(verify(newToken, dropped)).resolves.toBeTruthy();
  });

  it('refuses test-only keys when NODE_ENV is production', async () => {
    const { privateJwk } = await keySet('test-only-fixture');
    await expect(createEmbedKeySet(privateJwk)).resolves.toBeTruthy();
    vi.stubEnv('NODE_ENV', 'production');
    try {
      await expect(createEmbedKeySet(privateJwk)).rejects.toThrow(/test-only key/);
      const { privateJwk: real } = await keySet('k1');
      await expect(createEmbedKeySet(real, [{ ...privateJwk, kid: 'test-only-old' }])).rejects.toThrow(/test-only key/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('refuses duplicate kids, public-only signing keys and non-Ed25519 keys', async () => {
    const { privateJwk } = await keySet('k1');
    await expect(createEmbedKeySet(privateJwk, [privateJwk])).rejects.toThrow(/duplicate key id/);
    const { d: _d, ...publicOnly } = privateJwk;
    await expect(createEmbedKeySet(publicOnly)).rejects.toThrow(/private JWK/);
    await expect(createEmbedKeySet({ ...privateJwk, kid: 'bad kid' })).rejects.toThrow(/invalid key id/);
    await expect(createEmbedKeySet(privateJwk, [{ kty: 'EC', crv: 'P-256', x: 'a', y: 'b', kid: 'ec' }])).rejects.toThrow(/not an Ed25519/);
  });
});
