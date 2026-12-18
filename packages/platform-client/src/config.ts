/**
 * Where the platform is and how a dev server should use its catalogue. Non-secret settings come from
 * `design-platform.config.json` (found by walking up from the app's folder), and every one can be
 * overridden by an environment variable; the token is environment only. Precedence: env > file > default.
 *
 *   platformUrl      DS_PLATFORM_URL        origin of the dashboard (default http://localhost:3000)
 *   scope            DS_SCOPE               `all` (every tenant) or `tenant` (one tenant only)
 *   tenant           DS_TENANT              required for scope `tenant`
 *   includeInBuilds  DS_CATALOG_IN_BUILD    include tenants in static builds (default off: a deployed
 *                                           Storybook must not publish the customer list)
 *   required         DS_CATALOG_REQUIRED    fail a build when the catalogue cannot be loaded
 *   timeoutMs        (file only)            per-request timeout, 100 to 30000 (default 3000)
 *   token            DS_CATALOG_TOKEN       bearer token (env only; the platform must have the same one)
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { assertValidSystemId } from '@brewflocktechnologies-ui/design-tokens/ids';

export const CONFIG_FILE_NAME = 'design-platform.config.json';
export const DEFAULT_PLATFORM_URL = 'http://localhost:3000';
export const DEFAULT_TIMEOUT_MS = 3000;

export type PlatformScope = 'all' | 'tenant';

/** What `design-platform.config.json` may hold. Values are validated, never trusted. */
export interface PlatformFileConfig {
  platformUrl?: unknown;
  scope?: unknown;
  tenant?: unknown;
  includeInBuilds?: unknown;
  timeoutMs?: unknown;
}

export interface PlatformConfig {
  /** The platform's origin, without a trailing slash or path. */
  platformUrl: string;
  token: string | undefined;
  scope: PlatformScope;
  /** The tenant id when `scope` is `tenant`. */
  tenant: string | undefined;
  includeInBuilds: boolean;
  required: boolean;
  timeoutMs: number;
}

export class PlatformConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformConfigError';
  }
}

type Env = Readonly<Record<string, string | undefined>>;

const truthy = (value: string | undefined) => value === '1' || value === 'true';

function platformOrigin(raw: unknown): string {
  if (typeof raw !== 'string') throw new PlatformConfigError('platformUrl must be a string such as http://localhost:3000');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PlatformConfigError(`platformUrl "${raw}" is not a URL`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new PlatformConfigError('platformUrl must be http or https');
  if (url.username || url.password) throw new PlatformConfigError('platformUrl must not contain credentials: the token is DS_CATALOG_TOKEN');
  if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) throw new PlatformConfigError('platformUrl must be an origin without a path, such as http://localhost:3000');
  return url.origin;
}

export function resolvePlatformConfig(env: Env, file: PlatformFileConfig = {}): PlatformConfig {
  const scope = env.DS_SCOPE ?? file.scope ?? 'all';
  if (scope !== 'all' && scope !== 'tenant') throw new PlatformConfigError(`scope must be "all" or "tenant", not ${JSON.stringify(scope)}`);

  let tenant: string | undefined;
  if (scope === 'tenant') {
    const raw = env.DS_TENANT ?? file.tenant;
    if (typeof raw !== 'string' || raw.length === 0) throw new PlatformConfigError('scope "tenant" needs a tenant id (DS_TENANT or "tenant" in the config file)');
    try {
      assertValidSystemId(raw);
    } catch {
      throw new PlatformConfigError(`tenant "${raw}" is not a valid tenant id`);
    }
    tenant = raw;
  }

  const timeoutMs = file.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (typeof timeoutMs !== 'number' || !Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) {
    throw new PlatformConfigError('timeoutMs must be an integer from 100 to 30000');
  }

  return {
    platformUrl: platformOrigin(env.DS_PLATFORM_URL ?? file.platformUrl ?? DEFAULT_PLATFORM_URL),
    token: env.DS_CATALOG_TOKEN?.trim() || undefined,
    scope,
    tenant,
    includeInBuilds: env.DS_CATALOG_IN_BUILD !== undefined ? truthy(env.DS_CATALOG_IN_BUILD) : file.includeInBuilds === true,
    required: truthy(env.DS_CATALOG_REQUIRED),
    timeoutMs,
  };
}

/** The nearest `design-platform.config.json` at or above `startDir` (at most 6 levels), or undefined. */
export function findConfigFile(startDir: string): string | undefined {
  let dir = startDir;
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, CONFIG_FILE_NAME);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

/** Reads and parses a config file; an unreadable or non-object file is a `PlatformConfigError`. */
export function readConfigFile(path: string): PlatformFileConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new PlatformConfigError(`${path} is not readable JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new PlatformConfigError(`${path} must contain a JSON object`);
  return parsed as PlatformFileConfig;
}
