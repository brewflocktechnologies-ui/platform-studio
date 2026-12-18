import { defineConfig } from 'vitest/config';

/**
 * Two projects: fast jsdom unit tests, and real-browser tests (Vitest browser mode,
 * Playwright Chromium) for behaviour jsdom cannot model: the cascade across shadow
 * roots, adopted stylesheets and computed custom properties.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: { name: 'unit', environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'], exclude: ['test/**/*.browser.test.ts'] },
      },
      {
        test: {
          name: 'browser',
          include: ['test/**/*.browser.test.ts'],
          // Vitest's default API port (63315) falls inside a range Windows can reserve (Hyper-V / WinNAT), which fails
          // with `listen EACCES`. A fixed port outside the usual reserved ranges, different per package.
          browser: { enabled: true, provider: 'playwright', headless: true, api: { port: 63600 }, instances: [{ browser: 'chromium' }] },
        },
      },
    ],
  },
});
