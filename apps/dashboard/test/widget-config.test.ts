/**
 * `GET /api/embed/config`: which systems answer, what they send (the saved settings as `data-*` attributes, or the
 * defaults), how the variants inherit, and the caching headers. Fakes stand in for the tenant registry and repository.
 */
import { describe, expect, it } from 'vitest';
import { readWidget, type EmbedWidget } from '@ds/embed/config';
import type { Tenant } from '../src/tenants';
import type { EmbedSettings } from '../src/server/studio/repository';
import { createWidgetConfigApi, WIDGET_CONFIG_CACHE_CONTROL } from '../src/server/embed/widget-config';

const ACME: Tenant = { id: 'acme', host: 'acme.example', name: 'Acme', systemId: 'acme', systems: ['acme', 'acme--high'] };
const UNPUBLISHED: Tenant = { id: 'globex', host: 'globex.example', name: 'Globex', systemId: 'globex', systems: [] };

function setup(settings: EmbedSettings, tenants: Tenant[] = [ACME, UNPUBLISHED]) {
  return createWidgetConfigApi({
    tenants: { all: async () => tenants },
    repository: { getEmbedSettings: async () => settings },
  });
}

const request = (system: string, headers: Record<string, string> = {}) =>
  new Request(`https://app.example/api/embed/config?system=${encodeURIComponent(system)}`, { headers });

const saved: EmbedWidget = readWidget({ brand: 'Acme', launcherSize: 'lg', hint: 'Need help?' });

describe('which systems answer', () => {
  it('a tenant’s own published system answers', async () => {
    expect(await setup({ allowedOrigins: [], keys: [], widget: saved }).attributes('acme')).toContainEqual(['data-brand', 'Acme']);
  });

  it('a published variant answers', async () => {
    expect(await setup({ allowedOrigins: [], keys: [] }).attributes('acme--high')).toBeNull();
  });

  it.each([
    ['an unknown system', 'nope'],
    ['a tenant that has not published its own system', 'globex'],
    ['the built-in default', 'default'],
    ['an invalid id', '../../etc'],
    ['an empty id', ''],
  ])('%s is 404', async (_case, system) => {
    const response = await setup({ allowedOrigins: [], keys: [], widget: saved }).respond(request(system));
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('what they send', () => {
  it('the saved settings, as the snippet’s data-* attributes', async () => {
    const response = await setup({ allowedOrigins: [], keys: [], widget: saved }).respond(request('acme'));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { attributes: Record<string, string> };
    expect(body.attributes).toEqual({ 'data-brand': 'Acme', 'data-launcher-size': 'lg', 'data-hint': 'Need help?' });
  });

  it('never saved in the Studio: null, so the snippet’s own attributes apply', async () => {
    const response = await setup({ allowedOrigins: [], keys: [] }).respond(request('acme'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ attributes: null });
  });

  it('saved as the defaults (a reset): an empty set, so the page goes back to the defaults', async () => {
    const response = await setup({ allowedOrigins: [], keys: [], widgetSaved: true }).respond(request('acme'));
    expect(await response.json()).toEqual({ attributes: {} });
  });

  it('a variant without its own settings follows the default’s', async () => {
    const api = setup({ allowedOrigins: [], keys: [], widget: saved });
    expect(await api.attributes('acme--high')).toEqual(await api.attributes('acme'));
  });

  it('a variant with its own settings sends them, not the default’s', async () => {
    const api = setup({ allowedOrigins: [], keys: [], widget: saved, systemWidgets: { 'acme--high': readWidget({ brand: 'High' }) } });
    expect(await api.attributes('acme--high')).toEqual([['data-brand', 'High']]);
    expect(await api.attributes('acme')).toContainEqual(['data-brand', 'Acme']);
  });

  it('a stored value the readers now refuse is sent at its default, not as stored', async () => {
    const stale = { chat: { brand: 'Acme', welcomeHeading: 'x'.repeat(10_000) } } as unknown as EmbedWidget;
    const attributes = await setup({ allowedOrigins: [], keys: [], widget: stale }).attributes('acme');
    expect(attributes).toContainEqual(['data-brand', 'Acme']);
    expect(attributes?.some(([name]) => name === 'data-welcome-heading')).toBe(false);
  });
});

describe('caching', () => {
  it('is cached like current.json, with CORS and nosniff', async () => {
    const response = await setup({ allowedOrigins: [], keys: [], widget: saved }).respond(request('acme'));
    expect(response.headers.get('Cache-Control')).toBe(WIDGET_CONFIG_CACHE_CONTROL);
    expect(WIDGET_CONFIG_CACHE_CONTROL).toBe('public, max-age=60, stale-while-revalidate=600');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
  });

  it('an ETag that answers 304 to a matching If-None-Match', async () => {
    const api = setup({ allowedOrigins: [], keys: [], widget: saved });
    const first = await api.respond(request('acme'));
    const etag = first.headers.get('ETag');
    expect(etag).toMatch(/^"[A-Za-z0-9_-]{22}"$/);
    const again = await api.respond(request('acme', { 'If-None-Match': etag! }));
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
  });

  it('the ETag moves when the settings change, so a changed page is not answered 304', async () => {
    const settings: EmbedSettings = { allowedOrigins: [], keys: [], widget: saved };
    const api = createWidgetConfigApi({ tenants: { all: async () => [ACME] }, repository: { getEmbedSettings: async () => settings } });
    const before = (await api.respond(request('acme'))).headers.get('ETag');
    settings.widget = readWidget({ brand: 'Changed' });
    const after = await api.respond(request('acme', { 'If-None-Match': before! }));
    expect(after.status).toBe(200);
    expect(after.headers.get('ETag')).not.toBe(before);
  });
});
