import 'server-only';
import { parseArtifacts, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { DEFAULT_TENANT, seedTenants } from '../tenants';
import { builtInKinds, presets } from './catalog';
import { createCatalogApi } from './catalog-api';
import { catalogToken } from './config';
import { createPublishedResolver } from './published';
import { CURRENT_TTL_SECONDS, fonts, pointerStamp, repository, store, tenantRegistry } from './storage';
import { embedAllowsLocalhost, studioMutationsAllowed } from './embed/config';
import { createEmbedSettingsService } from './studio/embed-settings';
import { builtInFontFile } from './built-in-root';
import { createStudio } from './studio/studio';

export { embedRegistry } from './storage';
export { CURRENT_TTL_SECONDS, fonts, repository, store, tenantRegistry };

/** The version to render for a design system, falling back rather than failing the page. */
export const resolvePublished = createPublishedResolver(store, {
  fallbackId: DEFAULT_TENANT.systemId,
  ttlMs: CURRENT_TTL_SECONDS * 1000,
  missTtlMs: 5_000,
  stamp: pointerStamp,
});

/** A published design system (the built-in default until the tenant's first publish): what the embed renders with it. */
export async function publishedSystem(id: string): Promise<DesignSystem> {
  const { systemId, version } = await resolvePublished(id);
  const artifacts = await store.getVersion(systemId, version).catch(() => undefined);
  return artifacts ? parseArtifacts(artifacts) : presets.find((p) => p.manifest.id === 'default')!;
}

/** Allowed origins and tenant secrets of each tenant's chat embed (the embed auth API reads them). */
export const embedSettings = createEmbedSettingsService({ repository, allowLocalhost: embedAllowsLocalhost(process.env) });

export const studio = createStudio({
  store,
  repository,
  fonts,
  presets,
  builtInFont: (presetId, sha256) => builtInFontFile(presetId, sha256, process.env.DS_BUILTIN_STORE_ROOT),
  tenants: tenantRegistry,
  seed: seedTenants,
  // This worker renders the new version on its next request; others see the pointer's new stamp.
  onCurrentChanged: (systemId) => resolvePublished.invalidate(systemId),
});

/**
 * The all-tenants catalogue (`GET /api/design-systems`). Off unless `DS_CATALOG_TOKEN` is set, and
 * never in production: it is gated like the unauthenticated Studio (see startup.ts).
 */
export const catalogApi = createCatalogApi({
  store,
  tenants: tenantRegistry,
  token: () => (studioMutationsAllowed(process.env) ? catalogToken(process.env) : undefined),
  builtIns: builtInKinds,
});
