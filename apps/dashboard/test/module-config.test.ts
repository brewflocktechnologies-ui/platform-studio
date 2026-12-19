/**
 * Server modules whose wiring depends on the environment at import time or on first
 * use: storage.ts (refuses the Studio on the read-only built-in store), the embed
 * build route (needs DS_EMBED_DIST_ROOT), built-in-root.ts, and the process-wide
 * embed auth API (signing keys from the environment, failed creation not cached).
 * Each case re-imports the modules after setting the environment.
 */
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateEmbedSigningKey } from '@ds/embed-auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtInStoreRoot, embedDistRoot } from '../src/server/built-in-root';

const API = Symbol.for('studio.dashboard.embed-auth-api');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ds-module-config-'));
  vi.resetModules();
  Reflect.deleteProperty(globalThis, API);
  for (const name of ['DS_STORE_ROOT', 'STUDIO_DATA_ROOT', 'STUDIO_ENABLED', 'DS_BUILTIN_STORE_ROOT', 'DS_EMBED_DIST_ROOT', 'PLATFORM_ORIGIN', 'EMBED_SIGNING_JWK', 'EMBED_SIGNING_JWK_PREVIOUS', 'TRUSTED_PROXY_HOPS']) {
    vi.stubEnv(name, undefined);
  }
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, API);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('built-in-root.ts', () => {
  it('resolves the compiled built-in store and the embed build', () => {
    expect(existsSync(join(builtInStoreRoot(), 'default', 'current.json'))).toBe(true);
    expect(existsSync(join(embedDistRoot(), 'v1', 'loader.js'))).toBe(true);
    expect(existsSync(join(embedDistRoot(), 'v1', 'panel.html'))).toBe(true);
  });
});

describe('storage.ts', () => {
  it('refuses to start the Studio without a writable DS_STORE_ROOT', async () => {
    vi.stubEnv('STUDIO_ENABLED', '1');
    vi.stubEnv('DS_BUILTIN_STORE_ROOT', builtInStoreRoot());
    await expect(import('../src/server/storage')).rejects.toThrow(/STUDIO_ENABLED=1 needs a writable design-system store/);
  });

  it('serves the built-in store read-only when DS_STORE_ROOT is unset and the Studio is off', async () => {
    vi.stubEnv('DS_BUILTIN_STORE_ROOT', builtInStoreRoot());
    vi.stubEnv('STUDIO_DATA_ROOT', join(dir, 'studio'));
    const storage = await import('../src/server/storage');
    expect(await storage.store.getCurrent('default')).toMatch(/^\d+\.\d+\.\d+$/);
    expect(await storage.pointerStamp('default')).toEqual(expect.any(String));
    expect(await storage.tenantRegistry.all()).toEqual([expect.objectContaining({ id: 'platform' })]);
  });

  it('needs some store: neither DS_STORE_ROOT nor a built-in root is an error', async () => {
    await expect(import('../src/server/storage')).rejects.toThrow(/No design-system store/);
  });
});

describe('embed build route', () => {
  it('refuses to load without DS_EMBED_DIST_ROOT', async () => {
    vi.stubEnv('DS_STORE_ROOT', join(dir, 'ds'));
    await expect(import('../src/app/embed/v1/[...path]/route')).rejects.toThrow(/DS_EMBED_DIST_ROOT is not set/);
  });
});

describe('embedApi (platform.ts)', () => {
  const jwksKids = async () => {
    const { embedApi } = await import('../src/server/embed/platform');
    const response = await (await embedApi()).jwks(new Request('http://localhost:3000/.well-known/embed-jwks.json'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const { keys } = (await response.json()) as { keys: { kid?: string; d?: unknown }[] };
    expect(keys.every((key) => key.d === undefined)).toBe(true);
    return keys.map((key) => key.kid);
  };

  beforeEach(() => {
    vi.stubEnv('DS_STORE_ROOT', join(dir, 'ds'));
  });

  it('signs with EMBED_SIGNING_JWK and publishes the previous keys for verification', async () => {
    const { privateJwk: current } = await generateEmbedSigningKey('current-key');
    const { privateJwk: previous } = await generateEmbedSigningKey('previous-key');
    vi.stubEnv('EMBED_SIGNING_JWK', JSON.stringify(current));
    vi.stubEnv('EMBED_SIGNING_JWK_PREVIOUS', JSON.stringify([previous]));
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    expect((await jwksKids()).sort()).toEqual(['current-key', 'previous-key']);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('generates an ephemeral key in development, and says so', async () => {
    const kids = await jwksKids();
    expect(kids).toEqual([expect.stringMatching(/^ephemeral-[0-9a-f]{12}$/)]);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('EPHEMERAL signing key'));
  });

  it('does not cache a failed creation: the next call retries with the fixed configuration', async () => {
    const { embedApi } = await import('../src/server/embed/platform');
    vi.stubEnv('PLATFORM_ORIGIN', 'not an origin');
    await expect(embedApi()).rejects.toThrow(/PLATFORM_ORIGIN/);
    vi.stubEnv('PLATFORM_ORIGIN', 'http://localhost:3000');
    const api = await embedApi();
    expect(await embedApi()).toBe(api);
  });

  it('refuses a malformed signing key without echoing it', async () => {
    const { embedApi } = await import('../src/server/embed/platform');
    vi.stubEnv('EMBED_SIGNING_JWK', '{"d":"secret-material"');
    const error = await embedApi().then(
      () => undefined,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toMatch(/EMBED_SIGNING_JWK is not valid JSON/);
    expect(String(error)).not.toContain('secret-material');
  });
});
