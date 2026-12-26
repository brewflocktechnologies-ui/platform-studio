/**
 * The Design System Studio's operations for one tenant: drafts, mapping,
 * contrast fixes, fonts, publish and rollback, plus tenant onboarding.
 *
 * Framework-free (no Next imports), so Server Actions, the recompile CLI and
 * unit tests drive the same code. Callers validate request input first
 * (validation.ts); this layer checks what needs state: the draft's source
 * paths, the gate (through the compiler's own `publish`), existing versions.
 */
import { createHash } from 'node:crypto';
import { parseArtifacts, variantSystemId, type ColorMode, type DesignSystem, type DesignSystemStore } from '@brewflocktechnologies-ui/design-tokens';
import { compileDesignSystem, publish, type CompileResult } from '@brewflocktechnologies-ui/design-tokens/compile';
import { DEFAULT_TENANT, isVariantOf, tenantProblems, variantProblem, type Tenant, type TenantRegistry } from '../../tenants';
import type { FontStackId } from '../../studio/options';
import { canonicalNames } from '../catalog';
import { FONT_NAME_PATTERN, FontQuotaError, fontFaces, sameFace, type FontStore } from './fonts';
import { compileInputFor, mappingFor, mergePins, sourcePaths, templateInput } from './inputs';
import { LockTimeoutError, type FontFaceRef, type FontRef, type StudioDraft, type StudioInput, type StudioRepository, type VersionRecord } from './repository';
import { DEFAULT_BUMP, nextVersion, sortVersionsDescending, type PublishBump } from './versions';

/** An expected failure with a message for the user (bad state, not a bug). */
export class StudioError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StudioError';
  }
}

export interface StudioDeps {
  store: DesignSystemStore;
  repository: StudioRepository;
  fonts: FontStore;
  /** Presets a draft may extend. */
  presets: readonly DesignSystem[];
  tenants: TenantRegistry;
  /** A font file a built-in preset ships (`/fonts/<preset>/<sha256>.woff2` in its manifest), or undefined when it has none. */
  builtInFont?: (presetId: string, sha256: string) => Promise<Uint8Array | undefined>;
  /** The registry's seed tenants: part of the deployment, so never deleted here. Default: Platform only. */
  seed?: readonly Tenant[];
  /** Called after a system's `current` pointer moved (publish, rollback, recompile). */
  onCurrentChanged?: (systemId: string) => void;
  now?: () => Date;
  log?: (message: string, error?: unknown) => void;
}

export interface DraftCompile {
  draft: StudioDraft;
  /** Compiled as the version a minor publish would get. */
  result: CompileResult;
}

export interface VersionRow {
  version: string;
  current: boolean;
  /** Absent for versions published outside the Studio. */
  record?: Pick<VersionRecord, 'publishedAt' | 'canonicalVersion' | 'reason'>;
}

/** Compiles kept per process, keyed by content: page renders and actions on an unchanged draft reuse them. */
const COMPILE_CACHE_SIZE = 32;

const withoutTimestamp = ({ updatedAt: _, ...input }: StudioDraft): StudioInput => input;
/** At most this many design systems per tenant. */
const MAX_TENANT_SYSTEMS = 20;
const shaOfFontSrc = (src: string) => /\/([0-9a-f]{64})\.woff2$/.exec(src)?.[1];

