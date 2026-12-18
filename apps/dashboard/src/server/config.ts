/**
 * Runtime configuration from the environment (shared by the app, proxy.ts and the CLI scripts):
 *   DS_STORE_ROOT      the design-system store (also holds `fonts/`). Default: the
 *                      built-in systems compiled by @ds/tokens, read-only.
 *   STUDIO_DATA_ROOT   the Studio repository. Default: `studio/` beside the store root.
 *   STUDIO_ENABLED=1   turns the Studio on (dev and e2e set it; production is off by default).
 *   STUDIO_ADMIN_HOST  the one `host:port` allowed to manage tenants (e.g. `localhost:3000`).
 *                      Unset: nobody can. Never inferred from a request.
 */
import { dirname, join, resolve } from 'node:path';

export interface StorageConfig {
  storeRoot: string;
  studioRoot: string;
  fontsRoot: string;
}

type Env = Readonly<Record<string, string | undefined>>;

export function studioEnabled(env: Env = process.env): boolean {
  return env.STUDIO_ENABLED === '1';
}

/** A catalogue token shorter than this is refused: it is the endpoint's only credential. */
export const CATALOG_TOKEN_MIN_LENGTH = 32;

/** Why `DS_CATALOG_TOKEN` is unusable, or undefined when it is unset or fine. Start-up validation throws on it. */
export function catalogTokenProblem(env: Env = process.env): string | undefined {
  const token = env.DS_CATALOG_TOKEN?.trim();
  if (!token) return undefined;
  return token.length >= CATALOG_TOKEN_MIN_LENGTH ? undefined : `DS_CATALOG_TOKEN must be at least ${CATALOG_TOKEN_MIN_LENGTH} characters`;
}

/** The catalogue token, or undefined when the catalogue is off (unset, or too short to be safe). */
export function catalogToken(env: Env = process.env): string | undefined {
  const token = env.DS_CATALOG_TOKEN?.trim();
  return token && !catalogTokenProblem(env) ? token : undefined;
}

/** True only when `host` (the raw `Host` header, with port) is exactly the configured admin host. */
export function isStudioAdminHost(host: string | null | undefined, env: Env = process.env): boolean {
  const admin = env.STUDIO_ADMIN_HOST?.trim().toLowerCase();
  return Boolean(admin) && (host ?? '').trim().toLowerCase() === admin;
}

/** `builtInRoot` is the read-only store of built-in systems, used when DS_STORE_ROOT is unset. */
export function storageConfig(env: Env, builtInRoot: string | undefined): StorageConfig {
  const root = env.DS_STORE_ROOT ?? builtInRoot;
  if (!root) throw new Error('No design-system store: set DS_STORE_ROOT');
  // Runtime data directories, not code: keep the bundler's file tracing out of them.
  const storeRoot = resolve(/*turbopackIgnore: true*/ root);
  return {
    storeRoot,
    studioRoot: resolve(/*turbopackIgnore: true*/ env.STUDIO_DATA_ROOT ?? join(dirname(storeRoot), 'studio')),
    fontsRoot: join(/*turbopackIgnore: true*/ storeRoot, 'fonts'),
  };
}
