/**
 * Filesystem StudioRepository (Node only), beside the design-system store:
 *   <root>/tenants.json                      { "tenants": TenantRecord[] }
 *   <root>/drafts/<system>.json              StudioDraft      (mutable; a tenant's default system id is the tenant id)
 *   <root>/versions/<system>/<version>.json  VersionRecord    (immutable)
 *   <root>/embed/<tenant>.json               EmbedSettings    (mutable, written under a lock; per tenant)
 * Deleting a system or tenant removes its draft, version records and embed settings (versions are
 * immutable only while the system exists).
 *   <root>/locks/<name>.lock                 exclusive locks  (`wx`, removed on release)
 * Ids and versions are checked with the store's rules before any path is built.
 * Files are written to a temporary sibling and renamed into place, so a crash
 * never leaves a half-written record.
 *
 * Locks: an in-process queue per name, plus a lock file created with `wx` so other
 * workers and processes (the recompile CLI) wait too. A lock file older than
 * `staleLockMs` is taken over (its holder crashed); a live holder refreshes its lock's time while it works, and
 * on release removes the file only if it still holds the holder's own token. Read-modify-write of tenants.json
 * holds the `registry` lock.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { assertValidSystemId, assertValidVersion } from '@ds/tokens';
import { normalizeTenant, tenantProblems, withSystem, type Tenant, type TenantRecord } from '../../tenants';
import { emptyEmbedSettings, LockTimeoutError, type EmbedSettings, type StudioDraft, type StudioRepository, type VersionRecord } from './repository';

async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw err;
  }
}

async function writeJson(file: string, value: unknown, { exclusive = false } = {}): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  if (exclusive) {
    // `wx` fails if the file exists, so an immutable record is never replaced.
    await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
    return;
  }
  const tmp = `${file}.tmp-${randomUUID()}`;
  try {
    await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`);
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` if it has the shape of `EmbedSettings` (origins are strings, keys have an id, hash and date, widgets are objects). */
function asEmbedSettings(value: unknown): EmbedSettings | undefined {
  if (!isObject(value)) return undefined;
  const { allowedOrigins, keys, widget, systemWidgets } = value;
  if (!Array.isArray(allowedOrigins) || !allowedOrigins.every((origin) => typeof origin === 'string')) return undefined;
  const isKey = (key: unknown) => isObject(key) && typeof key.id === 'string' && typeof key.sha256 === 'string' && typeof key.createdAt === 'string';
  if (!Array.isArray(keys) || !keys.every(isKey)) return undefined;
  if (widget !== undefined && !isObject(widget)) return undefined;
  if (systemWidgets !== undefined && !(isObject(systemWidgets) && Object.values(systemWidgets).every(isObject))) return undefined;
  return value as unknown as EmbedSettings;
}

/** An embed settings file that exists but cannot be used: not JSON, or not shaped as `EmbedSettings`. */
const UNREADABLE = Symbol('unreadable');

/** Inode, mtime and size: changes whenever the file is replaced or rewritten. */
export async function fileStamp(file: string): Promise<string | undefined> {
  const s = await stat(file).catch(() => undefined);
  return s && `${s.ino}:${s.mtimeMs}:${s.size}`;
}

export interface FsStudioRepositoryOptions {
  /** How long to wait for a lock before giving up. */
  lockTimeoutMs?: number;
  /** A lock file older than this is considered abandoned by a crashed holder. */
  staleLockMs?: number;
}

export class FsStudioRepository implements StudioRepository {
  readonly #queues = new Map<string, Promise<unknown>>();
  readonly #lockTimeoutMs: number;
  readonly #staleLockMs: number;

  constructor(
    private readonly root: string,
    { lockTimeoutMs = 15_000, staleLockMs = 60_000 }: FsStudioRepositoryOptions = {},
  ) {
    this.#lockTimeoutMs = lockTimeoutMs;
    this.#staleLockMs = staleLockMs;
  }

