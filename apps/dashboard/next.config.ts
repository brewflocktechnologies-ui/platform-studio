import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import { builtInStoreRoot, embedDistRoot } from './src/server/built-in-root';

const here = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = join(here, '..', '..');
// Vercel builds and runs in different directories, so there the build outputs are named from the app directory.
const buildOutput = (path: string) => (process.env.VERCEL ? relative(here, path) : path);

const nextConfig: NextConfig = {
  // Workspace packages export TypeScript source.
  transpilePackages: ['@ds/embed', '@ds/embed-auth', '@brewflocktechnologies-ui/design-tokens/runtime', '@ds/react', '@brewflocktechnologies-ui/design-tokens/compile', '@brewflocktechnologies-ui/design-tokens'],
  // Workspace packages live outside this app: trace and bundle from the monorepo root.
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  // Read from disk at request time, so file tracing cannot find them: the built-in token store and the embed build.
  outputFileTracingIncludes: {
    '/**': ['./node_modules/@brewflocktechnologies-ui/design-tokens/dist/ds/**/*', './node_modules/@brewflocktechnologies-ui/design-tokens/dist/fonts/**/*', '../../packages/embed/dist/embed/**/*'],
  },
  env: {
    DS_BUILTIN_STORE_ROOT: buildOutput(builtInStoreRoot()),
    DS_EMBED_DIST_ROOT: buildOutput(embedDistRoot()),
    // Always defined, so Next writes the build's value into the code: only a build made with DS_E2E_BUILD=1 (the e2e
    // suite's, playwright.config.ts) accepts the test-only flags; a release build never does (server/embed/config.ts).
    DS_E2E_BUILD: process.env.DS_E2E_BUILD === '1' ? '1' : '',
  },
  // The e2e suite builds a release build beside its own (e2e/startup.spec.ts); everything else uses `.next`.
  distDir: process.env.DS_NEXT_DIST_DIR || '.next',
  experimental: {
    serverActions: {
      // Same origin only: the Origin of a Server Action must equal its Host. No extra origins.
      allowedOrigins: [],
      // Studio uploads (a font is at most 2 MB, validated in the action). Next has no per-route
      // limit; proxy.ts rejects action POSTs early unless the Studio is on and the host registered.
      bodySizeLimit: '3mb',
    },
  },
  // `next dev` must not write files into the repo (it would generate AGENTS.md).
  agentRules: false,
};

export default nextConfig;
