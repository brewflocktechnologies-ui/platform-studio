import { describe, expect, it } from 'vitest';
import { TokenBucketLimiter } from '../src';

describe('TokenBucketLimiter', () => {
  it('allows a burst up to capacity, then refills over time, per key', () => {
    let now = 0;
    const limiter = new TokenBucketLimiter({ capacity: 3, refillPerSecond: 2, now: () => now });
    expect([1, 2, 3, 4].map(() => limiter.take('a'))).toEqual([true, true, true, false]);
    expect(limiter.take('b')).toBe(true); // separate bucket
    now = 499;
    expect(limiter.take('a')).toBe(false);
    now = 500; // one token after 0.5 s at 2/s
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('a')).toBe(false);
    now = 60_000; // never above capacity
    expect([1, 2, 3, 4].map(() => limiter.take('a'))).toEqual([true, true, true, false]);
  });

  it('check does not take a token', () => {
    const limiter = new TokenBucketLimiter({ capacity: 1, refillPerSecond: 0.001, now: () => 0 });
    expect(limiter.check('a')).toBe(true);
    expect(limiter.check('a')).toBe(true);
    expect(limiter.take('a')).toBe(true);
    expect(limiter.check('a')).toBe(false);
  });

  it('bounds memory by dropping the least recently used key, in constant time per call', () => {
    const limiter = new TokenBucketLimiter({ capacity: 2, refillPerSecond: 0.001, now: () => 0, maxKeys: 2 });
    limiter.take('a');
    limiter.take('a'); // a is empty
    limiter.take('b');
    limiter.check('a'); // a is now the most recently used
    limiter.take('c'); // evicts b, not a
    expect(limiter.take('a')).toBe(false); // a kept its state
    // b was evicted, so it starts full again; that evicts c (a was just used).
    expect(limiter.take('b')).toBe(true);
    expect(limiter.take('b')).toBe(true);
    expect(limiter.take('b')).toBe(false);
  });

  it('handles many keys without slowing down (no full scans)', () => {
    const limiter = new TokenBucketLimiter({ capacity: 1, refillPerSecond: 1, maxKeys: 1000 });
    const start = performance.now();
    for (let i = 0; i < 200_000; i++) limiter.take(`k${i}`);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('rejects nonsensical settings', () => {
    expect(() => new TokenBucketLimiter({ capacity: 0, refillPerSecond: 1 })).toThrow();
    expect(() => new TokenBucketLimiter({ capacity: 1, refillPerSecond: 0 })).toThrow();
    expect(() => new TokenBucketLimiter({ capacity: 1, refillPerSecond: 1, maxKeys: 0 })).toThrow();
  });
});
