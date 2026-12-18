/**
 * What the admin themes gallery (`/dashboard/themes`) shows: every registered tenant's design systems (its default,
 * then its variants), each with a few colours per mode. Read from the store, never from a request, and never
 * throws for one broken system: that entry says what is wrong and the rest still list.
 */
import { colorModes, parseArtifacts, type ColorMode, type DesignSystemStore } from '@brewflocktechnologies-ui/design-tokens';
import type { Tenant, TenantRegistry } from '../tenants';

export interface ThemeColors {
  brand: string;
  canvas: string;
  text: string;
}

export interface ThemeEntry {
  tenant: Tenant;
  /** The design system this entry shows: the tenant's default (its own once published, until then the built-in Default) or a variant. */
  systemId: string;
  /** Stable key for ids in the UI: the tenant id for its default system, the system id for a variant. */
  key: string;
  /** True for the tenant's default system, false for a variant (`<tenant>--<variant>`). */
  default: boolean;
  /** The current published version, or undefined when it cannot be read (see `problem`). */
  version?: string;
  /** True once the system is the tenant's own (`systemId` is the tenant's id, or a variant); false while the tenant renders the built-in Default. */
  own: boolean;
  colors?: Record<ColorMode, ThemeColors>;
  /** Why this system cannot be shown. */
  problem?: string;
}

export interface ListThemesOptions {
  tenants: Pick<TenantRegistry, 'all'>;
  store: Pick<DesignSystemStore, 'getCurrent' | 'getVersion'>;
  log?: (message: string, error?: unknown) => void;
}

function baseOf(tenant: Tenant, systemId: string) {
  const isDefault = systemId === tenant.systemId;
  return { tenant, systemId, key: isDefault ? tenant.id : systemId, default: isDefault, own: isDefault ? tenant.systemId === tenant.id : true };
}

async function entryFor(tenant: Tenant, systemId: string, store: ListThemesOptions['store']): Promise<ThemeEntry> {
  const base = baseOf(tenant, systemId);
  const version = await store.getCurrent(systemId);
  if (!version) return { ...base, problem: `${systemId} has no published version` };
  const artifacts = await store.getVersion(systemId, version);
  if (!artifacts) return { ...base, problem: `${systemId}@${version} is missing from the store` };
  const { tokens } = parseArtifacts(artifacts);
  const colors = Object.fromEntries(
    colorModes.map((mode) => [mode, { brand: tokens[mode]['color.brand.background'], canvas: tokens[mode]['color.surface.canvas'], text: tokens[mode]['color.foreground.1'] }]),
  ) as Record<ColorMode, ThemeColors>;
  return { ...base, version, colors };
}

/** Every design system of every registered tenant, in registry order (the seed tenants first), each tenant's default before its variants. */
export async function listThemes({ tenants, store, log = console.error }: ListThemesOptions): Promise<ThemeEntry[]> {
  const entries = (await tenants.all()).flatMap((tenant) => tenant.systems.map((systemId) => ({ tenant, systemId })));
  return Promise.all(
    entries.map(({ tenant, systemId }) =>
      entryFor(tenant, systemId, store).catch((error: unknown) => {
        log(`[themes] cannot read the design system "${systemId}" of "${tenant.id}"`, error);
        return { ...baseOf(tenant, systemId), problem: `${systemId} could not be read` } satisfies ThemeEntry;
      }),
    ),
  );
}
