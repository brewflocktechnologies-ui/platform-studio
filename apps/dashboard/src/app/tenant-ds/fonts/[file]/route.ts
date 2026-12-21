import { fonts, studio } from '../../../../server/design-systems';
import { findStudioTenant } from '../../../../server/studio-access';

/**
 * Studio-only font files: /tenant-ds/fonts/<sha256>.woff2 for the request host's own
 * tenant, including fonts of its draft that are not public yet (the preview). A
 * variant system's draft font adds `?system=<id>`, resolved against the host tenant
 * like every other Studio request (never another tenant's system).
 * Private: never cached by shared caches, and a 404 outside the Studio.
 */
const FILE = /^([0-9a-f]{64})\.woff2$/;

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request, { params }: RouteContext<'/tenant-ds/fonts/[file]'>) {
  const tenant = await findStudioTenant();
  const sha256 = FILE.exec((await params).file)?.[1];
  if (!tenant || !sha256) return notFound();
  const systemId = await studio.resolveSystem(tenant, new URL(request.url).searchParams.get('system'));
  if (!systemId) return notFound();
  const bytes = await fonts.getDraft(systemId, sha256);
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), {
    headers: { 'Content-Type': 'font/woff2', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
