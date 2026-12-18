/**
 * Server state behind the session exchange (`POST /api/embed/session`):
 *   - a replay guard: each token's `jti` opens at most one panel session;
 *   - the panel sessions: an opaque random id → who and until when. The panel
 *     keeps the id in memory for its chat API calls; the JWT is not reused.
 * The in-memory implementations are bounded and per process. A multi-instance
 * deployment backs both interfaces with a shared store (e.g. Redis with TTLs).
 * All times are seconds since the epoch.
 */

export interface ReplayGuard {
  /**
   * Records `jti` until `exp`. True the first time it is seen; false if it was
   * already used. Throws `ReplayGuardFullError` when it can't record it.
   */
  consume(jti: string, exp: number): Promise<boolean>;
}

/** The guard is full of unexpired ids: refusing is safer than forgetting one (which would allow a replay). */
export class ReplayGuardFullError extends Error {
  constructor() {
    super('[embed-auth] replay guard is full');
    this.name = 'ReplayGuardFullError';
  }
}

export interface EmbedSessionRecord {
  tenant: string;
  /** The tenant key that minted the session's token (revoking it ends the session). */
  tenantKeyId: string;
  sub: string;
  name?: string;
  /** The host origin the panel is bound to. */
  origin: string;
  /** When the session ends: the token's `exp`. */
  exp: number;
}

export interface EmbedSessionStore {
  /** Stores the record and returns a new opaque session id. */
  create(record: EmbedSessionRecord): Promise<string>;
  /** The live session for `id`, or undefined (unknown or expired). */
  get(id: string): Promise<EmbedSessionRecord | undefined>;
}

interface StoreOptions {
  /** Bound on stored entries. */
  maxEntries?: number;
  /** Seconds since the epoch; tests only. */
  now?: () => number;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Deletes expired entries, oldest-inserted first; a full sweep only when still over the bound. */
function prune<V extends { exp: number }>(map: Map<string, V>, now: number, maxEntries: number): void {
  for (const [key, value] of map) {
    if (value.exp > now) break;
    map.delete(key);
  }
  if (map.size < maxEntries) return;
  for (const [key, value] of map) if (value.exp <= now) map.delete(key);
}

export class InMemoryReplayGuard implements ReplayGuard {
  readonly #used = new Map<string, { exp: number }>();
  readonly #maxEntries: number;
  readonly #now: () => number;

  constructor({ maxEntries = 100_000, now = nowSeconds }: StoreOptions = {}) {
    this.#maxEntries = maxEntries;
    this.#now = now;
  }

  async consume(jti: string, exp: number): Promise<boolean> {
    prune(this.#used, this.#now(), this.#maxEntries);
    if (this.#used.has(jti)) return false;
    if (this.#used.size >= this.#maxEntries) throw new ReplayGuardFullError();
    this.#used.set(jti, { exp });
    return true;
  }
}

/** 32 random bytes, base64url: an unguessable, opaque session id. */
function newSessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/={1,2}$/, '');
}

export class InMemoryEmbedSessionStore implements EmbedSessionStore {
  readonly #sessions = new Map<string, EmbedSessionRecord>();
  readonly #maxEntries: number;
  readonly #now: () => number;

  constructor({ maxEntries = 100_000, now = nowSeconds }: StoreOptions = {}) {
    this.#maxEntries = maxEntries;
    this.#now = now;
  }

  async create(record: EmbedSessionRecord): Promise<string> {
    prune(this.#sessions, this.#now(), this.#maxEntries);
    // Still full of live sessions: end the oldest rather than refuse a new one.
    if (this.#sessions.size >= this.#maxEntries) this.#sessions.delete(this.#sessions.keys().next().value!);
    const id = newSessionId();
    this.#sessions.set(id, { ...record });
    return id;
  }

  async get(id: string): Promise<EmbedSessionRecord | undefined> {
    const record = this.#sessions.get(id);
    if (!record || record.exp <= this.#now()) return undefined;
    return { ...record };
  }
}
