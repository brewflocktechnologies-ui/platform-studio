/**
 * MongoDB StudioRepository: the same contract as `FsStudioRepository` (studio/fs-repository.ts).
 *   studio_tenants    one document per tenant record            (mutable)
 *   studio_drafts     one per system                            (mutable)
 *   studio_versions   one per `<system>@<version>`              (immutable: a second insert fails)
 *   studio_embed      one per tenant, with a `rev` stamp        (mutable, written under a lock)
 *   studio_locks      exclusive locks across instances
 *   studio_meta       the `tenants` revision (the registry's cache stamp)
 * Records are stored as one JSON string each (see client.ts).
 *
 * Locks: an in-process queue per name, then a lock document created with its name as `_id`, so another instance
 * (or the recompile CLI) waits too. A lock past `staleLockMs` is taken over (its holder crashed); a live holder pushes
 * its expiry forward while it works, and release deletes the document only if it still holds the holder's own token.
 * The expiry is compared with this process's clock: instances are assumed to agree to within a few seconds.
 */
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { assertValidSystemId, assertValidVersion } from '@brewflocktechnologies-ui/design-tokens';
import { normalizeTenant, tenantProblems, withSystem, type Tenant, type TenantRecord } from '../../tenants';
import { asEmbedSettings, emptyEmbedSettings, LockTimeoutError, type EmbedSettings, type StudioDraft, type StudioRepository, type VersionRecord } from '../studio/repository';
import { isDuplicateKey, openCollections, type DbProvider } from './client';

