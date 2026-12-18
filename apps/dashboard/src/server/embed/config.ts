/**
 * Embed platform and Studio configuration from the environment (pure; validated,
 * never guessed). Production requirements:
 *
 *   PLATFORM_ORIGIN               This app's public origin: it serves the embed build and the
 *                                 panel, issues the tokens (`iss`) and is the only caller of the
 *                                 session endpoint. Default in development: http://localhost:3000.
 *   EMBED_SIGNING_JWK             The current private Ed25519 JWK (JSON, with `kid`), from a
 *                                 secret manager; never committed.
 *   EMBED_SIGNING_JWK_PREVIOUS    Optional: one JWK or a JSON array of JWKs still accepted for
 *                                 verification during a rotation (public parts only are used).
 *   TRUSTED_PROXY_HOPS            Required, explicitly: how many proxies in front of the app append
 *                                 to X-Forwarded-For. N > 0: failed authentications are rate-limited
 *                                 per client address, the Nth entry from the right (never the first:
 *                                 the client writes it). 0: no proxy, so there is no trustworthy
 *                                 address, and failures are not rate-limited by address at all
 *                                 (tenant secrets are 256-bit; successful mints stay limited per key).
 *
 * Test-only opt-ins, for the e2e production build (`next start`). With NODE_ENV=production
 * each is accepted only when PLATFORM_ORIGIN's host is loopback, so a deployment on a
 * real origin can never enable them (the server exits at start instead):
 *   EMBED_ALLOW_LOCALHOST=1       accept http://localhost / 127.0.0.1 origins;
 *   EMBED_EPHEMERAL_SIGNING_KEY=1 generate a throwaway signing key;
 *   STUDIO_E2E_UNAUTHENTICATED=1  allow the unauthenticated Studio (STUDIO_ENABLED=1).
 * Outside production (`next dev`) local origins and an ephemeral key need no flag.
 */
import { isValidOrigin } from '@ds/embed/origin';

type Env = Readonly<Record<string, string | undefined>>;
/** A JSON Web Key, as `createEmbedKeySet` takes it. */
export type Jwk = Record<string, unknown> & { kid?: string };

export interface EmbedConfig {
  origin: string;
  allowLocalhost: boolean;
  trustedHops: number;
  signing: { kind: 'env'; current: Jwk; previous: Jwk[] } | { kind: 'ephemeral' };
}

export const TEST_ONLY_FLAGS = ['EMBED_ALLOW_LOCALHOST', 'EMBED_EPHEMERAL_SIGNING_KEY', 'STUDIO_E2E_UNAUTHENTICATED'] as const;

const isProduction = (env: Env) => env.NODE_ENV === 'production';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True when `origin` is a URL whose host is loopback (the only place test-only flags may apply in production). */
export function isLoopbackOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  try {
    return LOOPBACK_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

/**
 * True only in a build made for the e2e suite: `DS_E2E_BUILD=1` when `next build` ran (playwright.config.ts). It is
 * read from `process.env` by its literal name, never from the `env` argument, because next.config.ts always defines it:
 * Next then writes the build's value into the code, and no setting at run time can change it. A release build is
 * built without it.
 */
export const isE2eBuild = (): boolean => process.env.DS_E2E_BUILD === '1';

/**
 * A test-only flag is on: outside production, or in production in an e2e build on a loopback PLATFORM_ORIGIN only.
 * A release build never turns one on, whatever its environment. `pnpm start` also listens on loopback
 * (`-H 127.0.0.1`), so a server reachable from elsewhere is an explicit `-H`.
 */
function testOnly(env: Env, flag: (typeof TEST_ONLY_FLAGS)[number]): boolean {
  return env[flag] === '1' && (!isProduction(env) || (isE2eBuild() && isLoopbackOrigin(env.PLATFORM_ORIGIN)));
}

/** Local origins are accepted outside production, or by the loopback-bound e2e opt-in. */
export function embedAllowsLocalhost(env: Env): boolean {
  return !isProduction(env) || testOnly(env, 'EMBED_ALLOW_LOCALHOST');
}

/**
 * The unauthenticated Studio may mutate state (and run at all) only outside production,
 * or under the loopback-bound e2e opt-in. TODO(auth): replace with admin authentication.
 */
export function studioMutationsAllowed(env: Env): boolean {
  return !isProduction(env) || testOnly(env, 'STUDIO_E2E_UNAUTHENTICATED');
}

/** The platform origin (where the loader, panel and API live). */
export function platformOrigin(env: Env): string {
  const origin = env.PLATFORM_ORIGIN ?? (isProduction(env) ? undefined : 'http://localhost:3000');
  if (!origin) throw new Error('[embed] PLATFORM_ORIGIN is required in production (e.g. https://app.example.com)');
  if (!isValidOrigin(origin, { allowLocalhost: embedAllowsLocalhost(env) })) {
    throw new Error(`[embed] PLATFORM_ORIGIN "${origin}" is not an exact https origin`);
  }
  return origin;
}

function parseJwk(name: string, value: unknown): Jwk {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`[embed] ${name} must be a JWK object`);
  return value as Jwk;
}

