import * as crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateTenantSecret, hashTenantSecret, matchTenantSecret } from '../src';
import { acme } from './fixtures';

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

const rotating = {
  ...acme,
  keys: [
    { id: 'old', sha256: hashTenantSecret('old-secret') },
    { id: 'new', sha256: hashTenantSecret('new-secret') },
  ],
};

afterEach(() => vi.mocked(crypto.timingSafeEqual).mockClear());

describe('tenant secrets', () => {
  it('stores a base64url SHA-256, never the secret', () => {
    const secret = generateTenantSecret();
    expect(secret).toMatch(/^[\w-]{43}$/);
    expect(generateTenantSecret()).not.toBe(secret);
    const hash = hashTenantSecret(secret);
    expect(hash).toMatch(/^[\w-]{43}$/);
    expect(hash).not.toContain(secret);
    expect(hashTenantSecret(secret)).toBe(hash);
  });

  it('matches any active key, so a tenant can rotate without downtime', () => {
    expect(matchTenantSecret(rotating, 'old-secret')?.id).toBe('old');
    expect(matchTenantSecret(rotating, 'new-secret')?.id).toBe('new');
  });

  it.each([
    ['a wrong secret', 'wrong-secret'],
    ['a prefix of the secret', 'new-'],
    ['the stored hash itself', hashTenantSecret('new-secret')],
    ['an empty secret', ''],
  ])('rejects %s', (_case, secret) => {
    expect(matchTenantSecret(rotating, secret)).toBeUndefined();
  });

  it('compares fixed-length digests in constant time, against every key, without stopping at a match', () => {
    const compare = vi.mocked(crypto.timingSafeEqual);
    for (const secret of ['old-secret', 'new-secret', 'wrong', 'x'.repeat(500)]) {
      compare.mockClear();
      matchTenantSecret(rotating, secret);
      expect(compare).toHaveBeenCalledTimes(rotating.keys.length);
      for (const [a, b] of compare.mock.calls) {
        expect(a as Buffer).toHaveLength(32);
        expect(b as Buffer).toHaveLength(32);
      }
    }
  });

  it('does the same comparison work for an unknown tenant, and never matches', () => {
    const compare = vi.mocked(crypto.timingSafeEqual);
    compare.mockClear();
    expect(matchTenantSecret(undefined, 'dummy')).toBeUndefined(); // not even the dummy key's own secret
    expect(compare).toHaveBeenCalledTimes(1);
    expect(compare.mock.calls[0][0] as Buffer).toHaveLength(32);
  });

  it('never matches a malformed stored key', () => {
    expect(matchTenantSecret({ ...acme, keys: [{ id: 'short', sha256: 'AAAA' }] }, 'anything')).toBeUndefined();
  });
});
