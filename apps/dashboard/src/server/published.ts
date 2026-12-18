import { assertValidVersion, type DesignSystemStore } from '@brewflocktechnologies-ui/design-tokens';

export interface PublishedSystem {
  /** The design system to render: the requested one, or the fallback when it has no usable version. */
  systemId: string;
  version: string;
}

export interface PublishedResolverOptions {
  /** Rendered when a system has no usable version and never had one (e.g. `default`). */
  fallbackId: string;
  /** Upper bound on how long a resolved pointer is trusted (the CDN's `current.json` TTL). */
  ttlMs: number;
  /**
   * A cheap fingerprint of a system's pointer (e.g. `current.json`'s inode, mtime and size),
   * checked on every read, so a publish or rollback by another worker or process is seen at once.
   */
  stamp?: (systemId: string) => Promise<string | undefined>;
  /** How long a failed lookup is remembered before the store is asked again. */
  missTtlMs: number;
  now?: () => number;
  log?: (message: string, error?: unknown) => void;
}

export interface PublishedResolver {
  (systemId: string): Promise<PublishedSystem>;
  /** Forget the cached pointer of `systemId` (after this process published or rolled back), so the next request reads it. */
  invalidate(systemId: string): void;
}

/**
 * Resolves which version of a design system to render, from the store's
 * `current.json` pointer, without ever taking the page down:
 *  - pointers are cached for at most `ttlMs`, revalidated by `stamp` on every read,
 *    and concurrent lookups share one request;
 *  - a missing or corrupt pointer is logged and remembered for `missTtlMs`; the
 *    system's last-known-good version is served meanwhile;
 *  - with no last-known-good version, the `fallbackId` system is served instead.
 * Throws only when the fallback itself is unavailable.
 */
export function createPublishedResolver(
  store: Pick<DesignSystemStore, 'getCurrent'>,
  { fallbackId, ttlMs, missTtlMs, stamp, now = Date.now, log = console.error }: PublishedResolverOptions,
): PublishedResolver {
  const fresh = new Map<string, { version: string; expires: number; stamp?: string }>();
  const lastGood = new Map<string, string>();
  const missUntil = new Map<string, number>();
  const inFlight = new Map<string, Promise<string | undefined>>();
  /** Bumped by `invalidate`: a lookup that started before it must not cache its (stale) answer. */
  const generations = new Map<string, number>();

  const readStamp = async (id: string) => (stamp ? stamp(id).catch(() => undefined) : undefined);

  async function load(id: string, pointer: string | undefined): Promise<string | undefined> {
    const generation = generations.get(id) ?? 0;
    const current = () => (generations.get(id) ?? 0) === generation;
    try {
      const version = await store.getCurrent(id);
      if (!version) throw new Error('current.json is missing');
      assertValidVersion(version);
      if (current()) {
        fresh.set(id, { version, expires: now() + ttlMs, ...(pointer === undefined ? {} : { stamp: pointer }) });
        lastGood.set(id, version);
        missUntil.delete(id);
      }
      return version;
    } catch (error) {
      if (current()) missUntil.set(id, now() + missTtlMs);
      const good = lastGood.get(id);
      const served = good ? `serving last-known-good ${good}` : 'no last-known-good version';
      log(`[ds] cannot read the current version of "${id}"; ${served}`, error);
      return good;
    }
  }

  async function version(id: string): Promise<string | undefined> {
    const pointer = await readStamp(id);
    const hit = fresh.get(id);
    if (hit && hit.stamp !== pointer) {
      // The pointer changed under us (another worker published or rolled back).
      fresh.delete(id);
      missUntil.delete(id);
    } else if (hit && hit.expires > now()) return hit.version;
    if ((missUntil.get(id) ?? 0) > now()) return lastGood.get(id);
    let pending = inFlight.get(id);
    if (!pending) {
      pending = load(id, pointer).finally(() => inFlight.delete(id));
      inFlight.set(id, pending);
    }
    return pending;
  }

  const resolve = async (systemId: string): Promise<PublishedSystem> => {
    const own = await version(systemId);
    if (own) return { systemId, version: own };
    if (systemId !== fallbackId) {
      const fallback = await version(fallbackId);
      if (fallback) {
        log(`[ds] rendering "${fallbackId}" instead of "${systemId}"`);
        return { systemId: fallbackId, version: fallback };
      }
    }
    throw new Error(`No published version of "${systemId}" or the fallback "${fallbackId}"`);
  };

  return Object.assign(resolve, {
    invalidate(systemId: string) {
      generations.set(systemId, (generations.get(systemId) ?? 0) + 1);
      fresh.delete(systemId);
      missUntil.delete(systemId);
      inFlight.delete(systemId);
    },
  });
}
