/**
 * Start-up validation (instrumentation-node.ts runs it; it exits on any error):
 *   - the embed configuration (config.ts), including the signing keys, imported
 *     with `createEmbedKeySet` so a malformed or public-only key fails now, not on
 *     the first token request;
 *   - every test-only flag is refused by a release build (one built without DS_E2E_BUILD=1);
 *   - the unauthenticated Studio is refused in production. It issues real credentials
 *     (tenant secrets, allowed origins), so until admin authentication exists it runs
 *     only in development, or in the loopback-bound e2e build.
 */
import { createEmbedKeySet } from '@ds/embed-auth';
import { catalogTokenProblem, studioEnabled } from './config';
import { embedConfig, refuseTestOnlyFlagsInRelease, studioMutationsAllowed } from './embed/config';

type Env = Readonly<Record<string, string | undefined>>;

export async function validateStartup(env: Env): Promise<void> {
  // First: a release build refuses every test-only flag, before anything reads one.
  refuseTestOnlyFlagsInRelease(env);
  if (studioEnabled(env) && !studioMutationsAllowed(env)) {
    throw new Error(
      '[studio] STUDIO_ENABLED=1 is refused in production: the Studio has no admin authentication yet and would let anyone issue embed secrets',
    );
  }
  const weakCatalogToken = catalogTokenProblem(env);
  if (weakCatalogToken) throw new Error(`[catalog] ${weakCatalogToken}`);
  if (env.DS_CATALOG_TOKEN?.trim() && !studioMutationsAllowed(env)) {
    throw new Error('[catalog] DS_CATALOG_TOKEN is refused in production: the all-tenants catalogue has no admin authentication yet');
  }
  const config = embedConfig(env);
  if (config.signing.kind === 'env') {
    try {
      await createEmbedKeySet(config.signing.current, config.signing.previous);
    } catch (error) {
      // The key library's messages name key ids, never key material.
      throw new Error(`[embed] invalid signing keys: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
