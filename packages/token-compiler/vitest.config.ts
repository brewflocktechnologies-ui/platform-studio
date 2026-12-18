import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The 200-seed WCAG corpus takes ~1 s alone but nearly 5 s when Turbo runs every
    // package in parallel; give CPU-bound tests headroom instead of a load-dependent flake.
    testTimeout: 30_000,
    server: {
      deps: {
        // @material/material-color-utilities 0.4.0 ships ESM with extensionless relative imports
        // (dynamiccolor/color_spec_2025.js → './dynamic_color'), which Node's own ESM resolver
        // rejects. Inlining lets Vite resolve them; tsx and bundlers already do.
        inline: ['@material/material-color-utilities'],
      },
    },
  },
});
