import { artifactNames, assertValidSystemId, assertValidVersion, type ArtifactName } from '@brewflocktechnologies-ui/design-tokens';
import { CURRENT_TTL_SECONDS, store } from '../../../server/design-systems';

/**
 * Local CDN for published design systems, backed by the store:
 *   /ds/<id>/<version>/{tokens.css,tokens.json,manifest.json}   immutable
 *   /ds/<id>/current.json                                       short-TTL pointer
 * Segments are checked with the store's own id and version rules before the
 * store is touched, so traversal or malformed paths are a 404, as is anything else.
 */
const CONTENT_TYPES: Record<ArtifactName, string> = {
  'tokens.css': 'text/css; charset=utf-8',
  'tokens.json': 'application/json; charset=utf-8',
  'manifest.json': 'application/json; charset=utf-8',
};

const IMMUTABLE = 'public, max-age=31536000, immutable';
const POINTER = `public, max-age=${CURRENT_TTL_SECONDS}, stale-while-revalidate=600`;

const isArtifact = (name: string | undefined): name is ArtifactName =>
  (artifactNames as readonly (string | undefined)[]).includes(name);

/** True when `check` accepts the segment (the store's validators throw otherwise). */
function valid(check: (value: string) => void, value: string | undefined): value is string {
  if (value === undefined) return false;
  try {
    check(value);
    return true;
  } catch {
    return false;
  }
}

function respond(body: string, contentType: string, cacheControl: string): Response {
  return new Response(body, {
    // Public, credential-free data: the chat embed on tenant sites reads it cross-origin.
    headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl, 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' },
  });
}

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function GET(_request: Request, { params }: RouteContext<'/ds/[...path]'>) {
  const path = (await params).path;
  const [id, second, third] = path;
  if (!valid(assertValidSystemId, id)) return notFound();

  if (path.length === 2 && second === 'current.json') {
    const version = await store.getCurrent(id);
    return version ? respond(`${JSON.stringify({ version })}\n`, CONTENT_TYPES['manifest.json'], POINTER) : notFound();
  }
  if (path.length === 3 && valid(assertValidVersion, second) && isArtifact(third)) {
    const artifacts = await store.getVersion(id, second);
    return artifacts ? respond(artifacts[third], CONTENT_TYPES[third], IMMUTABLE) : notFound();
  }
  return notFound();
}
