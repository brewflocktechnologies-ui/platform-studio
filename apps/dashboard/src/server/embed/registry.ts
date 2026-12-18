/**
 * The embed tenant registry, backed by the Studio's data: tenants from the tenant
 * registry (seed plus records), and each tenant's embed settings (allowed origins,
 * key hashes) from the Studio repository. Both are revalidated by file stamp on
 * every lookup, so a change made by any worker or process applies at once.
 *
 * Embedding needs the tenant's own design system (default system id = tenant id): the panel
 * only knows the `system` in its URL, so it must name exactly one tenant, for good. A tenant's
 * variants (`<tenant>--<variant>`) are named by their own ids and resolve to the same tenant,
 * so origins and secrets stay per tenant.
 * A tenant gets its own system at its first Studio publish. Until then it renders a
 * built-in (`default`) and can neither mint tokens nor open a
 * panel. The platform tenant renders `default` and is never embeddable.
 */
import { isAllowedOriginFormat, type EmbedTenant, type EmbedTenantRegistry } from '@ds/embed-auth';
import { presetList } from '@brewflocktechnologies-ui/design-tokens';
import type { Tenant, TenantRegistry } from '../../tenants';
import type { EmbedSettings, StudioRepository } from '../studio/repository';

/**
 * The tenant that embeds `systemId`: the tenant that owns it, as its own (default) system or one of its variants, and
 * only once the tenant has its own system (a tenant still on the built-in Default cannot embed at all). The built-in
 * Default belongs to no tenant. Other tenants' systems never resolve to this one: ids are unique across tenants.
 */
export function embedOwner(tenants: readonly Tenant[], systemId: string): Tenant | undefined {
  if (presetList.some((p) => p.id === systemId)) return undefined;
  return tenants.find((t) => t.systemId === t.id && t.systems.includes(systemId));
}

export interface StudioEmbedRegistryOptions {
  tenants: Pick<TenantRegistry, 'all'>;
  repository: Pick<StudioRepository, 'getEmbedSettings' | 'embedSettingsStamp'>;
  allowLocalhost: boolean;
}

export function createStudioEmbedRegistry({ tenants, repository, allowLocalhost }: StudioEmbedRegistryOptions): EmbedTenantRegistry {
  const cache = new Map<string, { stamp: string | undefined; settings: EmbedSettings }>();

  async function settings(tenantId: string): Promise<EmbedSettings> {
    const stamp = await repository.embedSettingsStamp(tenantId);
    const hit = cache.get(tenantId);
    if (hit && hit.stamp === stamp) return hit.settings;
    const loaded = await repository.getEmbedSettings(tenantId);
    cache.set(tenantId, { stamp, settings: loaded });
    return loaded;
  }

  async function toEmbed(tenant: Tenant): Promise<EmbedTenant> {
    const { allowedOrigins, keys } = await settings(tenant.id);
    return {
      tenantId: tenant.id,
      systemId: tenant.systemId,
      systemIds: tenant.systems.filter((s) => s !== tenant.systemId),
      // Re-checked under the server's policy: a stored localhost origin never applies in production.
      allowedOrigins: allowedOrigins.filter((origin) => isAllowedOriginFormat(origin, { allowLocalhost })),
      keys: keys.map(({ id, sha256 }) => ({ id, sha256 })),
    };
  }

  return {
    async byId(tenantId) {
      const all = await tenants.all();
      const tenant = all.find((t) => t.id === tenantId);
      return tenant && embedOwner(all, tenant.systemId) === tenant ? toEmbed(tenant) : undefined;
    },
    async bySystem(systemId) {
      const owner = embedOwner(await tenants.all(), systemId);
      return owner && toEmbed(owner);
    },
  };
}
