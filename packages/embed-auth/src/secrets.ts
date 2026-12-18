/**
 * Tenant secrets: how a tenant's backend authenticates to the token endpoint.
 *
 * A secret is 32 random bytes (base64url), sent as `Authorization: Bearer`
 * over TLS, server to server. We store only its SHA-256: secrets are
 * high-entropy, so a fast hash is enough (no password KDF needed), and a
 * leaked registry holds nothing usable. Comparison hashes the presented secret
 * and compares fixed-length digests with `timingSafeEqual`, against every
 * active key without stopping early.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { EmbedTenant, TenantKey } from './tenants';

const digest = (secret: string): Buffer => createHash('sha256').update(secret, 'utf8').digest();

export function hashTenantSecret(secret: string): string {
  return digest(secret).toString('base64url');
}

/** A new random tenant secret. Show it to the tenant once; store only `hashTenantSecret(secret)`. */
export function generateTenantSecret(): string {
  return randomBytes(32).toString('base64url');
}

/** Compared against for an unknown tenant, so the response time doesn't say whether a tenant exists. */
const DUMMY_KEYS: TenantKey[] = [{ id: 'dummy', sha256: hashTenantSecret('dummy') }];

/**
 * The tenant key the secret belongs to, or undefined. Constant time in the
 * secret's content; an unknown tenant (undefined) does the same work and fails.
 */
export function matchTenantSecret(tenant: EmbedTenant | undefined, secret: string): TenantKey | undefined {
  const presented = digest(secret);
  let match: TenantKey | undefined;
  for (const key of tenant?.keys ?? DUMMY_KEYS) {
    const stored = Buffer.from(key.sha256, 'base64url');
    // Both are 32 bytes for a valid registry; a malformed entry never matches.
    const equal = stored.length === presented.length && timingSafeEqual(stored, presented);
    if (equal && !match) match = key;
  }
  return tenant ? match : undefined;
}
