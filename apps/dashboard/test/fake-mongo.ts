/**
 * A small in-memory stand-in for the parts of a MongoDB `Db` the Studio's storage uses: collections of documents with
 * the filters (`_id`, equality, `$lt`, `$nin`, `$regex`) and updates (`$set`, `$inc`, `$setOnInsert`, upsert) it sends.
 * For running the storage's own tests where there is no MongoDB; the suite runs against a real one when MONGO_TEST_URI is set.
 */
import type { Db } from 'mongodb';

type Doc = Record<string, unknown> & { _id?: unknown };
type Filter = Record<string, unknown>;

const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);

function matches(doc: Doc, filter: Filter): boolean {
  return Object.entries(filter).every(([key, want]) => {
    const have = doc[key];
    if (want instanceof RegExp) return typeof have === 'string' && want.test(have);
    if (want && typeof want === 'object' && !(want instanceof Date)) {
      return Object.entries(want as Filter).every(([op, value]) => {
        if (op === '$regex') return typeof have === 'string' && (value as RegExp).test(have);
        if (op === '$lt') return have instanceof Date && have.getTime() < (value as Date).getTime();
        if (op === '$nin') return !(value as unknown[]).includes(have);
        throw new Error(`fake mongo: unsupported operator ${op}`);
      });
    }
    return same(have, want);
  });
}

function apply(doc: Doc, update: Filter, inserting: boolean) {
  for (const [op, fields] of Object.entries(update)) {
    for (const [key, value] of Object.entries(fields as Filter)) {
      if (op === '$set') doc[key] = value;
      else if (op === '$inc') doc[key] = ((doc[key] as number | undefined) ?? 0) + (value as number);
      else if (op === '$setOnInsert') {
        if (inserting) doc[key] = value;
      } else throw new Error(`fake mongo: unsupported update ${op}`);
    }
  }
}

const copy = <T>(doc: T): T => (doc === undefined || doc === null ? doc : ({ ...(doc as object) } as T));

class FakeCollection {
  readonly docs: Doc[] = [];

  async createIndex() {
    return 'index';
  }
  async insertOne(doc: Doc) {
    if (doc._id !== undefined && this.docs.some((d) => d._id === doc._id)) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    this.docs.push(copy(doc));
    return { acknowledged: true, insertedId: doc._id };
  }
  async findOne(filter: Filter) {
    return copy(this.docs.find((d) => matches(d, filter)) ?? null);
  }
  find(filter: Filter = {}) {
    const found = () => this.docs.filter((d) => matches(d, filter)).map(copy);
    const cursor = {
      sort: (order: Record<string, 1 | -1>) => {
        const [[field, direction]] = Object.entries(order) as [string, 1 | -1][];
        const sorted = found().sort((a, b) => (String(a[field]) < String(b[field]) ? -direction : String(a[field]) > String(b[field]) ? direction : 0));
        return { toArray: async () => sorted };
      },
      toArray: async () => found(),
    };
    return cursor;
  }
  async distinct(field: string, filter: Filter = {}) {
    return [...new Set(this.docs.filter((d) => matches(d, filter)).map((d) => d[field]))];
  }
  async countDocuments(filter: Filter = {}) {
    return this.docs.filter((d) => matches(d, filter)).length;
  }
  async updateOne(filter: Filter, update: Filter, options: { upsert?: boolean } = {}) {
    const found = this.docs.find((d) => matches(d, filter));
    if (found) {
      apply(found, update, false);
      return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
    }
    if (!options.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
    const created: Doc = Object.fromEntries(Object.entries(filter).filter(([, v]) => !(v && typeof v === 'object' && !(v instanceof Date))));
    apply(created, update, true);
    this.docs.push(created);
    return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
  }
  async findOneAndUpdate(filter: Filter, update: Filter) {
    const found = this.docs.find((d) => matches(d, filter));
    if (!found) return null;
    const before = copy(found);
    apply(found, update, false);
    return before;
  }
  async replaceOne(filter: Filter, replacement: Doc, options: { upsert?: boolean } = {}) {
    const index = this.docs.findIndex((d) => matches(d, filter));
    if (index >= 0) this.docs[index] = copy({ _id: this.docs[index]!._id, ...replacement });
    else if (options.upsert) this.docs.push(copy({ ...filter, ...replacement }));
    return { matchedCount: index >= 0 ? 1 : 0 };
  }
  async deleteOne(filter: Filter) {
    const index = this.docs.findIndex((d) => matches(d, filter));
    if (index >= 0) this.docs.splice(index, 1);
    return { deletedCount: index >= 0 ? 1 : 0 };
  }
  async deleteMany(filter: Filter) {
    const keep = this.docs.filter((d) => !matches(d, filter));
    const deletedCount = this.docs.length - keep.length;
    this.docs.splice(0, this.docs.length, ...keep);
    return { deletedCount };
  }
}

/** A database whose collections are made on first use. */
export function fakeDb(): Db {
  const collections = new Map<string, FakeCollection>();
  return {
    collection: (name: string) => {
      let c = collections.get(name);
      if (!c) collections.set(name, (c = new FakeCollection()));
      return c;
    },
    dropDatabase: async () => true,
  } as unknown as Db;
}
