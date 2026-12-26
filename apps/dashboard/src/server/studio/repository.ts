/**
 * Studio persistence. Published artifacts are frozen output and do not carry the
 * input they were compiled from, so the Studio keeps that input here: per tenant
 * a mutable draft, and an immutable record per published version (what the
 * recompile on a canonical minor replays). Tenant records live here too, so the
 * tenant registry is data (see tenants.ts).
 *
 * The storage vendor is deferred (proposal 001 §0): everything goes through
 * `StudioRepository`; `FsStudioRepository` (fs-repository.ts) is the first implementation.
 */
import type { EmbedWidget } from '@ds/embed/config';
import type { CompileInput, ImportInput, ModeValues, TokenMapping } from '@brewflocktechnologies-ui/design-tokens/compile';
import type { Tenant, TenantRecord } from '../../tenants';
import type { FontStackId } from '../../studio/options';

/** How the draft was started (UI provenance; the compiler only sees `source`). */
export const studioFlows = ['template', 'seed', 'dtcg', 'shadcn'] as const;
export type StudioFlow = (typeof studioFlows)[number];

/** One file of an uploaded family: the file is in the font store under its SHA-256. */
export interface FontFaceRef {
  sha256: string;
  /** `font-weight` descriptor: one weight (`700`) or a variable range (`100 900`). Absent: the CSS default, 400. */
  weight?: string;
  /** `font-style` descriptor. Absent: `normal`. */
  style?: 'normal' | 'italic';
}

/** An uploaded web font family: one file, or one file per weight and style. */
export interface FontRef {
  /** Display name; the CSS family is namespaced as `ds-<tenant>-<slug of name>`. */
  name: string;
  /** The first file. Kept for records written before families had several (read them with `fontFaces`). */
  sha256: string;
  /** Every file of the family. Absent in records written before: then the family is the one file in `sha256`. */
  faces?: FontFaceRef[];
  /** System stack used until (and if) the font loads. */
  fallback: FontStackId;
  /** When the uploader attested a web-embedding licence. */
  attestedAt: string;
}

/** Everything needed to compile a tenant's design system again. */
export interface StudioInput {
  flow: StudioFlow;
  /** A variant system's display name (the manifest label is "<tenant name> - <label>"); unused for the tenant's default system. */
  label?: string;
  /** Preset whose values fill what the source does not provide. */
  extends?: string;
  source: ImportInput;
  /** DTCG sources: `{ canonical name: source path }`, identity entries included. */
  mapping?: TokenMapping;
  generate?: CompileInput['generate'];
  /** Values the tenant pinned (contrast fixes): authored, so regeneration keeps them. */
  pins?: ModeValues;
  font?: FontRef;
}

export interface StudioDraft extends StudioInput {
  updatedAt: string;
}

export interface VersionRecord {
  version: string;
  publishedAt: string;
  /** The canonical contract version it was compiled against. */
  canonicalVersion: string;
  reason: 'publish' | 'recompile';
  input: StudioInput;
}

/** A tenant secret's record: never the secret, only its SHA-256 (`hashTenantSecret`). */
export interface EmbedKeyRecord {
  id: string;
  sha256: string;
  createdAt: string;
}

/** Where a tenant's chat may be embedded, and the keys its backend authenticates with. */
export interface EmbedSettings {
  /** Exact origins (https; http://localhost only in development). Also the panel's frame-ancestors. */
  allowedOrigins: string[];
  /** Active keys: several at once, so a secret can be rotated without downtime. */
  keys: EmbedKeyRecord[];
  /** The chat widget's customisation of the tenant's own (default) design system (the Customisation page), written into its snippet; absent: the defaults. */
  widget?: EmbedWidget;
  /** Each published variant's own customisation (`<tenant>--<variant>` ids); a variant without one uses `widget`. */
  systemWidgets?: Record<string, EmbedWidget>;
  /**
   * Set once the Studio has saved or reset the tenant's chat widget settings, even to the defaults (which are then stored as
   * none). From then on the live widget takes its settings from the Studio (`/api/embed/config`); before, the snippet's own
   * attributes apply, so a hand-written snippet keeps working.
   */
  widgetSaved?: true;
}

