/** `GET /api/embed/frame-ancestors`: passes the system to the embed API and answers its value, cacheable for 30 s. */
import { describe, expect, it } from 'vitest';
import { FRAME_ANCESTORS_CACHE_CONTROL, respondFrameAncestors } from '../src/server/embed/frame-ancestors';

const request = (query: string) => new Request(`https://app.example/api/embed/frame-ancestors${query}`);

describe('respondFrameAncestors', () => {
  it('answers the embed API value for the system in the query', async () => {
    const seen: (string | null)[] = [];
    const response = await respondFrameAncestors(request('?system=google'), async (system) => (seen.push(system), 'https://a.example https://b.example'));
    expect(seen).toEqual(['google']);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ frameAncestors: 'https://a.example https://b.example' });
    expect(response.headers.get('cache-control')).toBe(FRAME_ANCESTORS_CACHE_CONTROL);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it("passes a missing system through (the API answers 'none')", async () => {
    const seen: (string | null)[] = [];
    const response = await respondFrameAncestors(request(''), async (system) => (seen.push(system), "'none'"));
    expect(seen).toEqual([null]);
    expect(await response.json()).toEqual({ frameAncestors: "'none'" });
  });
});
