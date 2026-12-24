/** The connection settings and the shared, once-per-instance connection (the driver is a stub). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const driver = vi.hoisted(() => ({ connects: 0, fail: false }));
vi.mock('mongodb', () => ({
  Binary: class {},
  MongoClient: class {
    constructor(readonly uri: string) {}
    async connect() {
      driver.connects += 1;
      if (driver.fail) throw new Error('unreachable');
      return { db: (name: string) => ({ name }) };
    }
  },
}));

const { isDuplicateKey, mongoConfig, sharedDb } = await import('../src/server/mongo/client');

beforeEach(() => {
  driver.connects = 0;
  driver.fail = false;
  delete (globalThis as { __dsMongoClients?: unknown }).__dsMongoClients;
});

describe('mongoConfig', () => {
  it('needs a connection string and names the database, with a default', () => {
    expect(() => mongoConfig({})).toThrow('MONGO_URI');
    expect(() => mongoConfig({ MONGO_URI: '  ' })).toThrow('MONGO_URI');
    expect(mongoConfig({ MONGO_URI: ' mongodb://x ' })).toEqual({ uri: 'mongodb://x', dbName: 'mvpds' });
    expect(mongoConfig({ MONGO_URI: 'mongodb://x', MONGO_DB: 'studio_1' }).dbName).toBe('studio_1');
  });
  it('refuses a database name MongoDB would not take', () => {
    expect(() => mongoConfig({ MONGO_URI: 'mongodb://x', MONGO_DB: 'a b' })).toThrow('MONGO_DB');
    expect(() => mongoConfig({ MONGO_URI: 'mongodb://x', MONGO_DB: 'x'.repeat(39) })).toThrow('MONGO_DB');
  });
});

describe('sharedDb', () => {
  it('connects once for the same settings and again for others', async () => {
    const config = { uri: 'mongodb://x', dbName: 'one' };
    const a = sharedDb(config);
    const b = sharedDb(config);
    expect(await a()).toBe(await b());
    expect(driver.connects).toBe(1);
    await sharedDb({ ...config, dbName: 'two' })();
    expect(driver.connects).toBe(2);
  });
  it('does not keep a failed connection', async () => {
    const provider = sharedDb({ uri: 'mongodb://x', dbName: 'one' });
    driver.fail = true;
    await expect(provider()).rejects.toThrow('unreachable');
    driver.fail = false;
    await expect(provider()).resolves.toBeDefined();
    expect(driver.connects).toBe(2);
  });
});

describe('isDuplicateKey', () => {
  it('recognises the duplicate key error and nothing else', () => {
    expect(isDuplicateKey({ code: 11000 })).toBe(true);
    expect(isDuplicateKey({ code: 1 })).toBe(false);
    expect(isDuplicateKey(null)).toBe(false);
  });
});
