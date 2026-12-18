import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../src/server/studio/rate-limit';

describe('token bucket', () => {
  it('allows a burst up to capacity, then refills over time, per key', () => {
    let clock = 0;
    const take = createRateLimiter({ capacity: 3, refillPerSecond: 2, now: () => clock });
    expect([take('a'), take('a'), take('a'), take('a')]).toEqual([true, true, true, false]);
    expect(take('b')).toBe(true);
    clock = 499;
    expect(take('a')).toBe(false);
    clock = 500;
    expect(take('a')).toBe(true);
    clock = 60_000;
    expect([take('a'), take('a'), take('a'), take('a')]).toEqual([true, true, true, false]);
  });
});
