import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CONFIG_FILE_NAME, findConfigFile, PlatformConfigError, readConfigFile, resolvePlatformConfig } from '../src/config';

const TOKEN = 't'.repeat(40);

describe('resolvePlatformConfig', () => {
  it('has safe defaults: the local dashboard, every tenant, off without a token, not in static builds', () => {
    expect(resolvePlatformConfig({})).toEqual({
      platformUrl: 'http://localhost:3000',
      token: undefined,
      scope: 'all',
      tenant: undefined,
      includeInBuilds: false,
      required: false,
      timeoutMs: 3000,
    });
  });

  it('lets the environment override the file, and the file override the defaults', () => {
    const file = { platformUrl: 'https://file.example.com', scope: 'tenant', tenant: 'github', includeInBuilds: true, timeoutMs: 1500 };
    expect(resolvePlatformConfig({}, file)).toMatchObject({ platformUrl: 'https://file.example.com', scope: 'tenant', tenant: 'github', includeInBuilds: true, timeoutMs: 1500 });
    expect(
      resolvePlatformConfig(
        { DS_PLATFORM_URL: 'http://127.0.0.1:3100', DS_SCOPE: 'all', DS_CATALOG_IN_BUILD: '0', DS_CATALOG_REQUIRED: '1', DS_CATALOG_TOKEN: ` ${TOKEN} ` },
        file,
      ),
    ).toMatchObject({ platformUrl: 'http://127.0.0.1:3100', scope: 'all', tenant: undefined, includeInBuilds: false, required: true, token: TOKEN });
  });

  it('normalises the platform URL to its origin', () => {
    expect(resolvePlatformConfig({ DS_PLATFORM_URL: 'http://localhost:3000/' }).platformUrl).toBe('http://localhost:3000');
    expect(resolvePlatformConfig({ DS_PLATFORM_URL: 'HTTPS://App.Example.com' }).platformUrl).toBe('https://app.example.com');
  });

  it.each([
    ['a non-URL', { DS_PLATFORM_URL: 'localhost:3000' }, /protocol|not a URL|http or https/],
    ['a file URL', { DS_PLATFORM_URL: 'file:///etc/passwd' }, /http or https/],
    ['credentials in the URL', { DS_PLATFORM_URL: 'http://user:pass@localhost:3000' }, /must not contain credentials/],
    ['a path', { DS_PLATFORM_URL: 'http://localhost:3000/api' }, /without a path/],
    ['a query', { DS_PLATFORM_URL: 'http://localhost:3000/?x=1' }, /without a path/],
    ['an unknown scope', { DS_SCOPE: 'everyone' }, /scope must be "all" or "tenant"/],
    ['scope tenant without a tenant', { DS_SCOPE: 'tenant' }, /needs a tenant id/],
    ['scope tenant with an invalid tenant id', { DS_SCOPE: 'tenant', DS_TENANT: '../etc' }, /not a valid tenant id/],
  ])('rejects %s', (_name, env, message) => {
    expect(() => resolvePlatformConfig(env)).toThrow(PlatformConfigError);
    expect(() => resolvePlatformConfig(env)).toThrow(message);
  });

  it('rejects a bad timeout in the file', () => {
    for (const timeoutMs of [50, 40_000, 1.5, '3000']) {
      expect(() => resolvePlatformConfig({}, { timeoutMs }), String(timeoutMs)).toThrow(/timeoutMs must be an integer/);
    }
  });

  it('treats a null in the file as unset', () => {
    expect(resolvePlatformConfig({}, { timeoutMs: null, platformUrl: null, scope: null, tenant: null })).toMatchObject({ timeoutMs: 3000, platformUrl: 'http://localhost:3000', scope: 'all' });
  });

  it('ignores the tenant outside scope tenant', () => {
    expect(resolvePlatformConfig({ DS_TENANT: 'github' }).tenant).toBeUndefined();
  });
});

describe('config file', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
  const tmp = () => {
    const dir = mkdtempSync(join(tmpdir(), 'platform-client-'));
    dirs.push(dir);
    return dir;
  };

  it('is found in the app folder or any folder above it, nearest first, and is optional', () => {
    const root = tmp();
    const app = join(root, 'apps', 'lab');
    mkdirSync(app, { recursive: true });
    expect(findConfigFile(app)).toBeUndefined();
    writeFileSync(join(root, CONFIG_FILE_NAME), '{"scope":"all"}');
    expect(findConfigFile(app)).toBe(join(root, CONFIG_FILE_NAME));
    writeFileSync(join(app, CONFIG_FILE_NAME), '{}');
    expect(findConfigFile(app)).toBe(join(app, CONFIG_FILE_NAME));
  });

  it('is read as a JSON object, and a broken one is a clear PlatformConfigError', () => {
    const dir = tmp();
    const good = join(dir, 'good.json');
    writeFileSync(good, '{"platformUrl":"http://localhost:3000"}');
    expect(readConfigFile(good)).toEqual({ platformUrl: 'http://localhost:3000' });
    for (const [content, message] of [['{not json', /not readable JSON/], ['[1]', /must contain a JSON object/], ['"x"', /must contain a JSON object/]] as const) {
      const bad = join(dir, 'bad.json');
      writeFileSync(bad, content);
      expect(() => readConfigFile(bad)).toThrow(message);
    }
    expect(() => readConfigFile(join(dir, 'missing.json'))).toThrow(PlatformConfigError);
  });
});
