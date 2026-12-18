/**
 * Tenant registry: which design system a request host renders.
 *
 * The registry is data. The tenants below are the seed; the Studio repository
 * stores the tenants the Studio creates, and, for seed tenants, only the fields
 * the Studio changed (an override, merged over the seed by id). Onboarding a
 * tenant needs no deploy.
 *
 * System ids: a tenant's own (default) design system has the tenant's id. A
 * tenant renders the built-in Default (`default`) until its first Studio
 * publish; from then on it renders its own id (`acme`), which never changes
 * again, so an embed snippet (`data-system`) stays valid. A tenant may have more
 * systems, named `<tenant>--<variant>`: `systems` lists them all, default first.
 * A system id belongs to one tenant (the built-in `default` is shared by all).
 *
 * The host is the only input. Deployments must make `Host` trustworthy: behind
 * a reverse proxy or CDN, forward only allow-listed host names (and never
 * derive the tenant from a client-suppliable header such as `X-Forwarded-Host`
 * unless the proxy overwrites it). For rendering, an unknown host falls back to
 * the default tenant, never to another tenant; the Studio never falls back
 * (see `findTenantByHost`).
 */
import { assertValidSystemId, presetList, variantSystemId } from '@brewflocktechnologies-ui/design-tokens';

export interface Tenant {
  /** Stable id; also the id of the design system the Studio publishes for this tenant. */
  id: string;
  /** Host name without port, lowercase. */
  host: string;
  /** The default design system: rendered unless a visitor picks another (`default` until the first publish, then the tenant id). */
  systemId: string;
  /** Every design system of this tenant, the default (`systemId`) first, then `<id>--<variant>` ids. Always present after normalisation. */
  systems: string[];
  /** Display name. */
  name: string;
}

/** What the repository stores: a whole tenant, or for a seed tenant only the fields that differ. */
export type TenantRecord = Pick<Tenant, 'id'> & Partial<Omit<Tenant, 'id'>>;

export const DEFAULT_TENANT: Tenant = { id: 'platform', host: 'localhost', systemId: 'default', systems: ['default'], name: 'Platform' };

/**
 * The tenants that ship with the platform (the registry's seed): only Platform, which renders the built-in
 * Default. Every other tenant is Studio data (`pnpm dashboard` onboards GitHub and Google into the dev store,
 * see scripts/onboard-samples.ts).
 */
export const seedTenants: readonly Tenant[] = [DEFAULT_TENANT];

/** Host name without port, lowercase (`Acme.LocalHost:3000` → `acme.localhost`). */
export function normalizeHost(host: string | null | undefined): string {
  return (host ?? '').trim().toLowerCase().replace(/:\d+$/, '');
}

const HOST_LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const HOST_PATTERN = new RegExp(String.raw`^${HOST_LABEL}(?:\.${HOST_LABEL})*$`);
const MAX_NAME = 80;
/** Path segments under the store root that are not design systems. */
const RESERVED_TENANT_IDS = new Set(['fonts']);

const MAX_SYSTEMS = 20;
const MAX_ID = 64;
/** A variant name: lowercase letters and digits, single dashes between them. */
const VARIANT_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isBuiltInSystem = (id: unknown) => presetList.some((p) => p.id === id);

/** Why `variant` cannot name a design system of `tenantId` (the id would be invalid, too long or reserved), or undefined. */
export function variantProblem(tenantId: string, variant: string): string | undefined {
  if (!VARIANT_PATTERN.test(variant)) return 'Use lowercase letters, digits and single dashes.';
  const id = variantSystemId(tenantId, variant);
  if (id.length > MAX_ID) return 'This name is too long.';
  try {
    assertValidSystemId(id);
  } catch {
    return 'This name is not allowed.';
  }
  return undefined;
}

/** True for `<tenantId>--<variant>` with a valid variant name: an id this tenant may own. */
export function isVariantOf(tenantId: string, systemId: string): boolean {
  return systemId.startsWith(`${tenantId}--`) && variantProblem(tenantId, systemId.slice(tenantId.length + 2)) === undefined;
}

/** The variant name of a variant system id (`acme--dark` -> `dark`). */
export const variantName = (tenantId: string, systemId: string): string => systemId.slice(tenantId.length + 2);

const isValidSystemId = (id: string): boolean => {
  try {
    assertValidSystemId(id);
    return true;
  } catch {
    return false;
  }
};

