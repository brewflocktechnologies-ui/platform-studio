import { describe, expect, it, vi } from 'vitest';
import { createPublishedResolver } from '../src/server/published';

/** A store whose `getCurrent` answers from a mutable table (a string version, undefined, or an Error to throw). */
function fakeStore(table: Record<string, string | undefined | Error>) {
  const getCurrent = vi.fn(async (id: string) => {
    const entry = table[id];
    if (entry instanceof Error) throw entry;
    return entry;
  });
  return { getCurrent };
}

function setup(table: Record<string, string | undefined | Error>) {
  let clock = 0;
  const log = vi.fn();
  const store = fakeStore(table);
  const resolve = createPublishedResolver(store, { fallbackId: 'default', ttlMs: 60_000, missTtlMs: 5_000, now: () => clock, log });
  return { resolve, store, log, advance: (ms: number) => (clock += ms) };
}

describe('createPublishedResolver', () => {
  it('serves the current version and caches it for the TTL', async () => {
    const { resolve, store, advance } = setup({ acme: '1.0.0' });
    expect(await resolve('acme')).toEqual({ systemId: 'acme', version: '1.0.0' });
    await resolve('acme');
    expect(store.getCurrent).toHaveBeenCalledTimes(1);
    advance(60_001);
    await resolve('acme');
    expect(store.getCurrent).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight lookup per id', async () => {
    const { resolve, store } = setup({ acme: '1.0.0' });
    await Promise.all([resolve('acme'), resolve('acme'), resolve('acme')]);
    expect(store.getCurrent).toHaveBeenCalledTimes(1);
  });

  it('keeps serving the last-known-good version when the pointer breaks, and logs it', async () => {
    const table: Record<string, string | undefined | Error> = { acme: '1.0.0' };
    const { resolve, log, advance } = setup(table);
    await resolve('acme');
    table.acme = new SyntaxError('Unexpected token in JSON');
    advance(60_001);
    expect(await resolve('acme')).toEqual({ systemId: 'acme', version: '1.0.0' });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('last-known-good 1.0.0'), expect.any(SyntaxError));
  });

  it('rejects a corrupt version string like a missing pointer', async () => {
    const { resolve } = setup({ acme: '../../etc', default: '2.0.0' });
    expect(await resolve('acme')).toEqual({ systemId: 'default', version: '2.0.0' });
  });

  it('falls back to the default system when a system never had a version', async () => {
    const { resolve, log } = setup({ acme: undefined, default: '2.0.0' });
    expect(await resolve('acme')).toEqual({ systemId: 'default', version: '2.0.0' });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('rendering "default" instead of "acme"'));
  });

  it('remembers a miss briefly instead of hitting the store on every request', async () => {
    const { resolve, store, advance } = setup({ acme: new Error('ENOENT'), default: '2.0.0' });
    await resolve('acme');
    await resolve('acme');
    expect(store.getCurrent.mock.calls.filter(([id]) => id === 'acme')).toHaveLength(1);
    advance(5_001);
    await resolve('acme');
    expect(store.getCurrent.mock.calls.filter(([id]) => id === 'acme')).toHaveLength(2);
  });

  it('invalidate makes the next request read the pointer again (publish or rollback in this process)', async () => {
    const table: Record<string, string | undefined | Error> = { acme: '1.0.0' };
    const { resolve, store } = setup(table);
    await resolve('acme');
    table.acme = '1.1.0';
    expect(await resolve('acme')).toEqual({ systemId: 'acme', version: '1.0.0' });
    resolve.invalidate('acme');
    expect(await resolve('acme')).toEqual({ systemId: 'acme', version: '1.1.0' });
    expect(store.getCurrent).toHaveBeenCalledTimes(2);
  });

  it('a lookup that started before invalidate does not cache its stale answer', async () => {
    let release!: (v: string) => void;
    const getCurrent = vi.fn((): Promise<string> => new Promise((r) => (release = r)));
    const resolve = createPublishedResolver({ getCurrent }, { fallbackId: 'default', ttlMs: 60_000, missTtlMs: 5_000, log: vi.fn() });
    const stale = resolve('acme');
    await vi.waitFor(() => expect(getCurrent).toHaveBeenCalled());
    resolve.invalidate('acme');
    release('1.0.0');
    await stale;
    getCurrent.mockResolvedValueOnce('1.1.0');
    expect(await resolve('acme')).toEqual({ systemId: 'acme', version: '1.1.0' });
  });

  it('a changed pointer stamp (another worker or process moved current) is seen before the TTL', async () => {
    const table: Record<string, string | undefined | Error> = { acme: '1.0.0' };
    let stamp = 'mtime-1';
    const store = fakeStore(table);
    const resolve = createPublishedResolver(store, { fallbackId: 'default', ttlMs: 60_000, missTtlMs: 5_000, stamp: async () => stamp, log: vi.fn() });
    await resolve('acme');
    await resolve('acme');
    expect(store.getCurrent).toHaveBeenCalledTimes(1);
    table.acme = '1.1.0';
    stamp = 'mtime-2';
    expect(await resolve('acme')).toEqual({ systemId: 'acme', version: '1.1.0' });
    expect(store.getCurrent).toHaveBeenCalledTimes(2);
  });

  it('throws only when the fallback is unavailable too', async () => {
    const { resolve } = setup({ acme: undefined, default: undefined });
    await expect(resolve('acme')).rejects.toThrow(/No published version/);
  });
});
