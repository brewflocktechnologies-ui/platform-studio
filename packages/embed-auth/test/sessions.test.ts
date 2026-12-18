import { describe, expect, it } from 'vitest';
import { InMemoryEmbedSessionStore, InMemoryReplayGuard, ReplayGuardFullError } from '../src';

describe('InMemoryReplayGuard', () => {
  it('accepts a jti once until it expires', async () => {
    let now = 1000;
    const guard = new InMemoryReplayGuard({ now: () => now });
    expect(await guard.consume('a', 1100)).toBe(true);
    expect(await guard.consume('a', 1100)).toBe(false);
    expect(await guard.consume('b', 1100)).toBe(true);
    now = 1100; // expired tokens can't be presented anyway; their ids are forgotten
    expect(await guard.consume('a', 1200)).toBe(true);
  });

  it('stays bounded: expired ids make room, unexpired ones are never forgotten', async () => {
    let now = 1000;
    const guard = new InMemoryReplayGuard({ maxEntries: 2, now: () => now });
    await guard.consume('late', 2000); // inserted first, expires last
    await guard.consume('early', 1050);
    await expect(guard.consume('c', 2000)).rejects.toBeInstanceOf(ReplayGuardFullError);
    now = 1050; // 'early' expired, even though it isn't first in insertion order
    expect(await guard.consume('c', 2000)).toBe(true);
    expect(await guard.consume('late', 2000)).toBe(false);
  });
});

describe('InMemoryEmbedSessionStore', () => {
  it('creates opaque random ids and returns live sessions only', async () => {
    let now = 1000;
    const store = new InMemoryEmbedSessionStore({ now: () => now });
    const record = { tenant: 'acme', tenantKeyId: 'acme-1', sub: 'u1', origin: 'https://shop.test', exp: 1900 };
    const id = await store.create(record);
    expect(id).toMatch(/^[\w-]{43}$/);
    expect(await store.create(record)).not.toBe(id);
    expect(await store.get(id)).toEqual(record);
    now = 1900;
    expect(await store.get(id)).toBeUndefined();
  });

  it('stays bounded', async () => {
    const store = new InMemoryEmbedSessionStore({ maxEntries: 2, now: () => 0 });
    const record = { tenant: 'acme', tenantKeyId: 'acme-1', sub: 'u1', origin: 'https://shop.test', exp: 100 };
    const first = await store.create(record);
    await store.create(record);
    const third = await store.create(record);
    expect(await store.get(first)).toBeUndefined();
    expect(await store.get(third)).toEqual(record);
  });
});
