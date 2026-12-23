import { describe, expect, it, vi } from 'vitest';
import { createTenantRegistry, findTenantByHost, mergeTenants, seedTenants as appSeed, tenantForHost, tenantProblems, type Tenant } from '../src/tenants';
import { seedTenants } from './helpers';

const initech: Tenant = { id: 'initech', host: 'initech.localhost', systemId: 'initech', systems: ['initech'], name: 'Initech' };

describe('tenant registry', () => {
  it('the app seeds only Platform, which renders the built-in Default; every other tenant is Studio data', () => {
    expect(appSeed).toEqual([{ id: 'platform', host: 'localhost', systemId: 'default', systems: ['default'], name: 'Platform' }]);
  });

  it('a seed tenant’s record holds only its overrides; stored tenants are added', () => {
    const merged = mergeTenants(seedTenants, [{ id: 'acme', systemId: 'acme' }, initech]);
    expect(merged.map((t) => t.id)).toEqual(['platform', 'acme', 'globex', 'initech']);
    expect(merged[1]).toEqual({ ...seedTenants[1], systemId: 'acme', systems: ['acme'] });
  });

  it('skips incomplete, invalid or host-squatting records, and reports them', () => {
    const log = vi.fn();
    const merged = mergeTenants(
      seedTenants,
      [{ id: 'partial', name: 'No host' }, { ...initech, id: 'evil', host: 'acme.localhost' }, { ...initech, systemId: '../x' }, { id: 'acme', host: 'Bad Host' }],
      log,
    );
    // acme's invalid override is ignored (acme keeps its seed record), so evil cannot take its host.
    expect(merged).toEqual([seedTenants[0], seedTenants[1], seedTenants[2]]);
    expect(log).toHaveBeenCalledTimes(4);
  });

  it('rendering falls back to the platform tenant; the Studio lookup never does', () => {
    const tenants = mergeTenants(seedTenants, [initech]);
    expect(tenantForHost(tenants, 'Initech.LocalHost:3100').id).toBe('initech');
    expect(tenantForHost(tenants, 'evil.example').id).toBe('platform');
    expect(tenantForHost(tenants, null).id).toBe('platform');
    expect(findTenantByHost(tenants, 'initech.localhost:3100')?.id).toBe('initech');
    for (const host of ['evil.example', '192.168.0.10:3000', '127.0.0.1:3000', '', null, 'localhost.evil.example']) {
      expect(findTenantByHost(tenants, host), String(host)).toBeUndefined();
    }
  });

  it('caches the list for the TTL; invalidate reloads it', async () => {
    let clock = 0;
    const load = vi.fn(async () => [initech]);
    const registry = createTenantRegistry({ seed: seedTenants, load, ttlMs: 1000, now: () => clock });
    await registry.forHost('initech.localhost');
    await registry.all();
    expect(load).toHaveBeenCalledTimes(1);
    registry.invalidate();
    await registry.all();
    expect(load).toHaveBeenCalledTimes(2);
    clock = 1001;
    await registry.all();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('a changed stamp (another worker wrote the records) reloads before the TTL', async () => {
    let stamp = 'a';
    const records = [initech];
    const load = vi.fn(async () => [...records]);
    const registry = createTenantRegistry({ seed: seedTenants, load, stamp: async () => stamp, ttlMs: 60_000 });
    expect(await registry.find('hooli.localhost')).toBeUndefined();
    await registry.all();
    expect(load).toHaveBeenCalledTimes(1);
    records.push({ ...initech, id: 'hooli', host: 'hooli.localhost', systemId: 'default', systems: ['default'], name: 'Hooli' });
    stamp = 'b';
    expect((await registry.find('hooli.localhost'))?.id).toBe('hooli');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a failed load serves the last good registry (or the seed) and logs', async () => {
    const log = vi.fn();
    const load = vi.fn().mockResolvedValueOnce([initech]).mockRejectedValueOnce(new SyntaxError('bad json'));
    const registry = createTenantRegistry({ seed: seedTenants, load, ttlMs: 0, log });
    expect((await registry.forHost('initech.localhost')).id).toBe('initech');
    expect((await registry.forHost('initech.localhost')).id).toBe('initech');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('tenant records'), expect.any(SyntaxError));

    const empty = createTenantRegistry({ seed: seedTenants, load: () => Promise.reject(new Error('EACCES')), ttlMs: 0, log });
    expect((await empty.all()).map((t) => t.id)).toEqual(['platform', 'acme', 'globex']);
  });

  it('validates records: ids, hosts and names (only the fields given, id always)', () => {
    expect(tenantProblems(initech)).toEqual({});
    expect(tenantProblems({ id: 'acme', systemId: 'acme' })).toEqual({});
    expect(Object.keys(tenantProblems({ ...initech, id: 'Acme Corp' }))).toEqual(['id']);
    for (const id of ['default', 'acme--dark', 'fonts']) {
      expect(tenantProblems({ ...initech, id }).id, id).toMatch(/reserved/);
    }
    // Former preset names are ordinary ids now.
    for (const id of ['material3', 'fluent2']) expect(tenantProblems({ ...initech, id }), id).toEqual({});
    for (const host of ['initech.localhost:3000', 'http://x.localhost', '-x.localhost', 'x..localhost', 'X.localhost', 'a/b']) {
      expect(tenantProblems({ ...initech, host }).host, host).toBeDefined();
    }
    expect(tenantProblems({ ...initech, name: '' }).name).toBeDefined();
    expect(tenantProblems({ ...initech, name: 'A\u202Eb' }).name).toBeDefined();
    expect(tenantProblems({ ...initech, systemId: '../x' }).systemId).toBeDefined();
  });
});