/** Why `id` cannot be a tenant id (malformed or reserved), or undefined. */
function idProblem(id: string): string | undefined {
  if (!isValidSystemId(id)) return 'Use lowercase letters, digits and single dashes (max 64).';
  const reserved = id.includes('--') || presetList.some((p) => p.id === id) || RESERVED_TENANT_IDS.has(id);
  return reserved ? `"${id}" is reserved` : undefined;
}

/** Why the tenant's `systems` list is invalid (the first problem), or undefined. */
function systemsProblem(tenant: TenantRecord): string | undefined {
  const list: unknown = tenant.systems;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_SYSTEMS) return `A tenant has 1–${MAX_SYSTEMS} design systems.`;
  if (list.some((s, i) => typeof s !== 'string' || list.indexOf(s) !== i)) return 'Design-system ids must be unique strings.';
  if (list.some((s: string, i) => i > 0 && !isVariantOf(tenant.id, s))) return `Extra design systems must be named ${tenant.id}--<variant>.`;
  if (tenant.systemId !== undefined && list[0] !== tenant.systemId) return 'The default design system must come first.';
  return (list as string[]).every(isValidSystemId) ? undefined : 'Not a valid design-system id.';
}

/** Why the given fields are invalid (the first problem per field); only the fields present are checked, `id` always. */
export function tenantProblems(tenant: TenantRecord): Partial<Record<keyof Tenant, string>> {
  const problems: Partial<Record<keyof Tenant, string>> = {};
  const idWhy = idProblem(tenant.id);
  if (idWhy) problems.id = idWhy;
  if (tenant.host !== undefined && (tenant.host.length > 253 || !HOST_PATTERN.test(tenant.host))) {
    problems.host = 'Use a lowercase host name such as initech.localhost.';
  }
  if (tenant.systemId !== undefined && !isValidSystemId(tenant.systemId)) problems.systemId = 'Not a valid design-system id.';
  if (tenant.systems !== undefined) {
    const systemsWhy = systemsProblem(tenant);
    if (systemsWhy) problems.systems = systemsWhy;
  }
  if (tenant.name !== undefined && (tenant.name.trim().length === 0 || tenant.name.length > MAX_NAME || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(tenant.name))) {
    problems.name = `Use 1–${MAX_NAME} characters without control characters.`;
  }
  return problems;
}

const isComplete = (t: TenantRecord): t is Tenant => [t.host, t.systemId, t.name].every((v) => typeof v === 'string');

/**
 * Brings a record to the shape the registry serves: `systems` present, the default first and every id listed once, no
 * built-in id beyond the default (a seed tenant's `default` stops being listed once it has its own system). A record
 * without `systems` (stored before tenants had several) gets `[systemId]`. Ids are not validated here (`tenantProblems`).
 */
export function normalizeTenant<T extends TenantRecord>(tenant: T): T {
  if (typeof tenant.systemId !== 'string') return tenant;
  const listed: unknown[] = Array.isArray(tenant.systems) ? tenant.systems : [];
  const rest = listed.filter((s, i) => s !== tenant.systemId && !isBuiltInSystem(s) && listed.indexOf(s) === i);
  return { ...tenant, systems: [tenant.systemId, ...rest] as string[] };
}

/** The default and the system list after `systemId` was published: a variant is added; the tenant's own id becomes the default. */
export function withSystem(tenant: Pick<Tenant, 'id' | 'systemId' | 'systems'>, systemId: string): Pick<Tenant, 'systemId' | 'systems'> {
  const next = normalizeTenant({ id: tenant.id, systemId: systemId === tenant.id ? tenant.id : tenant.systemId, systems: [...tenant.systems, systemId] });
  return { systemId: next.systemId as string, systems: next.systems as string[] };
}

/**
 * Seed tenants with their stored overrides, then the stored tenants. An invalid
 * override leaves its seed tenant as shipped; incomplete or invalid records (and a
 * stored record claiming a host already taken) are skipped. Each is reported, so one
 * bad record never changes another tenant.
 */