/** The order a plain `.sort()` gives (UTF-16 code units), stated: ids and versions are ASCII, and the file store sorts the same way. */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface MongoStudioRepositoryOptions {
  /** How long to wait for a lock before giving up. */
  lockTimeoutMs?: number;
  /** A lock older than this without a refresh is considered abandoned by a crashed holder. */
  staleLockMs?: number;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const parse = <T>(data: string) => JSON.parse(data) as T;

export class MongoStudioRepository implements StudioRepository {
  readonly #queues = new Map<string, Promise<unknown>>();
  readonly #lockTimeoutMs: number;
  readonly #staleLockMs: number;

  constructor(
    private readonly db: DbProvider,
    { lockTimeoutMs = 15_000, staleLockMs = 60_000 }: MongoStudioRepositoryOptions = {},
  ) {
    this.#lockTimeoutMs = lockTimeoutMs;
    this.#staleLockMs = staleLockMs;
  }

  #c() {
    return openCollections(this.db);
  }

  /** Moves the tenants stamp: call after every change to a tenant record. */
  async #bumpTenants() {
    await (await this.#c()).meta.updateOne({ _id: 'tenants' }, { $inc: { rev: 1 } }, { upsert: true });
  }

  async #tenants(): Promise<TenantRecord[]> {
    const docs = await (await this.#c()).tenants.find().sort({ _id: 1 }).toArray();
    return docs.map((d) => parse<TenantRecord>(d.data));
  }

  async #putTenant(record: TenantRecord) {
    await (await this.#c()).tenants.replaceOne({ _id: record.id }, { data: JSON.stringify(record) }, { upsert: true });
    await this.#bumpTenants();
  }

  listTenants(): Promise<TenantRecord[]> {
    return this.#tenants();
  }

  async tenantsStamp() {
    const doc = await (await this.#c()).meta.findOne({ _id: 'tenants' });
    return doc ? String(doc.rev) : undefined;
  }

  async saveTenant(record: TenantRecord): Promise<void> {
    const problems = Object.values(tenantProblems(record));
    if (problems.length) throw new Error(`Invalid tenant record: ${problems.join(' ')}`);
    await this.#locked('registry', async () => {
      const existing = (await this.#tenants()).find((t) => t.id === record.id);
      await this.#putTenant({ ...existing, ...record });
    });
  }

  async registerSystem(tenant: Tenant, systemId: string): Promise<void> {
    await this.#locked('registry', async () => {
      const existing = (await this.#tenants()).find((t) => t.id === tenant.id);
      const next = withSystem(normalizeTenant({ ...tenant, ...existing }) as Tenant, systemId);
      const record: TenantRecord = { ...existing, id: tenant.id, ...next };
      const problems = Object.values(tenantProblems(record));
      if (problems.length) throw new Error(`Invalid tenant record: ${problems.join(' ')}`);
      await this.#putTenant(record);
    });
  }

  async deleteTenant(tenantId: string): Promise<void> {
    assertValidSystemId(tenantId);
    await this.#locked('registry', async () => {
      const { deletedCount } = await (await this.#c()).tenants.deleteOne({ _id: tenantId });
      if (deletedCount) await this.#bumpTenants();
    });
  }

  async unregisterSystem(tenantId: string, systemId: string): Promise<void> {
    assertValidSystemId(tenantId);
    assertValidSystemId(systemId);
    await this.#locked('registry', async () => {
      const existing = (await this.#tenants()).find((t) => t.id === tenantId);
      if (!existing?.systems?.includes(systemId)) return;
      await this.#putTenant({ ...existing, systems: existing.systems.filter((s) => s !== systemId) });
    });
  }

  async listSystemIds(tenantId: string): Promise<string[]> {
    assertValidSystemId(tenantId);
    const { drafts, versions } = await this.#c();
    const mine = new RegExp(`^${escapeRegex(tenantId)}(--|$)`);
    const [draftIds, versionIds] = await Promise.all([
      drafts.find({ _id: { $regex: mine } }, { projection: { _id: 1 } }).toArray(),
      versions.distinct('systemId', { systemId: { $regex: mine } }),
    ]);
    return [...new Set([...draftIds.map((d) => d._id), ...versionIds])].sort(byCodeUnit);
  }

  async deleteSystemRecords(systemId: string): Promise<void> {
    assertValidSystemId(systemId);
    const { drafts, versions } = await this.#c();
    await drafts.deleteOne({ _id: systemId });
    await versions.deleteMany({ systemId });
  }

  async deleteEmbedSettings(tenantId: string): Promise<void> {
    assertValidSystemId(tenantId);
    await this.#locked(`embed-${tenantId}`, async () => {
      await (await this.#c()).embed.deleteOne({ _id: tenantId });
    });
  }

  async getDraft(systemId: string) {
    assertValidSystemId(systemId);
    const doc = await (await this.#c()).drafts.findOne({ _id: systemId });
    return doc ? parse<StudioDraft>(doc.data) : undefined;
  }

  async saveDraft(systemId: string, draft: StudioDraft) {
    assertValidSystemId(systemId);
    await (await this.#c()).drafts.replaceOne({ _id: systemId }, { data: JSON.stringify(draft) }, { upsert: true });
  }

  async getVersion(systemId: string, version: string) {
    assertValidSystemId(systemId);
    assertValidVersion(version);
    const doc = await (await this.#c()).versions.findOne({ _id: `${systemId}@${version}` });
    return doc ? parse<VersionRecord>(doc.data) : undefined;
  }

  async saveVersion(systemId: string, record: VersionRecord) {
    assertValidSystemId(systemId);
    assertValidVersion(record.version);
    try {
      await (await this.#c()).versions.insertOne({ _id: `${systemId}@${record.version}`, systemId, data: JSON.stringify(record) });
    } catch (error) {
      if (isDuplicateKey(error)) throw new Error(`${systemId}@${record.version} already has a version record (versions are immutable)`);
      throw error;
    }
  }

  /**
   * The tenant's embed settings; none stored: empty. A document that cannot be used (not JSON, or not shaped as
   * `EmbedSettings`) is moved to `studio_embed_unreadable` (kept for recovery), logged, and read as empty: no origin and
   * no key is allowed until the tenant adds them again (it fails closed), and the Studio and the embed keep working.
   */
  async getEmbedSettings(tenantId: string): Promise<EmbedSettings> {
    assertValidSystemId(tenantId);
    const { embed } = await this.#c();
    const doc = await embed.findOne({ _id: tenantId });
    if (!doc) return emptyEmbedSettings();
    const settings = this.#readEmbed(doc.data);
    if (settings) return settings;
    return this.#locked(`embed-${tenantId}`, () => this.#embedSettingsLocked(tenantId));
  }

  #readEmbed(data: string): EmbedSettings | undefined {
    try {
      return asEmbedSettings(JSON.parse(data));
    } catch {
      return undefined;
    }
  }

  /** `getEmbedSettings` for a caller that holds the tenant's embed lock. */
  async #embedSettingsLocked(tenantId: string): Promise<EmbedSettings> {
    const { embed, embedAside } = await this.#c();
    const doc = await embed.findOne({ _id: tenantId });
    if (!doc) return emptyEmbedSettings();
    const settings = this.#readEmbed(doc.data);
    if (settings) return settings;
    const aside = `${tenantId}.unreadable-${randomUUID()}`;
    await embedAside.insertOne({ _id: aside, data: doc.data });
    await embed.deleteOne({ _id: tenantId });
    console.error(`[studio] the embed settings of ${tenantId} could not be read: set aside as ${aside}; its origins and keys must be added again.`);
    return emptyEmbedSettings();
  }

  async embedSettingsStamp(tenantId: string) {
    assertValidSystemId(tenantId);
    const doc = await (await this.#c()).embed.findOne({ _id: tenantId }, { projection: { rev: 1 } });
    return doc ? String(doc.rev) : undefined;
  }

  async updateEmbedSettings(tenantId: string, update: (current: EmbedSettings) => EmbedSettings): Promise<EmbedSettings> {
    assertValidSystemId(tenantId);
    return this.#locked(`embed-${tenantId}`, async () => {
      const next = update(await this.#embedSettingsLocked(tenantId));
      await (await this.#c()).embed.updateOne({ _id: tenantId }, { $set: { data: JSON.stringify(next) }, $inc: { rev: 1 } }, { upsert: true });
      return next;
    });
  }

  async withLock<T>(systemId: string, work: () => Promise<T>): Promise<T> {
    assertValidSystemId(systemId);
    return this.#locked(`tenant-${systemId}`, work);
  }

  /** In-process FIFO per name, then the cross-instance lock document. */
  async #locked<T>(name: string, work: () => Promise<T>): Promise<T> {
    const previous = this.#queues.get(name) ?? Promise.resolve();
    const run = previous.then(() => this.#withLockDocument(name, work));
    const tail = run.catch(() => undefined);
    this.#queues.set(name, tail);
    try {
      return await run;
    } finally {
      if (this.#queues.get(name) === tail) this.#queues.delete(name);
    }
  }

  async #withLockDocument<T>(name: string, work: () => Promise<T>): Promise<T> {
    const { locks } = await this.#c();
    const deadline = Date.now() + this.#lockTimeoutMs;
    // Ours alone: on release, the document is removed only if it still holds this token.
    const token = randomUUID();
    const expiry = () => new Date(Date.now() + this.#staleLockMs);
    for (;;) {
      try {
        await locks.insertOne({ _id: name, token, expiresAt: expiry() });
        break;
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        // Abandoned by a crashed holder: one waiter's update matches, the others see the new token and keep waiting.
        const taken = await locks.findOneAndUpdate({ _id: name, expiresAt: { $lt: new Date() } }, { $set: { token, expiresAt: expiry() } });
        if (taken) break;
        if (Date.now() > deadline) throw new LockTimeoutError(name);
        await sleep(25);
      }
    }
    // While the work runs, the expiry is pushed forward well inside the stale limit: a slow holder (a long publish) is
    // never taken for a crashed one.
    const heartbeat = setInterval(() => {
      void locks.updateOne({ _id: name, token }, { $set: { expiresAt: expiry() } }).catch(() => undefined);
    }, Math.max(10, Math.floor(this.#staleLockMs / 3)));
    try {
      return await work();
    } finally {
      clearInterval(heartbeat);
      const { deletedCount } = await locks.deleteOne({ _id: name, token });
      if (!deletedCount) console.warn(`[studio] the lock ${name} was taken over while held (the holder stalled past ${this.#staleLockMs} ms); the new holder's lock is left in place.`);
    }
  }
}
