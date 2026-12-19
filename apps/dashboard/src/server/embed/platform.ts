/**
 * The embed auth API of this platform (`@ds/embed-auth`), one per server process.
 *
 * SINGLE INSTANCE ONLY until shared `ReplayGuard`, `EmbedSessionStore` and `RateLimiter`
 * implementations are provided. These live in this process's memory:
 *   - the replay guard (each token's `jti` opens one panel session): a second instance
 *     would accept a replay of a token the first one already used;
 *   - the panel sessions (`sessionFor`): unknown to other instances;
 *   - the rate limiters (failed authentications per address, mints per tenant key):
 *     each instance would allow its own full quota.
 * Behind a load balancer, run one instance, or provide those three on a shared store
 * (e.g. Redis with TTLs) through `createEmbedAuthApi`'s options.
 *
 * It lives on `globalThis` because Next may load this module more than once per
 * process (route handlers and pages are bundled separately), and the signing key and
 * the stores above must be the same for every endpoint. Created on first use; a
 * failed creation is not cached, so the next request retries. (Configuration errors
 * stop the server at start already: instrumentation-node.ts.)
 */
import { randomBytes } from 'node:crypto';
import { createEmbedAuthApi, createEmbedKeySet, forwardedForAddress, generateEmbedSigningKey, type EmbedAuthApi, type EmbedKeySet, type RateLimiter } from '@ds/embed-auth';
import { embedRegistry } from '../storage';
import { embedConfig, type EmbedConfig } from './config';

const API = Symbol.for('studio.dashboard.embed-auth-api');
type Global = typeof globalThis & { [API]?: Promise<EmbedAuthApi> };

/** No limit: for failed authentications when no proxy supplies a trustworthy client address. */
const unlimited: RateLimiter = { take: () => true, check: () => true };

async function signingKeys(signing: EmbedConfig['signing']): Promise<EmbedKeySet> {
  if (signing.kind === 'env') return createEmbedKeySet(signing.current, signing.previous);
  const { privateJwk } = await generateEmbedSigningKey(`ephemeral-${randomBytes(6).toString('hex')}`);
  console.warn(`[embed] using an EPHEMERAL signing key (${privateJwk.kid}): tokens die with this process. Development and e2e only.`);
  return createEmbedKeySet(privateJwk);
}

async function createApi(): Promise<EmbedAuthApi> {
  const config = embedConfig(process.env);
  const behindProxies = config.trustedHops > 0;
  return createEmbedAuthApi({
    registry: embedRegistry,
    issuer: config.origin,
    keys: await signingKeys(config.signing),
    panelOrigin: config.origin,
    // With trusted proxies: the address the outermost one saw. Without: no address is
    // trustworthy, so none is used (a shared bucket would let anyone lock out valid secrets).
    addressOf: behindProxies ? forwardedForAddress({ trustedHops: config.trustedHops }) : () => 'unknown',
    // Successful mints keep their default quota per tenant key (`tenant/keyId`) either way.
    ...(behindProxies ? {} : { limits: { authFailuresPerAddress: unlimited } }),
    allowLocalhost: config.allowLocalhost,
    log: (event, detail) => console.info(`[embed] ${event}`, JSON.stringify(detail)),
  });
}

/** The process-wide embed auth API. */
export function embedApi(): Promise<EmbedAuthApi> {
  const global = globalThis as Global;
  global[API] ??= createApi().catch((error: unknown) => {
    delete global[API];
    throw error;
  });
  return global[API];
}