export function createStudio({ store, repository, fonts, presets, tenants, builtInFont, seed = [DEFAULT_TENANT], onCurrentChanged, now = () => new Date(), log = console.error }: StudioDeps) {
  const compiled = new Map<string, Promise<CompileResult>>();

  /** Compiles `input` as the design system `systemId` of `tenant`, at `version`, reusing an identical earlier compile. */
  function compile(tenant: Tenant, systemId: string, version: string, input: StudioInput): Promise<CompileResult> {
    const key = createHash('sha256').update(JSON.stringify([tenant.id, tenant.name, systemId, version, input])).digest('hex');
    let result = compiled.get(key);
    if (result) {
      compiled.delete(key); // re-insert: most recently used last
    } else {
      result = compileDesignSystem(compileInputFor(tenant, systemId, version, input), { presets });
      result.catch(() => compiled.delete(key));
    }
    compiled.set(key, result);
    while (compiled.size > COMPILE_CACHE_SIZE) compiled.delete(compiled.keys().next().value!);
    return result;
  }

  async function requireDraft(systemId: string): Promise<StudioDraft> {
    const draft = await repository.getDraft(systemId);
    if (!draft) throw new StudioError('Start a draft first: pick a template, use the brand wizard or import a design system.');
    return draft;
  }

  /**
   * The web font a built-in preset ships (Default's Brewflock Sans), as the base font of a draft started from it: its files
   * are copied into the system's own font store, so the draft publishes them under its own family like an uploaded font.
   * Undefined when the preset has no font, its files are not at hand or the quota refuses them: the draft then starts without one.
   */
  async function presetFont(presetId: string, systemId: string): Promise<FontRef | undefined> {
    const declared = presets.find((p) => p.manifest.id === presetId)?.manifest.fonts;
    if (!declared?.length || !builtInFont) return undefined;
    const name = declared[0]!.family
      .slice(`ds-${presetId}-`.length)
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    if (!FONT_NAME_PATTERN.test(name)) return undefined;
    try {
      const faces: FontFaceRef[] = [];
      for (const font of declared) {
        const sha = shaOfFontSrc(font.src);
        const bytes = sha ? await builtInFont(presetId, sha) : undefined;
        if (!bytes) return undefined;
        faces.push({ sha256: await fonts.putDraft(systemId, bytes), ...(font.weight ? { weight: font.weight } : {}), ...(font.style ? { style: font.style } : {}) });
      }
      return { name, sha256: faces[0]!.sha256, ...(faces.length > 1 || faces[0]!.weight || faces[0]!.style ? { faces } : {}), fallback: 'system', attestedAt: now().toISOString() };
    } catch (error) {
      if (!(error instanceof FontQuotaError)) log(`[studio] the font of preset "${presetId}" could not be copied`, error);
      return undefined;
    }
  }

  const saveDraft = (systemId: string, input: StudioInput) => repository.saveDraft(systemId, { ...input, updatedAt: now().toISOString() });

  async function compileAsNextVersion(tenant: Tenant, systemId: string, draft: StudioDraft): Promise<DraftCompile> {
    const version = nextVersion(await store.listVersions(systemId), DEFAULT_BUMP);
    return { draft, result: await compile(tenant, systemId, version, withoutTimestamp(draft)) };
  }

  /** Publish and rollback for one design system run one at a time, across workers and processes. */
  async function locked<T>(systemId: string, work: () => Promise<T>): Promise<T> {
    try {
      return await repository.withLock(systemId, work);
    } catch (error) {
      if (error instanceof LockTimeoutError) throw new StudioError('Another publish or rollback of this design system is in progress. Try again in a moment.');
      throw error;
    }
  }

  /**
   * Deletes the system's font files that neither the draft nor any published version
   * uses (the manifests are the source of truth for published fonts). Best effort:
   * a failure is logged, never surfaced, because the operation itself succeeded.
   */
  async function collectFonts(systemId: string): Promise<void> {
    try {
      const keep = new Set<string>();
      const draftFont = (await repository.getDraft(systemId))?.font;
      for (const face of draftFont ? fontFaces(draftFont) : []) keep.add(face.sha256);
      for (const version of await store.listVersions(systemId)) {
        const artifacts = await store.getVersion(systemId, version);
        if (!artifacts) continue;
        for (const font of parseArtifacts(artifacts).manifest.fonts ?? []) {
          const sha = shaOfFontSrc(font.src);
          if (sha) keep.add(sha);
        }
      }
      await fonts.retain(systemId, keep);
    } catch (error) {
      log(`[studio] font clean-up for "${systemId}" failed`, error);
    }
  }

  /** Removes everything stored for one design system (the caller holds its lock): published versions, drafts, records, fonts. */
  async function removeSystemData(systemId: string): Promise<void> {
    await store.removeSystem(systemId);
    await repository.deleteSystemRecords(systemId);
    await fonts.retain(systemId, new Set());
    onCurrentChanged?.(systemId);
  }

  return {
    /**
     * The design system a request may act on, or undefined (refuse it). Never trusts the id: the tenant's own
     * (default) system when none is named; else one of the tenant's registered systems; else a well-formed
     * variant of this tenant (`<tenant>--<name>`) that already has a draft (being created, not published yet).
     * Built-in ids and every other tenant's ids are never returned.
     */
    async resolveSystem(tenant: Tenant, requested: string | null | undefined): Promise<string | undefined> {
      if (requested === undefined || requested === null || requested === '' || requested === tenant.id) return tenant.id;
      if (!isVariantOf(tenant.id, requested)) return undefined;
      if (tenant.systems.includes(requested)) return requested;
      return (await repository.getDraft(requested)) ? requested : undefined;
    },

    /** The draft compiled as the next version, or undefined when there is no draft. */
    async compileDraft(tenant: Tenant, systemId: string): Promise<DraftCompile | undefined> {
      const draft = await repository.getDraft(systemId);
      return draft && compileAsNextVersion(tenant, systemId, draft);
    },

    /** Compiles an input without saving it (the seed wizard's live preview). */
    async preview(tenant: Tenant, systemId: string, input: StudioInput): Promise<CompileResult> {
      try {
        return await compile(tenant, systemId, '0.0.0', input);
      } catch (error) {
        log('[studio] preview compile failed', error);
        throw new StudioError('The preview could not be compiled. Try other values.');
      }
    },

    /** Replaces the draft's source. Pins and mapping belonged to the old source and are dropped; the font and the label are kept. */
    async startDraft(_tenant: Tenant, systemId: string, input: StudioInput): Promise<void> {
      const previous = await repository.getDraft(systemId);
      // A template starts from the preset as it is, font included; an uploaded font is kept over it.
      const font = previous?.font ?? (input.flow === 'template' && input.extends ? await presetFont(input.extends, systemId) : undefined);
      await saveDraft(systemId, {
        ...input,
        ...(font ? { font } : {}),
        ...(input.label === undefined && previous?.label !== undefined ? { label: previous.label } : {}),
      });
    },

    /**
     * Starts the draft of a new variant system `<tenant>--<variant>` from the Default template. Nothing is published
     * or registered until its first publish, so an abandoned draft changes nothing the tenant serves.
     */
    async createSystem(tenant: Tenant, variant: string, label: string): Promise<string> {
      const problem = variantProblem(tenant.id, variant);
      if (problem) throw new StudioError(`The name "${variant}" cannot be used: ${problem}`);
      const systemId = variantSystemId(tenant.id, variant);
      if (tenant.systems.includes(systemId) || (await repository.getDraft(systemId))) throw new StudioError(`A design system named "${variant}" already exists.`);
      if (tenant.systems.length >= MAX_TENANT_SYSTEMS) throw new StudioError(`A tenant can have at most ${MAX_TENANT_SYSTEMS} design systems.`);
      const font = await presetFont('default', systemId);
      await saveDraft(systemId, { ...templateInput('default'), ...(font ? { font } : {}), label });
      return systemId;
    },

    /** Changes a variant's display label. It reaches the published manifest with the variant's next publish. */
    async renameSystem(tenant: Tenant, systemId: string, label: string): Promise<void> {
      if (!isVariantOf(tenant.id, systemId)) throw new StudioError(`The tenant's own design system is named after the tenant: rename ${tenant.name} instead.`);
      await saveDraft(systemId, { ...withoutTimestamp(await requireDraft(systemId)), label });
    },

    /**
     * Deletes a variant for good: its draft, its version records, every published version (the store), its fonts, its own
     * chat widget settings and its place in the tenant's list. The tenant's own (default) system is deleted with the tenant, never alone. Visitors who
     * picked it fall back to the tenant's default; an embed snippet naming it stops working.
     */
    async deleteSystem(tenant: Tenant, systemId: string): Promise<void> {
      if (!isVariantOf(tenant.id, systemId)) throw new StudioError("A tenant's own design system cannot be deleted on its own: delete the tenant to remove it.");
      await locked(systemId, async () => {
        await removeSystemData(systemId);
        // Its own chat widget settings go with it: a variant created later under the same name starts from none.
        await repository.updateEmbedSettings(tenant.id, ({ systemWidgets, ...rest }) => {
          const others = Object.entries(systemWidgets ?? {}).filter(([id]) => id !== systemId);
          return others.length ? { ...rest, systemWidgets: Object.fromEntries(others) } : rest;
        });
        await repository.unregisterSystem(tenant.id, systemId);
      });
      tenants.invalidate();
    },

    /** Maps the draft's non-canonical source paths (`{ path: canonical name }`); unlisted paths stay unmapped. */
    async setMapping(_tenant: Tenant, systemId: string, choices: Record<string, string>): Promise<void> {
      const draft = await requireDraft(systemId);
      const { other } = sourcePaths(draft.source);
      if (other.length === 0) throw new StudioError('This draft has no unmapped source tokens.');
      const targets = new Map<string, string>();
      for (const [path, canonical] of Object.entries(choices)) {
        if (!other.includes(path)) throw new StudioError(`"${path}" is not an unmapped token of this source.`);
        if (!canonicalNames.has(canonical)) throw new StudioError(`"${canonical}" is not a canonical token.`);
        const taken = targets.get(canonical);
        if (taken) throw new StudioError(`"${taken}" and "${path}" are both mapped to ${canonical}.`);
        targets.set(canonical, path);
      }
      await saveDraft(systemId, { ...withoutTimestamp(draft), mapping: mappingFor(draft.source, choices) });
    },

    /** Pins the compiler's joint fix plan: every patched value at once. */
    async applyAllFixes(tenant: Tenant, systemId: string): Promise<void> {
      const draft = await requireDraft(systemId);
      const { result } = await compileAsNextVersion(tenant, systemId, draft);
      const fix = result.report.fix;
      if (!fix) throw new StudioError('Every contrast pair already passes: there is nothing to fix.');
      await saveDraft(systemId, { ...withoutTimestamp(draft), pins: mergePins(draft.pins, fix.patches) });
    },

    /** Pins the suggestion for one failing pair. The value comes from the compiler, never from the request. */
    async applyFix(tenant: Tenant, systemId: string, pair: { mode: ColorMode; fg: string; bg: string }): Promise<void> {
      const draft = await requireDraft(systemId);
      const { result } = await compileAsNextVersion(tenant, systemId, draft);
      const suggestion = result.report.suggestions.find((s) => s.mode === pair.mode && s.fg === pair.fg && s.bg === pair.bg);
      if (!suggestion) throw new StudioError(`No suggested fix for ${pair.fg} on ${pair.bg} (${pair.mode}); it may already pass.`);
      await saveDraft(systemId, { ...withoutTimestamp(draft), pins: mergePins(draft.pins, { [pair.mode]: { [suggestion.token]: suggestion.suggested } }) });
    },

    /**
     * Stores a validated WOFF2 file (private until published) and makes it the draft's base font family. With a `weight` and
     * the family's own name the file is added as one more face of the family (or replaces the face of that weight and
     * style); otherwise it replaces the family with this single file.
     */
    async setFont(
      _tenant: Tenant,
      systemId: string,
      font: { name: string; fallback: FontStackId; bytes: Uint8Array; weight?: string; style?: 'normal' | 'italic' },
    ): Promise<void> {
      const draft = await requireDraft(systemId);
      let sha256: string;
      try {
        sha256 = await fonts.putDraft(systemId, font.bytes);
      } catch (error) {
        if (error instanceof FontQuotaError) throw new StudioError(`${error.message} Fonts no draft or version uses are removed when you publish.`);
        throw error;
      }
      const face: FontFaceRef = { sha256, ...(font.weight ? { weight: font.weight } : {}), ...(font.style ? { style: font.style } : {}) };
      const current = draft.font;
      const joins = current && font.weight && current.name.toLowerCase() === font.name.toLowerCase();
      const faces = joins ? [...fontFaces(current).filter((f) => !sameFace(f, face)), face] : [face];
      // A family of several files names each weight: the file uploaded before weights existed is the regular one.
      const named = faces.length > 1 ? faces.map((f) => ({ ...f, weight: f.weight ?? '400' })) : faces;
      const ref: FontRef = { name: joins ? current.name : font.name, sha256: named[0]!.sha256, ...(named.length > 1 || named[0]!.weight || named[0]!.style ? { faces: named } : {}), fallback: font.fallback, attestedAt: now().toISOString() };
      await saveDraft(systemId, { ...withoutTimestamp(draft), font: ref });
      await collectFonts(systemId);
    },

    /**
     * Publishes the draft as the next `bump` version through the compiler's gated
     * `publish` (throws `PublishBlockedError` when the gate fails). Order, so that a
     * failure at any step never leaves `current` on a version without its input:
     * write the immutable version → make its font public → record its input →
     * move `current` → register the system with the tenant (a variant joins its
     * systems; the tenant's own system also becomes its default, once).
     */
    async publish(tenant: Tenant, systemId: string, bump: PublishBump): Promise<string> {
      return locked(systemId, async () => {
        const draft = await requireDraft(systemId);
        const version = nextVersion(await store.listVersions(systemId), bump);
        const input = withoutTimestamp(draft);
        try {
          await publish(store, compileInputFor(tenant, systemId, version, input), {
            presets,
            beforeCurrent: async ({ system }) => {
              for (const face of input.font ? fontFaces(input.font) : []) await fonts.publish(systemId, face.sha256);
              await repository.saveVersion(systemId, {
                version,
                publishedAt: now().toISOString(),
                canonicalVersion: system.manifest.canonicalVersion,
                reason: 'publish',
                input,
              });
            },
          });
        } catch (error) {
          // Only another process (outside the lock, e.g. a store written directly) can get here.
          if (error instanceof Error && /already published/.test(error.message)) {
            throw new StudioError(`Version ${version} was published meanwhile from elsewhere. Reload the Studio and publish again.`);
          }
          throw error;
        }
        if (!tenant.systems.includes(systemId) || (systemId === tenant.id && tenant.systemId !== tenant.id)) {
          // At the first publish of a system. For the tenant's own system this also switches the default
          // from the built-in once: from now on the tenant renders (and embeds) its own id.
          await repository.registerSystem(tenant, systemId);
          tenants.invalidate();
        }
        onCurrentChanged?.(systemId);
        await collectFonts(systemId);
        return version;
      });
    },

    /** Points the design system at an already published version. */
    async rollback(_tenant: Tenant, systemId: string, version: string): Promise<void> {
      await locked(systemId, async () => {
        if (!(await store.listVersions(systemId)).includes(version)) throw new StudioError(`${version} is not a published version.`);
        await store.setCurrent(systemId, version);
        onCurrentChanged?.(systemId);
      });
    },

    /** Published versions, newest first, with the current one marked. */
    async versions(_tenant: Tenant, systemId: string): Promise<VersionRow[]> {
      const [versions, current] = await Promise.all([store.listVersions(systemId), store.getCurrent(systemId)]);
      return Promise.all(
        sortVersionsDescending(versions).map(async (version) => {
          const record = await repository.getVersion(systemId, version);
          return {
            version,
            current: version === current,
            ...(record ? { record: { publishedAt: record.publishedAt, canonicalVersion: record.canonicalVersion, reason: record.reason } } : {}),
          };
        }),
      );
    },

    /** Registers a tenant host. It renders the platform default until its first publish. */
    async createTenant(fields: Pick<Tenant, 'id' | 'name' | 'host'>): Promise<Tenant> {
      const tenant: Tenant = { ...fields, systemId: DEFAULT_TENANT.systemId, systems: [DEFAULT_TENANT.systemId] };
      const problem = Object.values(tenantProblems(tenant))[0];
      if (problem) throw new StudioError(problem);
      const all = await tenants.all();
      if (all.some((t) => t.id === tenant.id)) throw new StudioError(`A tenant with the id "${tenant.id}" already exists.`);
      if (all.some((t) => t.host === tenant.host)) throw new StudioError(`The host ${tenant.host} already belongs to a tenant.`);
      await repository.saveTenant(tenant);
      tenants.invalidate();
      return tenant;
    },

    /** Changes a tenant's name and host. The id never changes (every design-system id, embed snippet and secret is bound to it). */
    async updateTenant(tenantId: string, fields: Pick<Tenant, 'name' | 'host'>): Promise<Tenant> {
      const all = await tenants.all();
      const current = all.find((t) => t.id === tenantId);
      if (!current) throw new StudioError(`There is no tenant "${tenantId}".`);
      const problem = Object.values(tenantProblems({ id: tenantId, ...fields }))[0];
      if (problem) throw new StudioError(problem);
      if (all.some((t) => t.id !== tenantId && t.host === fields.host)) throw new StudioError(`The host ${fields.host} already belongs to a tenant.`);
      await repository.saveTenant({ id: tenantId, ...fields });
      tenants.invalidate();
      return { ...current, ...fields };
    },

    /**
     * Deletes a tenant and everything it owns: every design system (drafts, version records, published versions, fonts),
     * its embed origins and secrets, and its record. Idempotent per step and the record goes last, so a failure part-way
     * leaves a tenant that can be deleted again. Platform's own seed tenants are part of the deployment and refused.
     */
    async deleteTenant(tenantId: string): Promise<void> {
      const current = (await tenants.all()).find((t) => t.id === tenantId);
      if (!current) throw new StudioError(`There is no tenant "${tenantId}".`);
      if (seed.some((t) => t.id === tenantId)) throw new StudioError(`${current.name} is part of the platform and cannot be deleted.`);
      const owned = (id: string) => id === tenantId || isVariantOf(tenantId, id);
      const ids = new Set<string>([...current.systems, ...(await store.listSystems()), ...(await repository.listSystemIds(tenantId))].filter(owned));
      for (const id of ids) await locked(id, () => removeSystemData(id));
      await repository.deleteEmbedSettings(tenantId);
      await repository.deleteTenant(tenantId);
      tenants.invalidate();
    },
  };
}

export type Studio = ReturnType<typeof createStudio>;
