/**
 * A production server refuses to start with an unsafe configuration: `next start`
 * (the build the suite's web server made) is run with each configuration and must
 * exit non-zero with a `[startup]` message instead of serving.
 */
import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateEmbedSigningKey } from '@ds/embed-auth';
import { E2E_PORT, E2E_STORE_ROOT } from '../playwright.config';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = E2E_PORT + 2;

/** Runs `command` in the app with `env` and resolves with its exit code and output, or fails if it is still running after `ms`. */
function run(command: string, env: Record<string, string | undefined>, ms = 60_000): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      cwd: APP,
      shell: true,
      env: { ...process.env, NODE_ENV: 'production', DS_STORE_ROOT: E2E_STORE_ROOT, ...env },
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} kept running:\n${output}`));
    }, ms);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

/** Runs `next start` with `env` (the suite's e2e build, unless `env` names another build directory). */
const start = (env: Record<string, string | undefined>) => run(`pnpm exec next start -H 127.0.0.1 -p ${PORT}`, env);

test.describe.configure({ timeout: 600_000 });

test('production exits at start: the Studio on a real origin, test-only flags on a real origin, no proxy hop count', async () => {
  const { privateJwk } = await generateEmbedSigningKey('startup-check');
  const real = { PLATFORM_ORIGIN: 'https://app.example.com', TRUSTED_PROXY_HOPS: '1', EMBED_SIGNING_JWK: JSON.stringify(privateJwk) };
  for (const [what, env, message] of [
    ['the unauthenticated Studio', { ...real, STUDIO_ENABLED: '1', STUDIO_E2E_UNAUTHENTICATED: '1' }, /STUDIO_ENABLED=1 is refused in production/],
    ['a test-only flag', { ...real, EMBED_EPHEMERAL_SIGNING_KEY: '1' }, /test-only: refused in production/],
    ['no TRUSTED_PROXY_HOPS', { ...real, TRUSTED_PROXY_HOPS: '' }, /TRUSTED_PROXY_HOPS is required/],
  ] as const) {
    const { code, output } = await start(env);
    expect(code, what).not.toBe(0);
    expect(output, what).toMatch(/\[startup\]/);
    expect(output, what).toMatch(message);
    expect(output, what).not.toContain(privateJwk.d as string);
  }
});

test('a release build (built without DS_E2E_BUILD=1) never accepts a test-only flag: with all of them, a loopback origin and the switch set at run time, it exits at start', async () => {
  // Built beside the suite's own build (which the running server uses), as a release is built: without the switch.
  const releaseDir = '.next-release';
  const built = await run('pnpm exec next build', { DS_E2E_BUILD: undefined, DS_NEXT_DIST_DIR: releaseDir }, 540_000);
  expect(built.code, built.output).toBe(0);

  const { code, output } = await start({
    DS_NEXT_DIST_DIR: releaseDir,
    // Set at run time: the release build's code holds the value it was built with.
    DS_E2E_BUILD: '1',
    PLATFORM_ORIGIN: `http://127.0.0.1:${PORT}`,
    TRUSTED_PROXY_HOPS: '0',
    EMBED_ALLOW_LOCALHOST: '1',
    EMBED_EPHEMERAL_SIGNING_KEY: '1',
    STUDIO_E2E_UNAUTHENTICATED: '1',
    STUDIO_ENABLED: '1',
  });
  expect(code).not.toBe(0);
  expect(output).toMatch(/\[startup\] \[embed\] EMBED_ALLOW_LOCALHOST, EMBED_EPHEMERAL_SIGNING_KEY, STUDIO_E2E_UNAUTHENTICATED are test-only: refused in production, and this release build never accepts them/);
});
