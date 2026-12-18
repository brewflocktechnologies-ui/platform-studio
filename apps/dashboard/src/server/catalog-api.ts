/**
 * The all-tenants design-system catalogue: `GET /api/design-systems`.
 *
 * Read server to server by the lab and the Storybooks' dev servers (see packages/platform-client), so
 * it sends NO CORS headers and a browser page on another origin cannot read it. It lists customers, so
 * unlike the public `/ds/...` files it needs `Authorization: Bearer <DS_CATALOG_TOKEN>`. With no token
 * configured the endpoint does not exist (404, indistinguishable from any unknown path). The token is
 * compared in constant time (digests of both sides), and must be 32+ characters (config.ts).
 *
 * TODO(auth): replace the shared token with admin authentication, like the Studio.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { DesignSystemManifest, DesignSystemStore } from '@brewflocktechnologies-ui/design-tokens';
import type { Tenant, TenantRegistry } from '../tenants';

export type CatalogKind = 'preset' | 'fixture' | 'tenant' | 'other';

export interface CatalogEntry {
  id: string;
  label: string;
  /** The published (current) version. */
  version: string;
  extends?: string;
  canonicalVersion: string;
  kind: CatalogKind;
  /** The registry tenant this system belongs to (kind `tenant`): its own system or one of its variants `<tenant>--<variant>`. */
  tenant?: Pick<Tenant, 'id' | 'name' | 'host'>;
  /** Kind `tenant` only: true for the tenant's default system (its own id), false for a variant. Additive: older readers ignore it. */
  default?: boolean;
  /** Public artifact URLs, relative to the platform origin. */
  assets: { 'tokens.css': string; 'tokens.json': string; 'manifest.json': string };
}

export interface CatalogResponse {
  generatedAt: string;
  systems: CatalogEntry[];
}

export interface CatalogApiOptions {
  store: Pick<DesignSystemStore, 'listSystems' | 'getCurrent' | 'getVersion' | 'assetUrl'>;
  tenants: Pick<TenantRegistry, 'all'>;
  /** The configured token, read per request (undefined: the endpoint is off). */
  token: () => string | undefined;
  /** Built-in system ids and what they are; anything else in the store is a tenant system or `other`. */
  builtIns: ReadonlyMap<string, 'preset' | 'fixture'>;
  now?: () => Date;
  log?: (message: string, error?: unknown) => void;
}

const KIND_ORDER: Record<CatalogKind, number> = { preset: 0, fixture: 1, tenant: 2, other: 3 };

const digest = (value: string) => createHash('sha256').update(value).digest();

/** True when the request carries exactly `Authorization: Bearer <token>`. Constant time in the token's content. */
function authorized(request: Request, token: string): boolean {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer (\S+)$/.exec(header);
  return match !== null && timingSafeEqual(digest(match[1]), digest(token));
}

const baseHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } as const;
const notFound = () => new Response('Not found', { status: 404, headers: { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' } });
const unauthorized = () =>
  new Response('Unauthorized', {
    status: 401,
    headers: { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8', 'WWW-Authenticate': 'Bearer realm="design-systems"' },
  });

export function createCatalogApi({ store, tenants, token, builtIns, now = () => new Date(), log = console.error }: CatalogApiOptions) {
  async function entryFor(id: string, owners: Map<string, Tenant>): Promise<CatalogEntry | undefined> {
    const version = await store.getCurrent(id);
    const artifacts = version ? await store.getVersion(id, version) : undefined;
    if (!version || !artifacts) return undefined;
    const manifest = JSON.parse(artifacts['manifest.json']) as DesignSystemManifest;
    const builtIn = builtIns.get(id);
    const owner = builtIn ? undefined : owners.get(id);
    return {
      id,
      label: manifest.label,
      version,
      ...(manifest.extends ? { extends: manifest.extends } : {}),
      canonicalVersion: manifest.canonicalVersion,
      kind: builtIn ?? (owner ? 'tenant' : 'other'),
      ...(owner ? { tenant: { id: owner.id, name: owner.name, host: owner.host }, default: owner.systemId === id } : {}),
      assets: {
        'tokens.css': store.assetUrl(id, version, 'tokens.css'),
        'tokens.json': store.assetUrl(id, version, 'tokens.json'),
        'manifest.json': store.assetUrl(id, version, 'manifest.json'),
      },
    };
  }

  return async function handle(request: Request): Promise<Response> {
    const expected = token();
    if (!expected) return notFound();
    if (!authorized(request, expected)) return unauthorized();

    // Every system of every tenant (its default and its variants) maps to its tenant.
    const owners = new Map((await tenants.all()).flatMap((t) => t.systems.map((s) => [s, t] as const)));
    const found = await Promise.all(
      (await store.listSystems()).map((id) =>
        // One unreadable system must not take the whole catalogue down.
        entryFor(id, owners).catch((error: unknown) => {
          log(`[catalog] skipping "${id}": unreadable`, error);
          return undefined;
        }),
      ),
    );
    const systems = found
      .filter((e): e is CatalogEntry => e !== undefined)
      .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.id.localeCompare(b.id));
    const body: CatalogResponse = { generatedAt: now().toISOString(), systems };
    return new Response(`${JSON.stringify(body)}\n`, { headers: { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' } });
  };
}
