import { assertValidSystemId } from '@brewflocktechnologies-ui/design-tokens';
import { fonts } from '../../../../server/design-systems';

/**
 * Published tenant web fonts: /fonts/<tenant>/<sha256>.woff2, content-addressed and
 * so immutable. Only fonts a published version uses are in the public store (draft
 * fonts are private; see /tenant-ds/fonts). CORS is open because embeds on other origins load the same files
 * (fonts are fetched in CORS mode). Anything that is not a valid tenant id and a
 * hash-named .woff2 is a 404 before the store is touched.
 */
const FILE = /^([0-9a-f]{64})\.woff2$/;

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function GET(_request: Request, { params }: RouteContext<'/fonts/[tenant]/[file]'>) {
  const { tenant, file } = await params;
  const sha256 = FILE.exec(file)?.[1];
  try {
    assertValidSystemId(tenant);
  } catch {
    return notFound();
  }
  if (!sha256) return notFound();
  const bytes = await fonts.get(tenant, sha256);
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'font/woff2',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
