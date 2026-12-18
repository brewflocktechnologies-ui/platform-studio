/**
 * MongoDB connection and collections for the Studio's storage (DS_STORAGE=mongo).
 *
 *   MONGO_URI   the connection string (required). Never put it in a file in the repository.
 *   MONGO_DB    the database name (default `mvpds`). Use a database of its own: the Studio creates its
 *               collections here and nothing else may share them.
 *
 * One client per server instance, kept on `globalThis` so Next's module reloads and the many short-lived
 * instances of a serverless host reuse their connection. Collections:
 *   ds_versions   published design-system versions (immutable: the _id is `<system>@<version>`)
 *   ds_drafts     design-system drafts
 *   ds_current    the `current` pointer per system, with a revision that moves on every change
 *   studio_*      the Studio repository (tenants, drafts, version records, embed settings, locks, stamps)
 *   font_files    tenant web fonts (content-addressed, draft or public)
 * Studio records are stored as one JSON string (`data`): their keys (canonical token names such as
 * `color.primary`) are dotted, which a document's field names should not be.
 */
import { Binary, MongoClient, type Collection, type Db } from 'mongodb';

type Env = Readonly<Record<string, string | undefined>>;

export interface MongoConfig {
  uri: string;
  dbName: string;
}

export function mongoConfig(env: Env = process.env): MongoConfig {
  const uri = env.MONGO_URI?.trim();
  if (!uri) throw new Error('DS_STORAGE=mongo needs MONGO_URI (the MongoDB connection string)');
  const dbName = (env.MONGO_DB ?? 'mvpds').trim();
  if (!/^[A-Za-z0-9_-]{1,38}$/.test(dbName)) throw new Error('MONGO_DB must be 1 to 38 letters, digits, "_" or "-"');
  return { uri, dbName };
}

export interface Artifact {
  name: string;
  content: string;
}
export interface DsVersionDoc {
  _id: string;
  systemId: string;
  version: string;
  files: Artifact[];
  createdAt: Date;
}
export interface DsDraftDoc {
  _id: string;
  files: Artifact[];
  updatedAt: Date;
}
export interface DsCurrentDoc {
  _id: string;
  version: string;
  rev: number;
}
export interface JsonDoc {
  _id: string;
  data: string;
}
export interface JsonSystemDoc extends JsonDoc {
  systemId: string;
}
export interface EmbedDoc extends JsonDoc {
  rev: number;
}
export interface LockDoc {
  _id: string;
  token: string;
  expiresAt: Date;
}
export interface MetaDoc {
  _id: string;
  rev: number;
}
export interface FontDoc {
  tenantId: string;
  sha256: string;
  scope: 'draft' | 'public';
  size: number;
  bytes: Binary;
}

export interface Collections {
  dsVersions: Collection<DsVersionDoc>;
  dsDrafts: Collection<DsDraftDoc>;
  dsCurrent: Collection<DsCurrentDoc>;
  tenants: Collection<JsonDoc>;
  drafts: Collection<JsonDoc>;
  versions: Collection<JsonSystemDoc>;
  embed: Collection<EmbedDoc>;
  embedAside: Collection<JsonDoc>;
  locks: Collection<LockDoc>;
  meta: Collection<MetaDoc>;
  fonts: Collection<FontDoc>;
}

/** Resolves the database (connecting on first use). */
export type DbProvider = () => Promise<Db>;

const shared = globalThis as typeof globalThis & { __dsMongoClients?: Map<string, Promise<Db>> };

/** The database for `config`, connected once per server instance. A failed connection is not kept. */
export function sharedDb(config: MongoConfig): DbProvider {
  return () => {
    const clients = (shared.__dsMongoClients ??= new Map());
    const key = `${config.dbName}\n${config.uri}`;
    let db = clients.get(key);
    if (!db) {
      db = new MongoClient(config.uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 10_000 }).connect().then((client) => client.db(config.dbName));
      db.catch(() => clients.delete(key));
      clients.set(key, db);
    }
    return db;
  };
}

/** True for the error MongoDB raises when a unique key (an `_id`) already exists. */
export const isDuplicateKey = (error: unknown): boolean => (error as { code?: number } | null)?.code === 11000;

const indexed = new WeakMap<Db, Promise<Collections>>();

function collectionsOf(db: Db): Collections {
  return {
    dsVersions: db.collection('ds_versions'),
    dsDrafts: db.collection('ds_drafts'),
    dsCurrent: db.collection('ds_current'),
    tenants: db.collection('studio_tenants'),
    drafts: db.collection('studio_drafts'),
    versions: db.collection('studio_versions'),
    embed: db.collection('studio_embed'),
    embedAside: db.collection('studio_embed_unreadable'),
    locks: db.collection('studio_locks'),
    meta: db.collection('studio_meta'),
    fonts: db.collection('font_files'),
  };
}

/** The typed collections of the database, with their indexes created (once per database handle). */
export function openCollections(provider: DbProvider): Promise<Collections> {
  return provider().then((db) => {
    let ready = indexed.get(db);
    if (!ready) {
      const c = collectionsOf(db);
      ready = Promise.all([
        c.dsVersions.createIndex({ systemId: 1 }),
        c.versions.createIndex({ systemId: 1 }),
        c.fonts.createIndex({ tenantId: 1, sha256: 1, scope: 1 }, { unique: true }),
      ]).then(() => c);
      ready.catch(() => indexed.delete(db));
      indexed.set(db, ready);
    }
    return ready;
  });
}
