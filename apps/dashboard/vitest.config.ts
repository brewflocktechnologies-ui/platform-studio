import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    server: {
      deps: {
        // Through @ds/token-compiler: @material/material-color-utilities 0.4.0 ships ESM with
        // extensionless relative imports that Node's resolver rejects; inlining lets Vite resolve them.
        inline: ['@material/material-color-utilities'],
      },
    },
  },
});