  #draftFile(systemId: string) {
    assertValidSystemId(systemId);
    return join(this.root, 'drafts', `${systemId}.json`);
  }

  #versionFile(systemId: string, version: string) {
    assertValidSystemId(systemId);
    assertValidVersion(version);
    return join(this.root, 'versions', systemId, `${version}.json`);
  }

  get #tenantsFile() {
    return join(this.root, 'tenants.json');
  }

  async listTenants(): Promise<TenantRecord[]> {
    return (await readJson<{ tenants: TenantRecord[] }>(this.#tenantsFile))?.tenants ?? [];
  }

  tenantsStamp() {
    return fileStamp(this.#tenantsFile);
  }

  async saveTenant(record: TenantRecord): Promise<void> {
    const problems = Object.values(tenantProblems(record));
    if (problems.length) throw new Error(`Invalid tenant record: ${problems.join(' ')}`);
    await this.#locked('registry', async () => {
      const tenants = await this.listTenants();
      const existing = tenants.find((t) => t.id === record.id);
      const others = tenants.filter((t) => t !== existing);
      await writeJson(this.#tenantsFile, { tenants: [...others, { ...existing, ...record }] });
    });
  }

  async registerSystem(tenant: Tenant, systemId: string): Promise<void> {
    await this.#locked('registry', async () => {
      const tenants = await this.listTenants();
      const existing = tenants.find((t) => t.id === tenant.id);
      const others = tenants.filter((t) => t !== existing);
      const next = withSystem(normalizeTenant({ ...tenant, ...existing }) as Tenant, systemId);
      const record: TenantRecord = { ...existing, id: tenant.id, ...next };
      const problems = Object.values(tenantProblems(record));
      if (problems.length) throw new Error(`Invalid tenant record: ${problems.join(' ')}`);
      await writeJson(this.#tenantsFile, { tenants: [...others, record] });
    });
  }

  async deleteTenant(tenantId: string): Promise<void> {
    assertValidSystemId(tenantId);
    await this.#locked('registry', async () => {
      const tenants = await this.listTenants();
      if (!tenants.some((t) => t.id === tenantId)) return;
      await writeJson(this.#tenantsFile, { tenants: tenants.filter((t) => t.id !== tenantId) });
    });
  }

  async unregisterSystem(tenantId: string, systemId: string): Promise<void> {
    assertValidSystemId(tenantId);
    assertValidSystemId(systemId);
    await this.#locked('registry', async () => {
      const tenants = await this.listTenants();
      const existing = tenants.find((t) => t.id === tenantId);
      if (!existing?.systems?.includes(systemId)) return;
      const next: TenantRecord = { ...existing, systems: existing.systems.filter((s) => s !== systemId) };
      await writeJson(this.#tenantsFile, { tenants: tenants.map((t) => (t === existing ? next : t)) });
    });
  }

  async listSystemIds(tenantId: string): Promise<string[]> {
    assertValidSystemId(tenantId);
    const names = new Set<string>();
    for (const name of await readdir(join(this.root, 'drafts')).catch(() => [] as string[])) {
      if (name.endsWith('.json')) names.add(name.slice(0, -'.json'.length));
    }
    for (const name of await readdir(join(this.root, 'versions')).catch(() => [] as string[])) names.add(name);
    return [...names].filter((id) => id === tenantId || id.startsWith(`${tenantId}--`)).sort((a, b) => Number(a > b) - Number(a < b));
  }

  async deleteSystemRecords(systemId: string): Promise<void> {
    await rm(this.#draftFile(systemId), { force: true });
    await rm(join(this.root, 'versions', systemId), { recursive: true, force: true });
  }

  async deleteEmbedSettings(tenantId: string): Promise<void> {
    await this.#locked(`embed-${tenantId}`, () => rm(this.#embedFile(tenantId), { force: true }));
  }

  async getDraft(systemId: string) {
    return readJson<StudioDraft>(this.#draftFile(systemId));
  }

  async saveDraft(systemId: string, draft: StudioDraft) {
    return writeJson(this.#draftFile(systemId), draft);
  }

  async getVersion(systemId: string, version: string) {
    return readJson<VersionRecord>(this.#versionFile(systemId, version));
  }

  async saveVersion(systemId: string, record: VersionRecord) {
    try {
      await writeJson(this.#versionFile(systemId, record.version), record, { exclusive: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new Error(`${systemId}@${record.version} already has a version record (versions are immutable)`);
      }
      throw err;
    }
  }

  #embedFile(tenantId: string) {
    assertValidSystemId(tenantId);
    return join(this.root, 'embed', `${tenantId}.json`);
  }

  /**
   * The tenant's embed settings; none stored: empty. A file that cannot be used (corrupt, or the wrong shape) is set
   * aside as `<tenant>.json.corrupt-<uuid>` (kept for recovery), logged, and read as empty: no origin and no key is
   * allowed until the tenant adds them again (it fails closed), and the Studio and the embed keep working.
   */
  async getEmbedSettings(tenantId: string): Promise<EmbedSettings> {
    const read = await this.#readEmbedFile(this.#embedFile(tenantId));
    if (read !== UNREADABLE) return read ?? emptyEmbedSettings();
    // Set aside under the lock, after reading it again: a writer may have just replaced it.
    return this.#locked(`embed-${tenantId}`, () => this.#embedSettingsLocked(tenantId));
  }

  /** `getEmbedSettings` for a caller that holds the tenant's embed lock. */
  async #embedSettingsLocked(tenantId: string): Promise<EmbedSettings> {
    const file = this.#embedFile(tenantId);
    const read = await this.#readEmbedFile(file);
    if (read !== UNREADABLE) return read ?? emptyEmbedSettings();
    const aside = `${file}.corrupt-${randomUUID()}`;
    await rename(file, aside);
    console.error(`[studio] the embed settings of ${tenantId} could not be read: set aside as ${aside}; its origins and keys must be added again.`);
    return emptyEmbedSettings();
  }

  async #readEmbedFile(file: string): Promise<EmbedSettings | undefined | typeof UNREADABLE> {
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw err;
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return UNREADABLE;
    }
    return asEmbedSettings(value) ?? UNREADABLE;
  }

  embedSettingsStamp(tenantId: string) {
    return fileStamp(this.#embedFile(tenantId));
  }

  async updateEmbedSettings(tenantId: string, update: (current: EmbedSettings) => EmbedSettings): Promise<EmbedSettings> {
    const file = this.#embedFile(tenantId);
    return this.#locked(`embed-${tenantId}`, async () => {
      const next = update(await this.#embedSettingsLocked(tenantId));
      await writeJson(file, next);
      return next;
    });
  }

  async withLock<T>(systemId: string, work: () => Promise<T>): Promise<T> {
    assertValidSystemId(systemId);
    return this.#locked(`tenant-${systemId}`, work);
  }

  /** In-process FIFO per name, then the cross-process lock file. */
  async #locked<T>(name: string, work: () => Promise<T>): Promise<T> {
    const previous = this.#queues.get(name) ?? Promise.resolve();
    const run = previous.then(() => this.#withLockFile(name, work));
    const tail = run.catch(() => undefined);
    this.#queues.set(name, tail);
    try {
      return await run;
    } finally {
      if (this.#queues.get(name) === tail) this.#queues.delete(name);
    }
  }

  async #withLockFile<T>(name: string, work: () => Promise<T>): Promise<T> {
    const file = join(this.root, 'locks', `${name}.lock`);
    await mkdir(dirname(file), { recursive: true });
    const deadline = Date.now() + this.#lockTimeoutMs;
    // Ours alone: on release, the file is removed only if it still holds this token.
    const token = randomUUID();
    for (;;) {
      try {
        await writeFile(file, `${JSON.stringify({ token, pid: process.pid, at: new Date().toISOString() })}\n`, { flag: 'wx' });
        break;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
        const held = await stat(file).catch(() => undefined);
        if (held && Date.now() - held.mtimeMs > this.#staleLockMs) {
          // Abandoned by a crashed holder: move it aside atomically (only one waiter wins), then retry.
          const aside = `${file}.stale-${randomUUID()}`;
          await rename(file, aside).then(
            () => rm(aside, { force: true }),
            () => undefined,
          );
          continue;
        }
        if (Date.now() > deadline) throw new LockTimeoutError(name);
        await sleep(25);
      }
    }
    // While the work runs, the lock's time is refreshed well inside the stale limit: a slow holder (a long publish) is
    // never taken for a crashed one.
    const heartbeat = setInterval(() => {
      const now = new Date();
      void utimes(file, now, now).catch(() => undefined);
    }, Math.max(10, Math.floor(this.#staleLockMs / 3)));
    try {
      return await work();
    } finally {
      clearInterval(heartbeat);
      const held = await readFile(file, 'utf8').catch(() => '');
      if (held.includes(token)) await rm(file, { force: true });
      else console.warn(`[studio] the lock ${name} was taken over while held (the holder stalled past ${this.#staleLockMs} ms); the new holder's lock is left in place.`);
    }
  }
}
