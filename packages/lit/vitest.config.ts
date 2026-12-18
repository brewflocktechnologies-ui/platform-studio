/// <reference types="@vitest/browser/providers/playwright" />
import { defineConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';

/** Emulates media features (e.g. `prefers-reduced-motion`) for the test page. */
const emulateMedia: BrowserCommand<[{ reducedMotion?: 'reduce' | 'no-preference'; colorScheme?: 'light' | 'dark' }]> = async (
  ctx,
  media,
) => {
  if (ctx.provider.name !== 'playwright') throw new Error('emulateMedia needs the playwright provider');
  await ctx.page.emulateMedia(media);
};

/**
 * Real-browser tests only (Vitest browser mode, Playwright Chromium): form
 * association, focus delegation, shadow-root cascade, scoped registries and
 * logical properties cannot be modelled in jsdom.
 */
export default defineConfig({
  // Vite transforms with target `esnext`, where esbuild assumes native TC39
  // decorators. No browser ships them yet, so lower them (and `accessor`).
  esbuild: { target: 'es2022' },
  test: {
    include: ['test/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      provider: 'playwright',
      headless: true,
      // Vitest's default API port (63315) falls inside a range Windows can reserve (Hyper-V / WinNAT), which fails
      // with `listen EACCES`. A fixed port outside the usual reserved ranges, different per package so parallel runs do not collide.
      api: { port: 63601 },
      instances: [{ browser: 'chromium' }],
      commands: { emulateMedia },
    },
  },
});
