import { describe, expect, it } from 'vitest';
import { frameAncestorsFor, hashTenantSecret, InMemoryEmbedTenantRegistry, parseEmbedTenants, type EmbedTenant } from '../src';
import { acme, globex } from './fixtures';

const tenant = (overrides: Record<string, unknown>) => ({ ...acme, ...overrides });

describe('tenant embed config', () => {
  it('parses valid tenants and looks them up by id and by design system', async () => {
    const registry = InMemoryEmbedTenantRegistry.fromJson(JSON.stringify([acme, globex]));
    expect(await registry.byId('acme')).toEqual(acme);
    expect(await registry.bySystem('globex')).toEqual(globex);
    expect(await registry.byId('initech')).toBeUndefined();
    expect(await registry.bySystem('acme-other')).toBeUndefined();
  });

  it.each([
    ['a wildcard', 'https://*.acme.test'],
    ['a path', 'https://acme.test/shop'],
    ['a trailing slash', 'https://acme.test/'],
    ['plain http on a public host', 'http://acme.test'],
    ['another scheme', 'ftp://acme.test'],
    ['a CSP injection', "https://acme.test; script-src 'unsafe-inline'"],
    ['a space-separated list', 'https://a.test https://b.test'],
    ['an empty string', ''],
    ['the null origin', 'null'],
    ['a non-string', 42],
  ])('rejects an allowed origin with %s', (_case, origin) => {
    expect(() => parseEmbedTenants([tenant({ allowedOrigins: [origin] })])).toThrow(/allowedOrigins/);
  });

  it('accepts https origins with ports, and local hosts only with the dev flag', () => {
    expect(parseEmbedTenants([tenant({ allowedOrigins: ['https://acme.test:8443'] })])[0].allowedOrigins).toEqual(['https://acme.test:8443']);
    const local = ['http://localhost:5174', 'http://127.0.0.1:5174', 'http://[::1]:5174', 'https://localhost:8443'];
    for (const origin of local) expect(() => parseEmbedTenants([tenant({ allowedOrigins: [origin] })])).toThrow(/allowedOrigins/);
    expect(parseEmbedTenants([tenant({ allowedOrigins: local })], { allowLocalhost: true })[0].allowedOrigins).toEqual(local);
    expect(frameAncestorsFor(tenant({ allowedOrigins: local }) as EmbedTenant)).toBe("'none'");
  });

  it.each([
    ['not an array', {}],
    ['an invalid tenant id', [tenant({ tenantId: 'Acme!' })]],
    ['an invalid system id', [tenant({ systemId: '../acme' })]],
    ['a key that is not a SHA-256', [tenant({ keys: [{ id: 'k', sha256: 'plaintext-secret' }] })]],
    ['a key without an id', [tenant({ keys: [{ sha256: hashTenantSecret('s') }] })]],
    ['duplicate tenant ids', [acme, { ...globex, tenantId: 'acme' }]],
    ['two tenants on one design system', [acme, { ...globex, systemId: acme.systemId }]],
  ])('rejects configuration with %s', (_case, value) => {
    expect(() => parseEmbedTenants(value)).toThrow();
  });
});

describe('frameAncestorsFor', () => {
  it("lists the tenant's allowed origins", () => {
    expect(frameAncestorsFor(acme)).toBe(acme.allowedOrigins.join(' '));
  });

  it("is 'none' for an unknown tenant or one with no origins", () => {
    expect(frameAncestorsFor(undefined)).toBe("'none'");
    expect(frameAncestorsFor({ ...acme, allowedOrigins: [] })).toBe("'none'");
  });

  it('never emits a value that is not an exact origin, whatever the registry returns', () => {
    const unvalidated: EmbedTenant = { ...acme, allowedOrigins: ["https://ok.test; script-src 'unsafe-inline'", 'https://ok.test', '*'] };
    expect(frameAncestorsFor(unvalidated)).toBe('https://ok.test');
  });
});

describe('several design systems per tenant', () => {
  const multi: EmbedTenant = { ...acme, systemIds: ['acme--dark', 'acme--kids'] };

  it('resolves the default and every variant to the same tenant, and unknown ones to nothing', async () => {
    const registry = new InMemoryEmbedTenantRegistry([multi, globex]);
    expect(await registry.bySystem('acme')).toEqual(multi);
    expect(await registry.bySystem('acme--dark')).toEqual(multi);
    expect(await registry.bySystem('acme--kids')).toEqual(multi);
    expect(await registry.bySystem('globex')).toEqual(globex);
    expect(await registry.bySystem('acme--other')).toBeUndefined();
    expect(await registry.byId('acme')).toEqual(multi);
  });

  it('rejects a design system claimed by two different tenants, whether as default or as a variant', () => {
    expect(() => parseEmbedTenants([multi, { ...globex, systemIds: ['acme--dark'] }])).toThrow(/duplicate systemId "acme--dark"/);
    expect(() => parseEmbedTenants([multi, { ...globex, systemId: 'acme--kids' }])).toThrow(/duplicate systemId "acme--kids"/);
    expect(() => parseEmbedTenants([{ ...globex, systemIds: ['acme'] }, acme])).toThrow(/duplicate systemId "acme"/);
  });

  it('accepts one tenant listing a system twice (it is the same tenant) and drops the repeat', () => {
    const [parsed] = parseEmbedTenants([{ ...acme, systemIds: ['acme--dark', 'acme--dark', 'acme'] }]);
    expect(parsed.systemIds).toEqual(['acme--dark']);
  });

  it('rejects invalid variant ids and a non-array list', () => {
    expect(() => parseEmbedTenants([{ ...acme, systemIds: ['../x'] }])).toThrow();
    expect(() => parseEmbedTenants([{ ...acme, systemIds: [42] }])).toThrow(/non-string/);
    expect(() => parseEmbedTenants([{ ...acme, systemIds: 'acme--dark' }])).toThrow(/array/);
  });

  it('stays compatible: a tenant without systemIds behaves as before', async () => {
    expect(parseEmbedTenants([acme])[0]).toEqual(acme);
    expect(await new InMemoryEmbedTenantRegistry([acme]).bySystem('acme--dark')).toBeUndefined();
  });
});
