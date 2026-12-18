import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Plugin } from 'vite';
import type { PlatformCatalog } from '../src/catalog';
import { platformCatalog, VIRTUAL_MODULE_ID } from '../src/vite';
import { entry, platform, TOKEN, tenantFiles } from './helpers';

const RESOLVED = `\0${VIRTUAL_MODULE_ID}`;
const ENV = { DS_CATALOG_TOKEN: TOKEN };

/** The plugin's hooks, called directly the way Vite calls them. */
function setup(over: Parameters<typeof platformCatalog>[0] = {}, command: 'serve' | 'build' = 'serve') {
  const logs: string[] = [];
  const plugin = platformCatalog({ env: ENV, configFile: false, reuseMs: 0, log: (m) => logs.push(m), ...over }) as unknown as Plugin & Record<string, (...args: never[]) => unknown>;
  (plugin.configResolved as unknown as (c: unknown) => void)({ command, root: process.cwd() });
  const load = async (): Promise<PlatformCatalog> => {
    const code = (await (plugin.load as unknown as (id: string) => Promise<string | undefined>)(RESOLVED)) as string;
    expect(code.startsWith('export default ')).toBe(true);
    return JSON.parse(code.slice('export default '.length).replace(/;$/, '')) as PlatformCatalog;
  };
  return { plugin, logs, load };
}

const files = { github: tenantFiles('github'), brewflock: tenantFiles('brewflock') };

