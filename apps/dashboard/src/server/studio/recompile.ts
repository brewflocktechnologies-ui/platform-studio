/**
 * Recompile on a canonical minor (proposal 001 §2.1, §2.3): every Studio-managed
 * design system's current version (each tenant's own system and its variants) is
 * compiled again from its recorded input and pins against the current canonical
 * contract, published as the next patch version, and made current. Versions
 * already compiled against this canonical version are left alone, so running it
 * twice publishes nothing new. Each system is handled under its Studio lock, so a
 * publish or rollback cannot interleave.
 */
import { canonicalVersion, parseArtifacts, type DesignSystem, type DesignSystemStore } from '@brewflocktechnologies-ui/design-tokens';
import { publish, PublishBlockedError } from '@brewflocktechnologies-ui/design-tokens/compile';
import { isVariantOf, type Tenant, type TenantRegistry } from '../../tenants';
import { compileInputFor } from './inputs';
import type { StudioRepository } from './repository';
import { nextPatch } from './versions';

interface OutcomeBase {
  tenantId: string;
  /** The design system: the tenant's id for its own, `<tenant>--<variant>` for a variant. */
  systemId: string;
}
export type RecompileOutcome =
  | (OutcomeBase & { status: 'published'; from: string; to: string })
  | (OutcomeBase & { status: 'up-to-date'; version: string })
  | (OutcomeBase & { status: 'failed'; from?: string; reason: string });

export interface RecompileDeps {
  store: DesignSystemStore;
  repository: StudioRepository;
  presets: readonly DesignSystem[];
  tenants: Pick<TenantRegistry, 'all'>;
  onCurrentChanged?: (systemId: string) => void;
  now?: () => Date;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function recompileSystem(deps: RecompileDeps, tenant: Tenant, systemId: string): Promise<RecompileOutcome | undefined> {
  const { store, repository, presets, onCurrentChanged, now = () => new Date() } = deps;
  const base = { tenantId: tenant.id, systemId } as const;
  const current = await store.getCurrent(systemId);
  if (!current) return undefined;
  const artifacts = await store.getVersion(systemId, current);
  if (artifacts && parseArtifacts(artifacts).manifest.canonicalVersion === canonicalVersion) {
    return { ...base, status: 'up-to-date', version: current };
  }
  const record = await repository.getVersion(systemId, current);
  if (!record) return { ...base, status: 'failed', from: current, reason: 'no recorded input for the current version' };
  const version = nextPatch(current, await store.listVersions(systemId));
  try {
    // Same order as a Studio publish: the version, then its record, then the pointer.
    await publish(store, compileInputFor(tenant, systemId, version, record.input), {
      presets,
      beforeCurrent: () =>
        repository.saveVersion(systemId, { version, publishedAt: now().toISOString(), canonicalVersion, reason: 'recompile', input: record.input }),
    });
    onCurrentChanged?.(systemId);
    return { ...base, status: 'published', from: current, to: version };
  } catch (err) {
    return { ...base, status: 'failed', from: current, reason: err instanceof PublishBlockedError ? err.message : `recompile failed: ${message(err)}` };
  }
}

/** The Studio-managed systems of a tenant: its own (once it has published it) and its variants. */
function managedSystems(tenant: Tenant): string[] {
  const own = tenant.systemId === tenant.id ? [tenant.id] : [];
  return [...own, ...tenant.systems.filter((s) => isVariantOf(tenant.id, s))];
}

export async function recompileAll(deps: RecompileDeps): Promise<RecompileOutcome[]> {
  const outcomes: RecompileOutcome[] = [];
  for (const tenant of await deps.tenants.all()) {
    for (const systemId of managedSystems(tenant)) {
      try {
        const outcome = await deps.repository.withLock(systemId, () => recompileSystem(deps, tenant, systemId));
        if (outcome) outcomes.push(outcome);
      } catch (err) {
        outcomes.push({ tenantId: tenant.id, systemId, status: 'failed', reason: `recompile failed: ${message(err)}` });
      }
    }
  }
  return outcomes;
}
