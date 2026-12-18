/**
 * In-memory token bucket per key (client address, tenant key). Single process
 * only: a multi-instance deployment needs a shared store (or the edge's
 * limiter) behind the same interface.
 */
export interface RateLimiter {
  /** Takes one token for `key`; false when the bucket is empty. */
  take(key: string): boolean;
  /** Whether `key` has a token left, without taking it. */
  check(key: string): boolean;
}

export interface TokenBucketOptions {
  /** Burst size. */
  capacity: number;
  refillPerSecond: number;
  /** Milliseconds; tests only. */
  now?: () => number;
  /** Bound on tracked keys; the least recently used is dropped first. */
  maxKeys?: number;
}

interface Bucket {
  tokens: number;
  updated: number;
}

export class TokenBucketLimiter implements RateLimiter {
  /** Map order is recency order: every access moves a key to the end, so the first key is the least recently used. */
  readonly #buckets = new Map<string, Bucket>();
  readonly #capacity: number;
  readonly #refillPerMs: number;
  readonly #now: () => number;
  readonly #maxKeys: number;

  constructor({ capacity, refillPerSecond, now = Date.now, maxKeys = 10_000 }: TokenBucketOptions) {
    // NaN fails every comparison, so it is rejected explicitly.
    if (Number.isNaN(capacity) || capacity < 1 || Number.isNaN(refillPerSecond) || refillPerSecond <= 0 || Number.isNaN(maxKeys) || maxKeys < 1) {
      throw new Error('[embed-auth] the rate limit needs capacity >= 1, refillPerSecond > 0 and maxKeys >= 1');
    }
    this.#capacity = capacity;
    this.#refillPerMs = refillPerSecond / 1000;
    this.#now = now;
    this.#maxKeys = maxKeys;
  }

  take(key: string): boolean {
    const bucket = this.#refill(key);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  check(key: string): boolean {
    return this.#refill(key).tokens >= 1;
  }

  /** The key's bucket, refilled to now and moved to the most recently used position. O(1). */
  #refill(key: string): Bucket {
    const now = this.#now();
    const bucket = this.#buckets.get(key) ?? { tokens: this.#capacity, updated: now };
    bucket.tokens = Math.min(this.#capacity, bucket.tokens + (now - bucket.updated) * this.#refillPerMs);
    bucket.updated = now;
    this.#buckets.delete(key);
    this.#buckets.set(key, bucket);
    if (this.#buckets.size > this.#maxKeys) this.#buckets.delete(this.#buckets.keys().next().value!);
    return bucket;
  }
}
