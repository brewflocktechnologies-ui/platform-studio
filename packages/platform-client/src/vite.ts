/**
 * Vite plugin: exposes the platform's tenant design systems to a dev server (the lab, Storybook) as the
 * virtual module `virtual:ds-platform-catalog`, whose default export is a `PlatformCatalog`.
 *
 *   // vite.config.ts (or Storybook's viteFinal)
 *   plugins: [platformCatalog()]
 *
 * The catalogue is fetched here, in Node, so the browser never talks to the catalogue endpoint (no CORS,
 * and the token never leaves the dev server). In dev it is refetched whenever a page document is requested,
 * so a browser refresh shows tenants published since, without restarting. A failed fetch never breaks the
 * server: the module still loads, with `status: 'error'` (and the last good systems, marked `stale`, when it
 * has them). A static build excludes tenants unless `DS_CATALOG_IN_BUILD=1`, and fails when
 * `DS_CATALOG_REQUIRED=1` and the platform cannot be reached.
 */
import type { Plugin, ViteDevServer } from 'vite';
import { emptyCatalog, fetchCatalog, type PlatformCatalog } from './catalog.ts';
import { findConfigFile, readConfigFile, resolvePlatformConfig, PlatformConfigError, type PlatformFileConfig } from './config.ts';

export const VIRTUAL_MODULE_ID = 'virtual:ds-platform-catalog';
const RESOLVED_ID = `\0${VIRTUAL_MODULE_ID}`;

/** The plugin, with `api.load()` for other plugins (for example one that needs the tenant ids for an inline script). */
// Vite types `Plugin['api']` as `any`, which would swallow this type in an intersection: omit it first.
export type PlatformCatalogPlugin = Omit<Plugin, 'api'> & { api: { load: () => Promise<PlatformCatalog> } };

export interface PlatformCatalogPluginOptions {
  /** Environment to read (default `process.env`). */
  env?: Readonly<Record<string, string | undefined>>;
  /** A config file path, `false` to ignore any file, or undefined to look for `design-platform.config.json` above the app. */
  configFile?: string | false;
  /** Replaces `fetch` (tests). */
  fetch?: typeof fetch;
  log?: (message: string) => void;
  /**
   * How long a loaded catalogue is reused (ms, default 1500), so the page's HTML hook and its module import
   * share one fetch when a document is requested. 0 refetches on every call.
   */
  reuseMs?: number;
}

export function platformCatalog(options: PlatformCatalogPluginOptions = {}): PlatformCatalogPlugin {
  const env = options.env ?? process.env;
  const log = options.log ?? ((message: string) => console.warn(`[platform-catalog] ${message}`));
  let command: 'serve' | 'build' = 'serve';
  let root = process.cwd();
  let server: ViteDevServer | undefined;
  let lastGood: PlatformCatalog | undefined;
  let lastLogged: string | undefined;
  let buildCatalog: Promise<PlatformCatalog> | undefined;
  let recent: { at: number; promise: Promise<PlatformCatalog> } | undefined;
  const reuseMs = options.reuseMs ?? 1500;

  function fileConfig(): PlatformFileConfig {
    if (options.configFile === false) return {};
    const path = options.configFile ?? findConfigFile(root);
    return path ? readConfigFile(path) : {};
  }

  async function loadFresh(): Promise<PlatformCatalog> {
    let config;
    try {
      config = resolvePlatformConfig(env, fileConfig());
    } catch (error) {
      if (!(error instanceof PlatformConfigError)) throw error;
      return report(emptyCatalog('error', '', error.message));
    }
    if (command === 'build' && !config.includeInBuilds) {
      return emptyCatalog('disabled', config.platformUrl, 'platform tenants are not included in static builds (set DS_CATALOG_IN_BUILD=1 to include them)', { scope: config.scope });
    }
    const fresh = await fetchCatalog(config, { fetch: options.fetch });
    if (fresh.status === 'ok') {
      lastGood = fresh;
      lastLogged = undefined;
      for (const warning of fresh.warnings) log(`skipped ${warning}`);
      return fresh;
    }
    if (fresh.status === 'error') {
      if (command === 'build' && config.required) throw new Error(`[platform-catalog] ${fresh.error} (DS_CATALOG_REQUIRED is set)`);
      if (lastGood) return report({ ...lastGood, status: 'error', stale: true, error: `${fresh.error}; showing the last catalogue` });
      return report(fresh);
    }
    return fresh;
  }

  /** The catalogue, reusing one loaded within `reuseMs` (a document request and the module it imports share a fetch). */
  function load(): Promise<PlatformCatalog> {
    const now = Date.now();
    if (recent && now - recent.at < reuseMs) return recent.promise;
    const promise = loadFresh();
    recent = { at: now, promise };
    promise.catch(() => {
      if (recent?.promise === promise) recent = undefined;
    });
    return promise;
  }

  /** Logs a problem once per distinct message, so a refresh loop does not flood the terminal. */
  function report(catalog: PlatformCatalog): PlatformCatalog {
    if (catalog.error && catalog.error !== lastLogged) {
      lastLogged = catalog.error;
      log(catalog.error);
    }
    return catalog;
  }

  const invalidate = () => {
    const module = server?.moduleGraph.getModuleById(RESOLVED_ID);
    if (module) server?.moduleGraph.invalidateModule(module);
  };

  return {
    name: 'ds-platform-catalog',
    api: { load },
    configResolved(resolved) {
      command = resolved.command;
      root = resolved.root;
    },
    configureServer(devServer) {
      server = devServer;
    },
    // A page document is being served: drop the cached module, so the page that loads sees tenants published since.
    // This is the hook every document goes through, including Storybook's iframe.html, which Storybook answers itself
    // before a plugin's own middleware could run.
    transformIndexHtml: {
      order: 'pre',
      handler() {
        invalidate();
      },
    },
    resolveId(id) {
      return id === VIRTUAL_MODULE_ID ? RESOLVED_ID : undefined;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return undefined;
      if (command === 'build') buildCatalog ??= load();
      const catalog = await (command === 'build' ? buildCatalog : load());
      return `export default ${JSON.stringify(catalog)};`;
    },
  };
}
