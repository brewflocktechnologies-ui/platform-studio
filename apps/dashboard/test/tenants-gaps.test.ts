/** Tenant rules and the Studio link that had no test: names refused for their length, systems out of order, the fallback tenant and a tenant's Studio address. */
import { describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => request.headers }));
vi.mock('../src/server/design-systems', () => ({ tenantRegistry: { all: async () => [], find: async () => undefined } }));
vi.mock('../src/server/storage', () => ({ tenantRegistry: { all: async () => [], find: async () => undefined } }));

const { DEFAULT_TENANT, tenantForHost, tenantProblems, variantProblem } = await import('../src/tenants');
const { tenantStudioUrl } = await import('../src/server/studio-access');

describe('variantProblem', () => {
  it('refuses a name whose id would be too long', () => {
    expect(variantProblem('initech', 'a'.repeat(80))).toBe('This name is too long.');
  });
  it('accepts a plain name and refuses a malformed one', () => {
    expect(variantProblem('initech', 'night')).toBeUndefined();
    expect(variantProblem('initech', 'Not Allowed')).toContain('lowercase');
  });
});

describe('tenantProblems', () => {
  const base = { id: 'initech', name: 'Initech', host: 'initech.localhost' };
  it('wants the extra systems named after the tenant, and the default first', () => {
    expect(tenantProblems({ ...base, systemId: 'initech', systems: ['initech', 'other--x'] }).systems).toContain('must be named initech--');
    expect(tenantProblems({ ...base, systemId: 'initech', systems: ['initech--a', 'initech'] }).systems).toBeDefined();
  });
});

describe('tenantForHost', () => {
  it('falls back to the platform tenant, and to the built-in one when the list has none', () => {
    expect(tenantForHost([], 'nobody.localhost')).toBe(DEFAULT_TENANT);
    expect(tenantForHost([{ ...DEFAULT_TENANT, name: 'Listed' }], 'nobody.localhost').name).toBe('Listed');
  });
});

describe('tenantStudioUrl', () => {
  it('uses the request’s scheme and port with the tenant’s host', async () => {
    request.headers = new Headers({ host: 'localhost:3100', 'x-forwarded-proto': 'https, http' });
    expect(await tenantStudioUrl('initech.localhost')).toBe('https://initech.localhost:3100/tenant-ds');
    request.headers = new Headers({ host: 'admin.example.com' });
    expect(await tenantStudioUrl('initech.example.com')).toBe('http://initech.example.com/tenant-ds');
    request.headers = new Headers();
    expect(await tenantStudioUrl('initech.localhost')).toBe('http://initech.localhost/tenant-ds');
  });
});