describe('platformCatalog plugin', () => {
  it('provides the virtual module and leaves every other id alone', async () => {
    const { plugin } = setup();
    expect((plugin.resolveId as unknown as (id: string) => string | undefined)(VIRTUAL_MODULE_ID)).toBe(RESOLVED);
    expect((plugin.resolveId as unknown as (id: string) => string | undefined)('react')).toBeUndefined();
    expect(await (plugin.load as unknown as (id: string) => Promise<unknown>)('/src/main.tsx')).toBeUndefined();
  });

  it('exports the loaded catalogue as a JSON default export', async () => {
    const stub = platform({ systems: [entry('github')] }, files);
    const { load } = setup({ fetch: stub.fetch });
    const catalog = await load();
    expect(catalog).toMatchObject({ status: 'ok', platformUrl: 'http://localhost:3000' });
    expect(catalog.systems.map((s) => s.id)).toEqual(['github']);
  });

  it('in dev, loads fresh every time it is asked, so a page refresh sees newly published tenants', async () => {
    const list = { systems: [entry('github')] };
    const stub = platform(list, files);
    const { load } = setup({ fetch: stub.fetch });
    expect((await load()).systems.map((s) => s.id)).toEqual(['github']);
    list.systems.push(entry('brewflock'));
    expect((await load()).systems.map((s) => s.id)).toEqual(['brewflock', 'github']);
  });

  it('shares one fetch between a document hook and the module it imports (reuse window), and exposes load() to other plugins', async () => {
    const stub = platform({ systems: [entry('github')] }, files);
    const { plugin, load } = setup({ fetch: stub.fetch, reuseMs: 60_000 });
    const api = (plugin as unknown as { api: { load: () => Promise<PlatformCatalog> } }).api;
    const first = await api.load();
    const callsAfterFirst = stub.calls.length;
    const second = await load();
    expect(second.systems.map((s) => s.id)).toEqual(first.systems.map((s) => s.id));
    expect(stub.calls).toHaveLength(callsAfterFirst);
  });

  it('drops the cached module whenever a page document is served (the hook Vite and Storybook both run), and never otherwise', () => {
    const invalidated: unknown[] = [];
    const module = { id: RESOLVED };
    const { plugin } = setup();
    (plugin.configureServer as unknown as (s: unknown) => void)({
      moduleGraph: { getModuleById: (id: string) => (id === RESOLVED ? module : undefined), invalidateModule: (m: unknown) => invalidated.push(m) },
    });
    const hook = plugin.transformIndexHtml as unknown as { order: string; handler: () => void };
    expect(hook.order).toBe('pre'); // before other plugins read the page
    expect(invalidated).toEqual([]);
    hook.handler();
    hook.handler();
    expect(invalidated).toEqual([module, module]); // once per document

    // Not yet loaded as a module (nothing to drop), or no dev server (a build): nothing happens, nothing throws.
    const fresh = setup().plugin.transformIndexHtml as unknown as { handler: () => void };
    expect(() => fresh.handler()).not.toThrow();
  });

  it('never breaks the dev server: an unreachable platform is an error catalogue, logged once per distinct problem', async () => {
    const down = (async () => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
    const { load, logs } = setup({ fetch: down });
    for (let i = 0; i < 3; i++) expect(await load()).toMatchObject({ status: 'error', systems: [] });
    expect(logs).toEqual(['could not connect (fetch failed)']);
  });

  it('keeps showing the last good systems, marked stale, while the platform is unreachable, and recovers', async () => {
    let up = true;
    const good = platform({ systems: [entry('github')] }, files);
    const flaky: typeof fetch = async (input, init) => (up ? good.fetch(input, init) : Promise.reject(new TypeError('fetch failed')));
    const { load, logs } = setup({ fetch: flaky });
    expect((await load()).status).toBe('ok');
    up = false;
    const stale = await load();
    expect(stale).toMatchObject({ status: 'error', stale: true });
    expect(stale.systems.map((s) => s.id)).toEqual(['github']);
    expect(stale.error).toBe('could not connect (fetch failed); showing the last catalogue');
    up = true;
    const back = await load();
    expect(back.status).toBe('ok');
    expect(back.stale).toBeUndefined();
    expect(logs).toEqual(['could not connect (fetch failed); showing the last catalogue']);
  });

  it('turns a configuration mistake into an error catalogue instead of throwing', async () => {
    const { load, logs } = setup({ env: { ...ENV, DS_SCOPE: 'everyone' } });
    expect(await load()).toMatchObject({ status: 'error', systems: [] });
    expect(logs[0]).toMatch(/scope must be "all" or "tenant"/);
  });

  it('is disabled without a token, without any request', async () => {
    const stub = platform({ systems: [entry('github')] }, files);
    const { load } = setup({ env: {}, fetch: stub.fetch });
    expect(await load()).toMatchObject({ status: 'disabled', systems: [] });
    expect(stub.calls).toEqual([]);
  });

  it('applies the config file under the environment', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'platform-client-vite-'));
    try {
      const file = join(dir, 'design-platform.config.json');
      writeFileSync(file, JSON.stringify({ platformUrl: 'http://127.0.0.1:3100', scope: 'tenant', tenant: 'github' }));
      const stub = platform({ systems: [entry('github'), entry('brewflock')] }, files);
      const { load } = setup({ configFile: file, fetch: stub.fetch });
      const catalog = await load();
      expect(catalog).toMatchObject({ platformUrl: 'http://127.0.0.1:3100', defaultSystem: 'github' });
      expect(catalog.systems.map((s) => s.id)).toEqual(['github']);
      expect(stub.calls[0].url).toBe('http://127.0.0.1:3100/api/design-systems');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('static builds', () => {
    it('exclude platform tenants by default, so a deployed Storybook never publishes the customer list', async () => {
      const stub = platform({ systems: [entry('github')] }, files);
      const { load } = setup({ fetch: stub.fetch }, 'build');
      const catalog = await load();
      expect(catalog).toMatchObject({ status: 'disabled', systems: [] });
      expect(catalog.error).toMatch(/DS_CATALOG_IN_BUILD=1/);
      expect(stub.calls).toEqual([]);
    });

    it('include them with DS_CATALOG_IN_BUILD=1, fetched once for the whole build', async () => {
      const stub = platform({ systems: [entry('github')] }, files);
      const { load } = setup({ env: { ...ENV, DS_CATALOG_IN_BUILD: '1' }, fetch: stub.fetch }, 'build');
      expect((await load()).systems).toHaveLength(1);
      const callsAfterFirst = stub.calls.length;
      expect((await load()).systems).toHaveLength(1);
      expect(stub.calls).toHaveLength(callsAfterFirst);
    });

    it('fail when DS_CATALOG_REQUIRED=1 and the platform cannot be loaded, and say why without the token', async () => {
      const down = (async () => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
      const { load } = setup({ env: { ...ENV, DS_CATALOG_IN_BUILD: '1', DS_CATALOG_REQUIRED: '1' }, fetch: down }, 'build');
      const error = await load().catch((e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toMatch(/^\[platform-catalog\] could not connect \(fetch failed\) \(DS_CATALOG_REQUIRED is set\)$/);
      expect((error as Error).message).not.toContain(TOKEN);
    });

    it('carry on with an error catalogue when the catalogue is optional', async () => {
      const down = (async () => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
      const { load } = setup({ env: { ...ENV, DS_CATALOG_IN_BUILD: '1' }, fetch: down }, 'build');
      expect(await load()).toMatchObject({ status: 'error', systems: [] });
    });
  });
});
