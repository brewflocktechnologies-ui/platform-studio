import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Dedicated port: the suite never attaches to a dev server (`pnpm dashboard` uses 3000).
 * DASHBOARD_E2E_PORT overrides it, e.g. to run beside another checkout's suite.
 */
export const E2E_PORT = Number(process.env.DASHBOARD_E2E_PORT ?? 3100);
const baseURL = `http://localhost:${E2E_PORT}`;

/**
 * The platform origin (embed build, panel, embed auth API). A second port serves the
 * test host pages that embed the chat: DASHBOARD_E2E_HOST_PORT, default the next port.
 */
export const E2E_PLATFORM_ORIGIN = `http://127.0.0.1:${E2E_PORT}`;
export const E2E_EMBED_HOST_PORT = Number(process.env.DASHBOARD_E2E_HOST_PORT ?? E2E_PORT + 1);

/** The all-tenants catalogue's token in this run (GET /api/design-systems; loopback e2e build only). */
export const E2E_CATALOG_TOKEN = 'dashboard-e2e-catalog-token-0123456789abcdef';

/** The only host that may manage tenants in this run. */
export const E2E_ADMIN_HOST = `localhost:${E2E_PORT}`;

/**
 * The server's writable store: a fresh copy of the built-in systems (`pnpm tokens`
 * output) per run, so the Studio tests never mutate packages/tokens/dist. The Studio
 * repository is created beside it (`studio/`). One per port, so parallel runs don't collide.
 */
export const E2E_STORE_ROOT = join(tmpdir(), `studio-dashboard-e2e-${E2E_PORT}`, 'ds');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    viewport: { width: 1280, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    // Production server on loopback only: the first-paint assertions are about what `next start` sends.
    command: `node scripts/seed-store.mjs "${E2E_STORE_ROOT}" --clean && pnpm exec tsx scripts/register-e2e-tenants.ts "${E2E_STORE_ROOT}" && pnpm run build && pnpm exec next start -H 127.0.0.1 -p ${E2E_PORT}`,
    url: `http://127.0.0.1:${E2E_PORT}/ds/default/current.json`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      // A build for this suite: the only kind that accepts the test-only flags below (next.config.ts).
      DS_E2E_BUILD: '1',
      STUDIO_ENABLED: '1',
      DS_STORE_ROOT: E2E_STORE_ROOT,
      STUDIO_ADMIN_HOST: E2E_ADMIN_HOST,
      PLATFORM_ORIGIN: E2E_PLATFORM_ORIGIN,
      TRUSTED_PROXY_HOPS: '0',
      // Test only, and accepted only by this e2e build (DS_E2E_BUILD) on a loopback PLATFORM_ORIGIN:
      // http://localhost host pages, a throwaway signing key, the unauthenticated Studio.
      EMBED_ALLOW_LOCALHOST: '1',
      EMBED_EPHEMERAL_SIGNING_KEY: '1',
      STUDIO_E2E_UNAUTHENTICATED: '1',
      // The all-tenants catalogue (GET /api/design-systems): on, like the Studio, only in this loopback build.
      DS_CATALOG_TOKEN: E2E_CATALOG_TOKEN,
    },
  },
});
