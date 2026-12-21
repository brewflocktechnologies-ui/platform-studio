import { NextResponse, type NextRequest } from 'next/server';
import { studioEnabled } from './server/config';
import { tenantRegistry } from './server/storage';

/**
 * Early gate for the Studio (Next 16 proxy, Node runtime). Studio pages and every
 * Server Action POST (all of this app's actions are the Studio's) get a 404 before
 * any rendering or body parsing, unless the Studio is enabled and the `Host` is a
 * registered tenant host. The pages and actions check again (studio-access.ts).
 * Only `Host` is read: no client-supplied tenant header is ever consulted.
 */
export async function proxy(request: NextRequest) {
  if (studioEnabled() && (await tenantRegistry.find(request.headers.get('host')))) return NextResponse.next();
  return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' } });
}

export const config = {
  matcher: ['/tenant-ds', '/tenant-ds/:path*', '/chat-widget-customisation', '/chat-widget-customisation/:path*', { source: '/:path*', has: [{ type: 'header', key: 'next-action' }] }],
};
