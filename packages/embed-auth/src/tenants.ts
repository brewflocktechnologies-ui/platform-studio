/**
 * Tenant embed configuration: which design system a tenant embeds, on which
 * exact origins, and the secrets its backend authenticates with.
 *
 * Secrets are never stored: a tenant key holds the SHA-256 of its secret
 * (`hashTenantSecret`). Several keys may be active at once, so a tenant can
 * rotate its secret without downtime.
 */
import { isValidOrigin, type OriginOptions } from '@ds/embed/origin';
import { assertValidSystemId } from '@brewflocktechnologies-ui/design-tokens';

export interface TenantKey {
  /** Identifies the key for rotation and audit logs (never the secret). */
  id: string;
  /** base64url SHA-256 of the secret. */
  sha256: string;
}

export interface EmbedTenant {
  tenantId: string;
  /** The tenant's default design system, e.g. `acme`. */
  systemId: string;
  /** The tenant's other design systems (`acme--high-contrast`), embeddable by naming them in `data-system`: one tenant, one set of origins and keys. */
  systemIds?: string[];
  /** Exact origins the embed may run on (https; localhost only in development). Also the panel's `frame-ancestors`. */
  allowedOrigins: string[];
  keys: TenantKey[];
}

export interface EmbedTenantRegistry {
  byId(tenantId: string): Promise<EmbedTenant | undefined>;
  /** The tenant that owns this design system, its default or a variant (the panel only knows its `system`). */
  bySystem(systemId: string): Promise<EmbedTenant | undefined>;
}

const TENANT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY_ID = /^[\w.-]{1,64}$/;
const SHA256_B64URL = /^[\w-]{43}$/;

/** Server-side origin policy: local hosts only with an explicit dev flag. */
export interface DevOptions {
  /** Development only: accept `http://localhost` (and 127.0.0.1, [::1]) origins. Default false. */
  allowLocalhost?: boolean;
}

/** An exact origin under the server's policy: https, and `http://localhost` only with `allowLocalhost`. */
export const isAllowedOriginFormat = (origin: unknown, { allowLocalhost = false }: DevOptions = {}): origin is string =>
  isValidOrigin(origin, { allowLocalhost } satisfies OriginOptions);

const fail = (message: string): never => {
  throw new Error(`[embed-auth] ${message}`);
};

function parseSystemIds(systemIds: unknown, where: string): string[] | undefined {
  if (systemIds === undefined) return undefined;
  if (!Array.isArray(systemIds)) return fail(`${where}.systemIds must be an array`);
  for (const id of systemIds) {
    if (typeof id !== 'string') return fail(`${where}.systemIds contains a non-string`);
    assertValidSystemId(id);
  }
  return systemIds as string[];
}

function parseKeys(keys: unknown, where: string): TenantKey[] {
  if (!Array.isArray(keys)) return fail(`${where}.keys must be an array`);
  return keys.map((key, k): TenantKey => {
    const { id, sha256 } = (key ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !KEY_ID.test(id)) return fail(`${where}.keys[${k}].id is invalid`);
    if (typeof sha256 !== 'string' || !SHA256_B64URL.test(sha256)) return fail(`${where}.keys[${k}].sha256 is not a base64url SHA-256`);
    return { id, sha256 };
  });
}

function parseTenant(value: unknown, index: number, dev: DevOptions): EmbedTenant {
  const where = `tenants[${index}]`;
  if (typeof value !== 'object' || value === null) return fail(`${where} is not an object`);
  const { tenantId, systemId, systemIds, allowedOrigins, keys } = value as Record<string, unknown>;
  if (typeof tenantId !== 'string' || !TENANT_ID.test(tenantId) || tenantId.length > 64) return fail(`${where}.tenantId is invalid`);
  if (typeof systemId !== 'string') return fail(`${where}.systemId is invalid`);
  assertValidSystemId(systemId);
  const parsedSystemIds = parseSystemIds(systemIds, where);
  if (!Array.isArray(allowedOrigins)) return fail(`${where}.allowedOrigins must be an array`);
  for (const origin of allowedOrigins) {
    if (!isAllowedOriginFormat(origin, dev)) fail(`${where}.allowedOrigins: "${String(origin)}" is not an exact https origin (localhost only with allowLocalhost)`);
  }
  const parsedKeys = parseKeys(keys, where);
  const extra = parsedSystemIds === undefined ? {} : { systemIds: [...new Set(parsedSystemIds)].filter((id) => id !== systemId) };
  return { tenantId, systemId, ...extra, allowedOrigins: [...new Set(allowedOrigins as string[])], keys: parsedKeys };
}

/** Every design system a tenant embeds: its default, then its variants, each once. */
export const systemsOf = (tenant: EmbedTenant): string[] => [...new Set([tenant.systemId, ...(tenant.systemIds ?? [])])];

/** Validates tenant configuration from JSON (or any untrusted source). Throws on the first problem. */
export function parseEmbedTenants(value: unknown, dev: DevOptions = {}): EmbedTenant[] {
  if (!Array.isArray(value)) return fail('tenant configuration must be an array');
  const tenants = value.map((tenant, index) => parseTenant(tenant, index, dev));
  const seenTenants = new Set<string>();
  // A design system names exactly one tenant: the panel only knows its `system`.
  const owner = new Map<string, string>();
  for (const tenant of tenants) {
    if (seenTenants.has(tenant.tenantId)) fail(`duplicate tenantId "${tenant.tenantId}"`);
    seenTenants.add(tenant.tenantId);
    for (const system of systemsOf(tenant)) {
      const claimedBy = owner.get(system);
      if (claimedBy !== undefined && claimedBy !== tenant.tenantId) fail(`duplicate systemId "${system}"`);
      owner.set(system, tenant.tenantId);
    }
  }
  return tenants;
}

/** Registry over a fixed, validated list (from JSON or code). Production backs the same interface with a database. */
export class InMemoryEmbedTenantRegistry implements EmbedTenantRegistry {
  readonly #byId: Map<string, EmbedTenant>;
  readonly #bySystem: Map<string, EmbedTenant>;

  constructor(tenants: unknown, dev: DevOptions = {}) {
    const parsed = parseEmbedTenants(tenants, dev);
    this.#byId = new Map(parsed.map((t) => [t.tenantId, t]));
    this.#bySystem = new Map(parsed.flatMap((t) => systemsOf(t).map((s) => [s, t] as const)));
  }

  static fromJson(json: string, dev: DevOptions = {}): InMemoryEmbedTenantRegistry {
    return new InMemoryEmbedTenantRegistry(JSON.parse(json), dev);
  }

  async byId(tenantId: string): Promise<EmbedTenant | undefined> {
    return this.#byId.get(tenantId);
  }

  async bySystem(systemId: string): Promise<EmbedTenant | undefined> {
    return this.#bySystem.get(systemId);
  }
}

/**
 * The panel's `frame-ancestors` source list: the tenant's allowed origins, or
 * `'none'` for an unknown tenant or one with no origins. Origins are checked
 * again here (any registry implementation may back this), so nothing that
 * isn't an exact origin can reach the header.
 */
export function frameAncestorsFor(tenant: EmbedTenant | undefined, dev: DevOptions = {}): string {
  const origins = tenant?.allowedOrigins.filter((origin) => isAllowedOriginFormat(origin, dev)) ?? [];
  return origins.length > 0 ? origins.join(' ') : "'none'";
}

