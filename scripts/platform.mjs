#!/usr/bin/env node
/**
 * `pnpm platform`: start the whole platform locally, in the right order.
 *
 * 1. Build once, sequentially: design tokens, the embed bundle, the dashboard's
 *    Lit pre-bundle and its seeded store. Starting servers independently would
 *    run these steps several times in parallel and race on shared `dist/` folders.
 * 2. Start every server in parallel without rebuilding: lab, dashboard, embed
 *    fixture, and Storybook (React + Lit).
 * 3. Wait until each answers HTTP, then print the URLs. Ctrl+C stops them all.
 *
 * Tenants published in the Studio reach the lab and both Storybooks (after a browser refresh): the dashboard
 * serves a catalogue of them and the dev servers read it, with one token made for this session.
 * See docs/integration/platform-catalog.md.
 *
 * Flags: `--only=lab,dashboard,fixture,storybook` starts a subset.
 */
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { request } from 'node:http';

const SERVERS = {
  lab: { cmd: 'pnpm --filter lab dev', url: 'http://localhost:5173/' },
  dashboard: { cmd: 'pnpm --filter dashboard dev:serve', url: 'http://localhost:3000/' },
  fixture: { cmd: 'pnpm --filter embed-fixture dev', url: 'http://localhost:5174/clean.html' },
  storybook: { cmd: 'pnpm --parallel --filter storybook --filter @ds/lit storybook', url: 'http://localhost:6006/' },
};

// The catalogue token: shared by the dashboard (which serves the catalogue) and the dev servers (which read it).
// Export DS_CATALOG_TOKEN (32+ characters) before `pnpm platform` to choose it, for example so `pnpm smoke` can read it too.
const catalogToken = process.env.DS_CATALOG_TOKEN?.trim() || randomBytes(32).toString('hex');
if (catalogToken.length < 32) {
  // The dashboard refuses to start with a weak token; say so before building anything.
  console.error('[platform] DS_CATALOG_TOKEN must be at least 32 characters (unset it, and a random one is made for the session).');
  process.exit(2);
}
const catalogEnv = { ...process.env, DS_CATALOG_TOKEN: catalogToken, DS_PLATFORM_URL: process.env.DS_PLATFORM_URL ?? 'http://127.0.0.1:3000' };
const readsCatalog = new Set(['lab', 'dashboard', 'storybook']);

const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',');
const selected = Object.entries(SERVERS).filter(([name]) => !only || only.includes(name));
if (only?.some((name) => !(name in SERVERS))) {
  console.error(`Unknown server in --only. Choose from: ${Object.keys(SERVERS).join(', ')}`);
  process.exit(2);
}
const wants = (name) => selected.some(([n]) => n === name);

function step(label, cmd) {
  console.log(`\n[platform] ${label}: ${cmd}`);
  const { status } = spawnSync(cmd, { stdio: 'inherit', shell: true });
  if (status !== 0) {
    console.error(`[platform] ${label} failed (exit ${status}); nothing was started.`);
    process.exit(status ?? 1);
  }
}

step('tokens', 'pnpm tokens');
if (wants('dashboard') || wants('fixture')) step('embed bundle', 'pnpm --filter @ds/embed build');
if (wants('dashboard')) step('dashboard prepare', 'pnpm --filter dashboard dev:prepare');

const children = selected.map(([name, { cmd }]) => {
  const child = spawn(cmd, { stdio: ['ignore', 'pipe', 'pipe'], shell: true, env: readsCatalog.has(name) ? catalogEnv : process.env });
  const prefix = `[${name}] `;
  const relay = (stream, out) =>
    stream.on('data', (chunk) => out.write(chunk.toString().replace(/^(?=.)/gm, prefix)));
  relay(child.stdout, process.stdout);
  relay(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`[platform] ${name} exited (code ${code}); stopping the rest.`);
      stopAll(1);
    }
  });
  return { name, child };
});

let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const { child } of children) {
    if (child.exitCode !== null) continue;
    // shell: true wraps each server in a shell; kill the whole tree.
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  process.exit(code);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

const answers = (url) =>
  new Promise((resolve) => {
    const req = request(url, { method: 'GET', timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => req.destroy());
    req.end();
  });

/** `localhost` may resolve to ::1 while a server binds 127.0.0.1 (or the reverse): accept either. */
const candidates = (url) => [url, url.replace('//localhost:', '//127.0.0.1:')];

async function waitFor(url, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await Promise.all(candidates(url).map(answers))).some(Boolean)) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

const ready = await Promise.all(selected.map(async ([name, { url }]) => [name, url, await waitFor(url)]));
console.log(`\n[platform] ${'-'.repeat(60)}`);
for (const [name, url, ok] of ready) console.log(`[platform] ${ok ? 'ready  ' : 'NOT UP '} ${name.padEnd(10)} ${url}`);
if (wants('dashboard')) console.log('[platform]          tenants    http://github.localhost:3000/  http://google.localhost:3000/  http://microsoft.localhost:3000/  Studio: /studio');
if (wants('storybook')) console.log('[platform]          lit        http://localhost:6007/');
if (wants('dashboard')) console.log('[platform]          themes     http://localhost:3000/studio/themes  (every tenant, light and dark)');
if (wants('dashboard') && (wants('lab') || wants('storybook'))) console.log('[platform]          catalogue  tenants published in the Studio show in the lab and Storybook after a browser refresh');
console.log('[platform] Ctrl+C stops everything.');
if (ready.some(([, , ok]) => !ok)) stopAll(1);