export function mergeTenants(seed: readonly Tenant[], stored: readonly TenantRecord[], log: (message: string) => void = console.error): Tenant[] {
  const byId = new Map(stored.map((r) => [r.id, r]));
  const merged = seed.map((t) => {
    const withOverride = normalizeTenant({ ...t, ...byId.get(t.id), id: t.id });
    if (Object.keys(tenantProblems(withOverride)).length === 0) return withOverride;
    log(`[studio] ignoring the invalid override of seed tenant "${t.id}"`);
    return t;
  });
  for (const record of stored) {
    if (!seed.some((s) => s.id === record.id)) merged.push(normalizeTenant(record) as Tenant);
  }
  const hosts = new Set<string>();
  const claimed = new Map<string, string>();
  return merged.filter((t) => {
    const problems = Object.values(tenantProblems(t));
    const complete = isComplete(t);
    // A design system belongs to one tenant (the built-in Default is shared).
    const taken = complete ? t.systems.find((s) => !isBuiltInSystem(s) && claimed.has(s) && claimed.get(s) !== t.id) : undefined;
    const ok = complete && problems.length === 0 && !hosts.has(t.host) && taken === undefined;
    if (ok) {
      hosts.add(t.host);
      for (const s of t.systems) if (!isBuiltInSystem(s)) claimed.set(s, t.id);
    } else {
      let why = 'host already taken';
      if (!complete) why = 'incomplete';
      else if (problems[0] !== undefined) why = problems[0];
      else if (taken) why = `design system "${taken}" belongs to another tenant`;
      log(`[studio] ignoring tenant record "${t.id}": ${why}`);
    }
    return ok;
  });
}

/** The tenant registered for exactly this host (port ignored), or undefined. The Studio uses only this. */
export function findTenantByHost(tenants: readonly Tenant[], host: string | null | undefined): Tenant | undefined {
  const name = normalizeHost(host);
  return name ? tenants.find((t) => t.host === name) : undefined;
}

/** Tenant to render for a `Host` header value; unknown hosts get the default tenant (rendering only). */
export function tenantForHost(tenants: readonly Tenant[], host: string | null | undefined): Tenant {
  return findTenantByHost(tenants, host) ?? tenants.find((t) => t.id === DEFAULT_TENANT.id) ?? DEFAULT_TENANT;
}

export interface TenantRegistry {
  /** Every tenant: the seed, overridden and extended by stored records. */
  all(): Promise<Tenant[]>;
  /** For rendering: unknown hosts get the default tenant. */
  forHost(host: string | null | undefined): Promise<Tenant>;
  /** For the Studio: only a registered host, never a fallback. */
  find(host: string | null | undefined): Promise<Tenant | undefined>;
  /** Forget the cached list (after this process changed a record). */
  invalidate(): void;
}

export interface TenantRegistryOptions {
  seed: readonly Tenant[];
  /** Stored tenant records. */
  load: () => Promise<TenantRecord[]>;
  /**
   * A cheap fingerprint of the stored records (e.g. the file's inode, mtime and size),
   * checked on every read so a change by another worker or process is seen at once.
   */
  stamp?: () => Promise<string | undefined>;
  /** Upper bound on how long a loaded list is trusted. */
  ttlMs: number;
  now?: () => number;
  log?: (message: string, error?: unknown) => void;
}

/**
 * The registry with a cache, revalidated by `stamp` on each read and bounded by
 * `ttlMs`. A failed load is logged and the last good list (or the seed alone) is
 * served, so a corrupt record file never takes every tenant down.
 */
export function createTenantRegistry({ seed, load, stamp, ttlMs, now = Date.now, log = console.error }: TenantRegistryOptions): TenantRegistry {
  let cached: { tenants: Tenant[]; expires: number; stamp?: string } | undefined;
  let lastGood: Tenant[] = [...seed];
  let generation = 0;
  const readStamp = async () => (stamp ? stamp().catch(() => undefined) : undefined);

  async function all(): Promise<Tenant[]> {
    const current = await readStamp();
    if (cached && cached.expires > now() && cached.stamp === current) return cached.tenants;
    const started = generation;
    let tenants: Tenant[];
    try {
      tenants = mergeTenants(seed, await load(), log);
      lastGood = tenants;
    } catch (error) {
      log('[studio] cannot read tenant records; serving the last good registry', error);
      tenants = lastGood;
    }
    // A write that invalidated the cache while this load ran wins: don't cache a stale list.
    if (started === generation) cached = { tenants, expires: now() + ttlMs, ...(current === undefined ? {} : { stamp: current }) };
    return tenants;
  }

  return {
    all,
    forHost: async (host) => tenantForHost(await all(), host),
    find: async (host) => findTenantByHost(await all(), host),
    invalidate: () => {
      cached = undefined;
      generation++;
    },
  };
}
