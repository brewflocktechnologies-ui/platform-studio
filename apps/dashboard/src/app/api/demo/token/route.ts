import { embedApi } from '../../../../server/embed/platform';
import { platformOrigin } from '../../../../server/embed/config';

/**
 * The demo page's "host backend" (public/demo.html, test deployments only): it holds the demo tenant's secret and asks
 * the token endpoint for a token for one fixed demo visitor. Off (404) unless `DEMO_TENANT_SECRET` is set. It signs in
 * anyone who asks from this origin, so it is never a model for a real host, which authenticates its user first.
 */
const TENANT = 'google';

const refuse = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.DEMO_TENANT_SECRET;
  if (!secret) return refuse(404);
  const origin = platformOrigin(process.env);
  if (request.headers.get('origin') !== origin) return refuse(403);
  const forwarded = request.headers.get('x-forwarded-for');
  return (await embedApi()).token(
    new Request(new URL('/api/embed/token', origin), {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json', ...(forwarded ? { 'x-forwarded-for': forwarded } : {}) },
      body: JSON.stringify({ tenant: TENANT, origin, sub: 'demo-visitor', name: 'Demo visitor' }),
    }),
  );
}
