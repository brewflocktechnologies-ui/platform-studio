/**
 * What the file store does when the disk answers with something other than "not there": a record that cannot be read or
 * replaced is reported, a half-written file is never left behind, and records that are not there are quietly skipped.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsStudioRepository } from '../src/server/studio/fs-repository';
import { seedInput } from '../src/server/studio/inputs';
import { initech } from './helpers';

let dir: string;
let repo: FsStudioRepository;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ds-faults-'));
  repo = new FsStudioRepository(dir, { lockTimeoutMs: 300, staleLockMs: 60_000 });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('a record that is not a file', () => {
  it('reports a tenants file it cannot read', async () => {
    mkdirSync(join(dir, 'tenants.json'));
    await expect(repo.listTenants()).rejects.toThrow();
  });
  it('reports an embed settings file it cannot read', async () => {
    mkdirSync(join(dir, 'embed'), { recursive: true });
    mkdirSync(join(dir, 'embed', 'initech.json'));
    await expect(repo.getEmbedSettings('initech')).rejects.toThrow();
  });
  it('leaves no temporary file when a record cannot be replaced', async () => {
    await repo.saveTenant(initech);
    rmSync(join(dir, 'tenants.json'));
    mkdirSync(join(dir, 'tenants.json'));
    await expect(repo.saveTenant({ ...initech, name: 'Initech 2' })).rejects.toThrow();
    expect(readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });
  it('reports a version record it cannot write', async () => {
    mkdirSync(join(dir, 'versions', 'initech', '1.0.0.json'), { recursive: true });
    await expect(
      repo.saveVersion('initech', { version: '1.0.0', publishedAt: '2026-11-20T10:00:00.000Z', canonicalVersion: '1.1.0', reason: 'publish', input: seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }) }),
    ).rejects.toThrow();
  });
  it('reports a lock it cannot take for a reason other than being held', async () => {
    writeFileSync(join(dir, 'locks'), 'not a folder');
    await expect(repo.deleteTenant('initech')).rejects.toThrow();
  });
});

describe('records that are not there', () => {
  it('skips deleting and unregistering what does not exist', async () => {
    await repo.deleteTenant('nobody');
    await repo.unregisterSystem('nobody', 'nobody--x');
    await repo.saveTenant(initech);
    await repo.unregisterSystem(initech.id, 'initech--never');
    expect(existsSync(join(dir, 'tenants.json'))).toBe(true);
    expect((await repo.listTenants()).map((t) => t.id)).toEqual([initech.id]);
  });
});
