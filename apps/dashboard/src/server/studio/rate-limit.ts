/**
 * Token bucket per key (e.g. per tenant): `capacity` requests at once, refilled at
 * `refillPerSecond`. In memory, per server process: a cap on load, not a quota.
 */
export interface RateLimiterOptions {
  capacity: number;
  refillPerSecond: number;
  now?: () => number;
}

export function createRateLimiter({ capacity, refillPerSecond, now = Date.now }: RateLimiterOptions) {
  const buckets = new Map<string, { tokens: number; at: number }>();
  /** Takes one token for `key`; false when the bucket is empty. */
  return function take(key: string): boolean {
    const t = now();
    const bucket = buckets.get(key) ?? { tokens: capacity, at: t };
    bucket.tokens = Math.min(capacity, bucket.tokens + ((t - bucket.at) / 1000) * refillPerSecond);
    bucket.at = t;
    const allowed = bucket.tokens >= 1;
    if (allowed) bucket.tokens -= 1;
    buckets.set(key, bucket);
    return allowed;
  };
}
