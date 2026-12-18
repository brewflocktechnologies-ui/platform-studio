import { afterAll, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsStudioRepository } from '../src/server/studio/fs-repository';
import { seedInput } from '../src/server/studio/inputs';
import { LockTimeoutError, type VersionRecord } from '../src/server/studio/repository';
import { initech } from './helpers';

const input = seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' });
const record = (version: string): VersionRecord => ({ version, publishedAt: '2026-11-20T10:00:00.000Z', canonicalVersion: '1.1.0', reason: 'publish', input });

describe('FsStudioRepository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-repo-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const repo = new FsStudioRepository(dir);

  it('stores tenant records; saving the same id updates the given fields; concurrent saves are serialised', async () => {
    expect(await repo.listTenants()).toEqual([]);
    await Promise.all([
      repo.saveTenant(initech),
      repo.saveTenant({ ...initech, id: 'hooli', host: 'hooli.localhost', name: 'Hooli' }),
      repo.saveTenant({ ...initech, id: 'umbrella', host: 'umbrella.localhost', name: 'Umbrella' }),
    ]);
    const before = await repo.tenantsStamp();
    await repo.saveTenant({ id: 'initech', systemId: 'initech' });
    expect(await repo.tenantsStamp()).not.toBe(before);
    const tenants = await repo.listTenants();
    expect(tenants.map((t) => t.id).sort()).toEqual(['hooli', 'initech', 'umbrella']);
    expect(tenants.find((t) => t.id === 'initech')).toEqual({ ...initech, systemId: 'initech' });
    // A seed tenant's record holds only its override.
    await repo.saveTenant({ id: 'acme', systemId: 'acme' });
    expect((await repo.listTenants()).find((t) => t.id === 'acme')).toEqual({ id: 'acme', systemId: 'acme' });
    expect(readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  it('rejects invalid tenant records', async () => {
    await expect(repo.saveTenant({ ...initech, host: 'x.localhost/../../' })).rejects.toThrow(/Invalid tenant record/);
  });

  it('keeps one mutable draft per tenant', async () => {
    expect(await repo.getDraft('initech')).toBeUndefined();
    await repo.saveDraft('initech', { ...input, updatedAt: '1' });
    await repo.saveDraft('initech', { ...input, pins: { light: { 'color.foreground.2': '#333333' } }, updatedAt: '2' });
    expect(await repo.getDraft('initech')).toMatchObject({ updatedAt: '2', pins: { light: { 'color.foreground.2': '#333333' } } });
  });

  it('version records are immutable', async () => {
    await repo.saveVersion('initech', record('1.0.0'));
    await expect(repo.saveVersion('initech', { ...record('1.0.0'), reason: 'recompile' })).rejects.toThrow(/immutable/);
    expect(await repo.getVersion('initech', '1.0.0')).toEqual(record('1.0.0'));
    expect(await repo.getVersion('initech', '9.9.9')).toBeUndefined();
  });

  it('never builds a path from an invalid id or version', async () => {
    await expect(repo.getDraft('../../etc')).rejects.toThrow(/Invalid design-system id/);
    await expect(repo.saveDraft('a/b', { ...input, updatedAt: '1' })).rejects.toThrow(/Invalid design-system id/);
    await expect(repo.getVersion('initech', '../1.0.0')).rejects.toThrow(/Invalid design-system version/);
    expect(existsSync(join(dir, '..', 'etc.json'))).toBe(false);
  });

  it('a corrupt record file is an error, not silently empty', async () => {
    writeFileSync(join(dir, 'tenants.json'), '{ not json');
    await expect(repo.listTenants()).rejects.toThrow(SyntaxError);
    expect(readFileSync(join(dir, 'tenants.json'), 'utf8')).toBe('{ not json');
  });

  it('withLock serialises work per tenant within a process, and across instances (processes) by lock file', async () => {
    const other = new FsStudioRepository(dir);
    const events: string[] = [];
    const work = (name: string) => async () => {
      events.push(`${name} start`);
      await new Promise((r) => setTimeout(r, 30));
      events.push(`${name} end`);
      return name;
    };
    expect(await Promise.all([repo.withLock('initech', work('a')), other.withLock('initech', work('b')), repo.withLock('initech', work('c'))])).toEqual(['a', 'b', 'c']);
    for (let i = 0; i < events.length; i += 2) expect(events[i + 1]).toBe(events[i].replace('start', 'end'));
    // A failing holder releases the lock (in-process queue and lock file).
    await expect(repo.withLock('initech', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(await repo.withLock('initech', async () => 'free')).toBe('free');
    expect(readdirSync(join(dir, 'locks'))).toEqual([]);
  });

  it('a lock held elsewhere times out with LockTimeoutError; a stale lock (crashed holder) is taken over', async () => {
    const quick = new FsStudioRepository(dir, { lockTimeoutMs: 100, staleLockMs: 60_000 });
    mkdirSync(join(dir, 'locks'), { recursive: true });
    const file = join(dir, 'locks', 'tenant-hooli.lock');
    writeFileSync(file, '{}');
    await expect(quick.withLock('hooli', async () => 'never')).rejects.toBeInstanceOf(LockTimeoutError);
    const old = new Date(Date.now() - 120_000);
    utimesSync(file, old, old);
    expect(await quick.withLock('hooli', async () => 'recovered')).toBe('recovered');
    expect(existsSync(file)).toBe(false);
  });
});

describe('FsStudioRepository: a slow holder keeps its lock', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-repo-lock-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('a holder working longer than the stale limit refreshes its lock, so another process waits instead of taking it', async () => {
    // Two instances: two processes sharing the lock files.
    const a = new FsStudioRepository(dir, { lockTimeoutMs: 5_000, staleLockMs: 300 });
    const b = new FsStudioRepository(dir, { lockTimeoutMs: 5_000, staleLockMs: 300 });
    const order: string[] = [];
    const first = a.withLock('hooli', async () => {
      order.push('a starts');
      await sleep(1_000);
      order.push('a ends');
    });
    await sleep(100);
    const second = b.withLock('hooli', async () => order.push('b runs'));
    await Promise.all([first, second]);
    expect(order).toEqual(['a starts', 'a ends', 'b runs']);
  });

  it('a holder whose lock was taken over (it stalled) leaves the new holder’s lock file in place', async () => {
    const a = new FsStudioRepository(dir, { lockTimeoutMs: 5_000, staleLockMs: 60_000 });
    const file = join(dir, 'locks', 'tenant-umbrella.lock');
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await a.withLock('umbrella', async () => {
      // Another process decided this lock was abandoned and took it.
      writeFileSync(file, JSON.stringify({ token: 'someone-else' }));
    });
    expect(readFileSync(file, 'utf8')).toContain('someone-else');
    expect(warned).toHaveBeenCalledWith(expect.stringContaining('tenant-umbrella'));
    warned.mockRestore();
    rmSync(file);
  });
});

describe('FsStudioRepository: unreadable embed settings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-repo-embed-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const repo = new FsStudioRepository(dir);
  const embedDir = join(dir, 'embed');
  const errors = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

  for (const [what, content] of [
    ['corrupt JSON', '{ not json'],
    ['valid JSON of the wrong shape', '{"widget": 5}'],
    ['origins that are not strings', '{"allowedOrigins": [1], "keys": []}'],
    ['a key without its hash', '{"allowedOrigins": [], "keys": [{"id": "k1"}]}'],
  ] as const) {
    it(`${what}: set aside (kept for recovery), logged, and read as empty, so nothing is allowed (fails closed)`, async () => {
      const logged = errors();
      mkdirSync(embedDir, { recursive: true });
      writeFileSync(join(embedDir, 'hooli.json'), content);

      expect(await repo.getEmbedSettings('hooli')).toEqual({ allowedOrigins: [], keys: [] });

      expect(existsSync(join(embedDir, 'hooli.json'))).toBe(false);
      const aside = readdirSync(embedDir).filter((name) => name.startsWith('hooli.json.corrupt-'));
      expect(aside).toHaveLength(1);
      expect(readFileSync(join(embedDir, aside[0]!), 'utf8')).toBe(content);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('hooli.json.corrupt-'));
      rmSync(join(embedDir, aside[0]!));
      logged.mockRestore();
    });
  }

  it('a change to an unreadable file starts from empty settings, and the bad file is kept aside', async () => {
    const logged = errors();
    mkdirSync(embedDir, { recursive: true });
    writeFileSync(join(embedDir, 'umbrella.json'), '{ not json');
    const next = await repo.updateEmbedSettings('umbrella', (current) => ({ ...current, allowedOrigins: [...current.allowedOrigins, 'https://umbrella.example'] }));
    expect(next).toEqual({ allowedOrigins: ['https://umbrella.example'], keys: [] });
    expect(await repo.getEmbedSettings('umbrella')).toEqual(next);
    expect(readdirSync(embedDir).filter((name) => name.startsWith('umbrella.json.corrupt-'))).toHaveLength(1);
    logged.mockRestore();
  });

  it('valid settings are read as they are', async () => {
    const settings = { allowedOrigins: ['https://a.example'], keys: [{ id: 'k1', sha256: 'a'.repeat(64), createdAt: '2026-12-11T00:00:00.000Z' }], widget: { chat: {} }, systemWidgets: {} };
    mkdirSync(embedDir, { recursive: true });
    writeFileSync(join(embedDir, 'initech.json'), JSON.stringify(settings));
    expect(await repo.getEmbedSettings('initech')).toEqual(settings);
  });
});
