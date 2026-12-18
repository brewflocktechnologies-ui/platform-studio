import { readFile } from 'node:fs/promises';
import { createCanonicalResolver, embedFileHeaders, panelCsp, PANEL_PATH } from '@ds/embed/server';
import { embedApi } from '../../../../server/embed/platform';

/**
 * The embed build from this origin (the panel origin): /embed/v1/loader.js (short TTL),
 * /embed/v1/assets/* (immutable, content-hashed), /embed/v1/panel.html (private, no-store,
 * with the per-tenant `frame-ancestors` of the system in its query). Only canonical paths
 * resolve (`@ds/embed/server`), and the route uses the path exactly as requested.
 * Next answers HEAD from GET.
 */
const embedRoot = process.env.DS_EMBED_DIST_ROOT;
if (!embedRoot) throw new Error('DS_EMBED_DIST_ROOT is not set (next.config.ts)');
const resolveFile = createCanonicalResolver([{ prefix: '/embed/', dir: embedRoot }]);

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const file = resolveFile(url.pathname);
  if (!file) return notFound();
  const headers = embedFileHeaders(url.pathname, file);
  if (url.pathname === PANEL_PATH) {
    headers['Content-Security-Policy'] = panelCsp(await (await embedApi()).panelFrameAncestors(url.searchParams.get('system')));
  }
  return new Response(new Uint8Array(await readFile(file)), { headers });
}
