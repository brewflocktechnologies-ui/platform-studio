/**
 * `GET /api/embed/frame-ancestors?system=<id>`: the sites allowed to frame the chat panel of one design system,
 * as the value of the panel's CSP `frame-ancestors` (exact origins, space separated; `'none'` for an unknown
 * system or one with no allowed origin).
 *
 * For the server that serves `panel.html` from a CDN (the widget's Worker): a static bucket cannot send a CSP that
 * depends on the tenant. Read-only and public; it holds no secret, only the origins the tenant already allowed.
 * Cached for 30 s, so a removed origin stops framing within about that time.
 */
export const FRAME_ANCESTORS_CACHE_CONTROL = 'public, max-age=30';

export async function respondFrameAncestors(request: Request, panelFrameAncestors: (system: string | null) => Promise<string>): Promise<Response> {
  const frameAncestors = await panelFrameAncestors(new URL(request.url).searchParams.get('system'));
  return Response.json(
    { frameAncestors },
    { headers: { 'Cache-Control': FRAME_ANCESTORS_CACHE_CONTROL, 'X-Content-Type-Options': 'nosniff' } },
  );
}
