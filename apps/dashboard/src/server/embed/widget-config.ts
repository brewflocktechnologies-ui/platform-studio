/**
 * `GET /api/embed/config?system=<id>`: the chat widget settings the Studio saved for one design system, as the
 * `data-*` attributes the snippet would carry (the loader reads them the same way: `effectiveDataset`).
 *
 * - Public and read-only. It holds only look-and-feel settings, never a secret or an allowed origin.
 * - Only a system that can embed (its tenant's own or a variant, published) answers; any other gets 404, and the
 *   loader then keeps the snippet's attributes.
 * - Cached like `current.json`: `max-age=60`, so a saved change reaches a live page within about a minute. The ETag is
 *   a hash of the attributes, so an unchanged page revalidates with 304.
 * - Three answers for a system that can embed: its saved settings as attributes; `{ "attributes": {} }` once the Studio has
 *   saved or reset them (the defaults); `{ "attributes": null }` when the Studio never touched them, so the snippet's own
 *   attributes apply (a hand-written snippet keeps working, and no 404 reaches the page's console).
 */
import { createHash } from 'node:crypto';
import { assertValidSystemId } from '@brewflocktechnologies-ui/design-tokens';
import { embedAttributes } from '@ds/embed/config';
import { defaultWidget, storedWidget } from '../studio/widget';
import { systemWidget } from '../studio/embed-settings';
import type { EmbedSettings } from '../studio/repository';
import type { Tenant } from '../../tenants';
import { embedOwner } from './registry';

export const WIDGET_CONFIG_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=600';

export interface WidgetConfigDeps {
  tenants: { all(): Promise<Tenant[]> };
  repository: { getEmbedSettings(tenantId: string): Promise<EmbedSettings> };
}

export interface WidgetConfigApi {
  /**
   * The `data-*` attributes for `systemId`: the saved ones, `[]` for the defaults, `null` when the Studio never saved
   * them (the snippet applies), or undefined when no tenant can embed the system.
   */
  attributes(systemId: string): Promise<[string, string][] | null | undefined>;
  /** The HTTP response for a settings request. */
  respond(request: Request): Promise<Response>;
}

const CORS = { 'Access-Control-Allow-Origin': '*' };

export function createWidgetConfigApi({ tenants, repository }: WidgetConfigDeps): WidgetConfigApi {
  async function attributes(systemId: string): Promise<[string, string][] | null | undefined> {
    try {
      assertValidSystemId(systemId);
    } catch {
      return undefined;
    }
    const all = await tenants.all();
    const owner = embedOwner(all, systemId);
    if (!owner) return undefined;
    const settings = await repository.getEmbedSettings(owner.id);
    const { widget } = systemWidget(settings, owner, systemId);
    if (widget) return embedAttributes(storedWidget(widget));
    return settings.widgetSaved ? embedAttributes(defaultWidget()) : null;
  }

  async function respond(request: Request): Promise<Response> {
    const system = new URL(request.url).searchParams.get('system') ?? '';
    const found = await attributes(system);
    if (found === undefined) {
      return Response.json({ error: 'unknown system' }, { status: 404, headers: { 'Cache-Control': 'no-store', ...CORS } });
    }
    const body = JSON.stringify({ attributes: found === null ? null : Object.fromEntries(found) });
    const etag = `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`;
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': WIDGET_CONFIG_CACHE_CONTROL,
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
      ...CORS,
    };
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    return new Response(body, { status: 200, headers });
  }

  return { attributes, respond };
}
