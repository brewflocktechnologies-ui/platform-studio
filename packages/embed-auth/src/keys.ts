/**
 * Platform signing keys (Ed25519, JWS `alg: "Ed25519"`, RFC 9864's fully
 * specified successor of `EdDSA`).
 *
 * The platform signs with one current private key; verifiers use the public
 * JWKS (`/.well-known/embed-jwks.json`), selecting the key by `kid`. Rotation:
 *   1. publish the new public key as an `additional` key, for at least the
 *      JWKS cache lifetime, so every verifier knows it before it signs;
 *   2. sign with the new key, keeping the old public key as `additional`;
 *   3. drop the old key once every token it signed has expired
 *      (token lifetime + clock tolerance).
 */
import { exportJWK, generateKeyPair, importJWK, type CryptoKey, type JWK } from 'jose';

export const EMBED_ALG = 'Ed25519';

export interface EmbedSigningKey {
  kid: string;
  privateKey: CryptoKey;
}

/** A public JWK as published in the JWKS. */
export type EmbedPublicJwk = JWK & { kid: string; kty: 'OKP'; crv: 'Ed25519'; x: string };

export interface EmbedKeySet {
  signing: EmbedSigningKey;
  /** Public keys verifiers accept: the signing key's first, then the additional (next or previous) keys. */
  publicKeys: EmbedPublicJwk[];
}

const KID = /^[\w.-]{1,64}$/;
/** Key ids of committed test keys start with this; they are refused when `NODE_ENV` is `production`. */
export const TEST_ONLY_KID_PREFIX = 'test-only-';

function assertKid(kid: unknown): asserts kid is string {
  if (typeof kid !== 'string' || !KID.test(kid)) throw new Error(`[embed-auth] invalid key id "${String(kid)}"`);
  if (kid.startsWith(TEST_ONLY_KID_PREFIX) && globalThis.process?.env?.NODE_ENV === 'production') {
    throw new Error(`[embed-auth] refusing test-only key "${kid}" in production`);
  }
}

function toPublicJwk(jwk: JWK, kid: string): EmbedPublicJwk {
  if (jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519' || typeof jwk.x !== 'string') throw new Error(`[embed-auth] key "${kid}" is not an Ed25519 JWK`);
  return { kty: 'OKP', crv: 'Ed25519', x: jwk.x, kid, alg: EMBED_ALG, use: 'sig' };
}

/** A new signing key and its private JWK (store the JWK in a secret manager, never in the repo). */
export async function generateEmbedSigningKey(kid: string): Promise<{ privateJwk: JWK & { kid: string } }> {
  assertKid(kid);
  const { privateKey } = await generateKeyPair(EMBED_ALG, { extractable: true });
  return { privateJwk: { ...(await exportJWK(privateKey)), kid, alg: EMBED_ALG } };
}

/**
 * Builds the key set from the current private JWK (with its `kid`) and the
 * public JWKs of the other keys that must verify (the next key before it
 * signs, previous keys until their tokens expire).
 */
export async function createEmbedKeySet(current: JWK, additional: JWK[] = []): Promise<EmbedKeySet> {
  assertKid(current.kid);
  if (typeof current.d !== 'string') throw new Error('[embed-auth] the signing key must be a private JWK');
  const signingPublic = toPublicJwk(current, current.kid);
  const privateKey = (await importJWK({ ...current, alg: EMBED_ALG }, EMBED_ALG)) as CryptoKey;
  const publicKeys = [signingPublic];
  for (const jwk of additional) {
    assertKid(jwk.kid);
    if (publicKeys.some((k) => k.kid === jwk.kid)) throw new Error(`[embed-auth] duplicate key id "${jwk.kid}"`);
    publicKeys.push(toPublicJwk(jwk, jwk.kid)); // drops `d` if a private JWK was passed
  }
  return { signing: { kid: current.kid, privateKey }, publicKeys };
}

/** The JWKS document: public keys only. */
export const embedJwks = (keys: Pick<EmbedKeySet, 'publicKeys'>): { keys: EmbedPublicJwk[] } => ({ keys: keys.publicKeys });