export const emptyEmbedSettings = (): EmbedSettings => ({ allowedOrigins: [], keys: [] });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` if it has the shape of `EmbedSettings` (origins are strings, keys have an id, hash and date, widgets are objects). */
export function asEmbedSettings(value: unknown): EmbedSettings | undefined {
  if (!isObject(value)) return undefined;
  const { allowedOrigins, keys, widget, systemWidgets } = value;
  if (!Array.isArray(allowedOrigins) || !allowedOrigins.every((origin) => typeof origin === 'string')) return undefined;
  const isKey = (key: unknown) => isObject(key) && typeof key.id === 'string' && typeof key.sha256 === 'string' && typeof key.createdAt === 'string';
  if (!Array.isArray(keys) || !keys.every(isKey)) return undefined;
  if (widget !== undefined && !isObject(widget)) return undefined;
  if (systemWidgets !== undefined && !(isObject(systemWidgets) && Object.values(systemWidgets).every(isObject))) return undefined;
  return value as unknown as EmbedSettings;
}

/** Thrown by `withLock` when another holder keeps the tenant's lock past the wait limit. */
export class LockTimeoutError extends Error {
  constructor(name: string) {
    super(`Timed out waiting for the Studio lock of "${name}"`);
    this.name = 'LockTimeoutError';
  }
}

export interface StudioRepository {
  /** Stored tenant records (the registry merges them over the seed). */
  listTenants(): Promise<TenantRecord[]>;
  /** A cheap fingerprint of the tenant records, which changes whenever they do (undefined: none stored). */
  tenantsStamp(): Promise<string | undefined>;
  /**
   * Creates the record with this id, or updates the fields given (so a seed tenant's
   * record holds only its overrides, e.g. `{ id, systemId }`).
   */
  saveTenant(record: TenantRecord): Promise<void>;
  /**
   * Records that `systemId` is published for the tenant, atomically with other tenant-record writes:
   * a variant joins `systems`; the tenant's own id becomes its default (`withSystem`). `tenant` is the
   * registry's current view (a seed tenant has no record until now).
   */
  registerSystem(tenant: Tenant, systemId: string): Promise<void>;
  /** Removes the tenant's record, and with it a seed tenant's overrides (a seed tenant itself stays in the registry). Idempotent. */
  deleteTenant(tenantId: string): Promise<void>;
  /** Takes `systemId` out of the tenant record's `systems` (no record, or not listed: nothing to do). */
  unregisterSystem(tenantId: string, systemId: string): Promise<void>;
  /** Ids of the tenant's systems that have a draft or version records: its own and every `<tenant>--<variant>`. */
  listSystemIds(tenantId: string): Promise<string[]>;
  /** Deletes the system's draft and every version record. Idempotent. */
  deleteSystemRecords(systemId: string): Promise<void>;
  /** Deletes the tenant's embed settings: its origins and the hashes of its secrets. Idempotent. */
  deleteEmbedSettings(tenantId: string): Promise<void>;
  getDraft(systemId: string): Promise<StudioDraft | undefined>;
  saveDraft(systemId: string, draft: StudioDraft): Promise<void>;
  getVersion(systemId: string, version: string): Promise<VersionRecord | undefined>;
  /** Immutable: throws if this version already has a record. */
  saveVersion(systemId: string, record: VersionRecord): Promise<void>;
  /**
   * Runs `work` while holding the tenant's exclusive lock, across requests, workers and
   * processes (publish, rollback and recompile take it). Throws `LockTimeoutError` if it
   * cannot be acquired in time.
   */
  withLock<T>(systemId: string, work: () => Promise<T>): Promise<T>;
  /** The tenant's embed settings (empty when none are stored). */
  getEmbedSettings(tenantId: string): Promise<EmbedSettings>;
  /** A cheap fingerprint of the tenant's embed settings, which changes whenever they do. */
  embedSettingsStamp(tenantId: string): Promise<string | undefined>;
  /** Read-modify-write of the tenant's embed settings under a lock, written atomically. */
  updateEmbedSettings(tenantId: string, update: (current: EmbedSettings) => EmbedSettings): Promise<EmbedSettings>;
}