function parseJson(name: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Never echo the value: it is a private key.
    throw new Error(`[embed] ${name} is not valid JSON`);
  }
}

/** Throws when a test-only flag is set in production in a release build (any build not made for the e2e suite). */
export function refuseTestOnlyFlagsInRelease(env: Env): void {
  const set = TEST_ONLY_FLAGS.filter((flag) => env[flag] === '1');
  if (isProduction(env) && set.length && !isE2eBuild()) {
    throw new Error(`[embed] ${set.join(', ')} are test-only: refused in production, and this release build never accepts them`);
  }
}

export function embedConfig(env: Env): EmbedConfig {
  if (isProduction(env)) {
    refuseTestOnlyFlagsInRelease(env);
    const misplaced = TEST_ONLY_FLAGS.filter((flag) => env[flag] === '1' && !isLoopbackOrigin(env.PLATFORM_ORIGIN));
    if (misplaced.length) throw new Error(`[embed] ${misplaced.join(', ')} are test-only: refused in production unless PLATFORM_ORIGIN is loopback`);
    if (env.TRUSTED_PROXY_HOPS === undefined || env.TRUSTED_PROXY_HOPS === '') {
      throw new Error('[embed] TRUSTED_PROXY_HOPS is required in production: the number of proxies that append to X-Forwarded-For (0 for none)');
    }
  }
  const origin = platformOrigin(env);
  const hops = Number(env.TRUSTED_PROXY_HOPS ?? 0);
  if (!Number.isInteger(hops) || hops < 0 || hops > 10) throw new Error('[embed] TRUSTED_PROXY_HOPS must be an integer from 0 to 10');
  let signing: EmbedConfig['signing'];
  if (env.EMBED_SIGNING_JWK) {
    const current = parseJwk('EMBED_SIGNING_JWK', parseJson('EMBED_SIGNING_JWK', env.EMBED_SIGNING_JWK));
    if (typeof current.d !== 'string') throw new Error('[embed] EMBED_SIGNING_JWK must be a private JWK');
    const previousValue = env.EMBED_SIGNING_JWK_PREVIOUS ? parseJson('EMBED_SIGNING_JWK_PREVIOUS', env.EMBED_SIGNING_JWK_PREVIOUS) : [];
    const previous = (Array.isArray(previousValue) ? previousValue : [previousValue]).map((jwk) => parseJwk('EMBED_SIGNING_JWK_PREVIOUS', jwk));
    signing = { kind: 'env', current, previous };
  } else if (!isProduction(env) || testOnly(env, 'EMBED_EPHEMERAL_SIGNING_KEY')) {
    signing = { kind: 'ephemeral' };
  } else {
    throw new Error('[embed] EMBED_SIGNING_JWK is required in production (a private Ed25519 JWK from your secret manager)');
  }
  return { origin, allowLocalhost: embedAllowsLocalhost(env), trustedHops: hops, signing };
}
