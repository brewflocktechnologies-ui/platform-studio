#!/usr/bin/env node
/**
 * `pnpm clean:slate`: return the machine to a clean slate before a regression or a fresh start.
 *
 * 1. Stops every platform server or test runner started from THIS repo: processes listening on
 *    platform ports, plus orphaned vite / next / storybook / playwright / turbo processes whose
 *    command line is inside the repo. Processes outside the repo are never killed: a foreign
 *    process on a platform port is reported and the script exits 1.
 * 2. With `--outputs`, deletes build and test outputs (dist, .next, seeded stores, Storybook
 *    builds, test results, Turbo cache) so the next run rebuilds everything from source.
 *    node_modules are kept (reinstall with `pnpm install --frozen-lockfile`).
 *
 * Exit code 0 = clean. Prints what it stopped and removed.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const norm = (s) => s.replace(/\\/g, '/').toLowerCase();
const repoKey = norm(repo);

const envPorts = ['DASHBOARD_E2E_PORT', 'DASHBOARD_E2E_HOST_PORT', 'EMBED_HOST_PORT', 'EMBED_CDN_PORT']
  .map((k) => Number(process.env[k]))
  .filter(Number.isInteger);
const PORTS = new Set([3000, 3100, 3101, 3102, 5173, 5174, 5175, 6006, 6007, ...envPorts]);
const SERVER_PATTERN = /\b(vite|next|storybook|playwright|turbo|size-limit|cem)\b/i;

/** { pid, ppid, cmd } for every process (command lines included). */
function processes() {
  if (process.platform === 'win32') {
    const json = execFileSync(
      'powershell',
      ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress'],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
    return JSON.parse(json).map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, cmd: p.CommandLine ?? '' }));
  }
  const out = execFileSync('ps', ['-eo', 'pid=,ppid=,args='], { encoding: 'utf8' });
  return out.trim().split('\n').map((line) => {
    const [, pid, ppid, cmd] = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/) ?? [];
    return { pid: Number(pid), ppid: Number(ppid), cmd: cmd ?? '' };
  });
}

/** Map of port → pid for listeners on platform ports. */
function listeners() {
  const found = new Map();
  if (process.platform === 'win32') {
    const json = execFileSync(
      'powershell',
      ['-NoProfile', '-Command', 'Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Select-Object LocalPort,OwningProcess | ConvertTo-Json -Compress'],
      { encoding: 'utf8' },
    );
    const rows = json.trim() ? [JSON.parse(json)].flat() : [];
    for (const r of rows) if (PORTS.has(r.LocalPort)) found.set(r.LocalPort, r.OwningProcess);
  } else {
    const out = spawnSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], { encoding: 'utf8' }).stdout ?? '';
    let pid;
    for (const line of out.split('\n')) {
      if (line.startsWith('p')) pid = Number(line.slice(1));
      const port = line.startsWith('n') ? Number(line.split(':').pop()) : NaN;
      if (PORTS.has(port)) found.set(port, pid);
    }
  }
  return found;
}

function kill(pid) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else spawnSync('kill', ['-TERM', String(pid)], { stdio: 'ignore' });
}

// --- 1. Stop servers ---------------------------------------------------------
const all = processes();
const byPid = new Map(all.map((p) => [p.pid, p]));
const ancestors = new Set();
for (let p = byPid.get(process.pid); p && !ancestors.has(p.pid); p = byPid.get(p.ppid)) ancestors.add(p.pid);
const inRepo = (p) => norm(p.cmd).includes(repoKey);
/** A process belongs to this repo if it, or one of its (up to 4) ancestors, runs from inside it. */
const ownedByRepo = (p) => {
  for (let i = 0, cur = p; cur && i < 5; i += 1, cur = byPid.get(cur.ppid)) if (inRepo(cur)) return true;
  return false;
};

const targets = new Map();
const foreign = [];
for (const [port, pid] of listeners()) {
  const p = byPid.get(pid);
  if (!p) continue;
  if (ownedByRepo(p)) targets.set(pid, `port ${port}: ${p.cmd}`);
  else foreign.push(`port ${port} is held by pid ${pid} outside this repo: ${p.cmd || '(no command line)'}`);
}
for (const p of all) {
  if (!ancestors.has(p.pid) && inRepo(p) && SERVER_PATTERN.test(p.cmd)) targets.set(p.pid, p.cmd);
}
for (const pid of ancestors) targets.delete(pid);

for (const [pid, why] of targets) {
  kill(pid);
  console.log(`[clean-slate] stopped ${pid}  ${why.replace(/\s+/g, ' ').slice(0, 160)}`);
}
if (targets.size === 0) console.log('[clean-slate] no platform servers were running');

// Give killed processes a moment to release their ports, then re-check.
await new Promise((r) => setTimeout(r, targets.size ? 1500 : 0));
const still = [...listeners().entries()].filter(([, pid]) => !foreign.some((f) => f.includes(`pid ${pid} `)));
for (const [port, pid] of still) foreign.push(`port ${port} is still held by pid ${pid}`);

// --- 2. Outputs ----------------------------------------------------------------
if (process.argv.includes('--outputs')) {
  const dirs = [
    '.turbo',
    'test-results',
    'packages/tokens/dist',
    'packages/tokens/build',
    'packages/tokens/.build.lock',
    'packages/embed/dist',
    'packages/lit/dist',
    'packages/react/dist',
    'packages/react/public/r',
    'apps/dashboard/.next',
    'apps/dashboard/.data',
    'apps/dashboard/public/vendor',
    'apps/embed-fixture/generated',
    'apps/storybook/storybook-static',
    'packages/lit/storybook-static',
  ];
  for (const base of ['packages', 'apps']) {
    for (const pkg of readdirSync(join(repo, base), { withFileTypes: true }).filter((d) => d.isDirectory())) {
      dirs.push(`${base}/${pkg.name}/.turbo`, `${base}/${pkg.name}/test-results`, `${base}/${pkg.name}/playwright-report`);
    }
  }
  let removed = 0;
  for (const rel of dirs) {
    const abs = join(repo, rel);
    if (!existsSync(abs)) continue;
    rmSync(abs, { recursive: true, force: true });
    removed += 1;
    console.log(`[clean-slate] removed ${rel}`);
  }
  if (removed === 0) console.log('[clean-slate] no build outputs to remove');
}

if (foreign.length) {
  for (const line of foreign) console.error(`[clean-slate] BLOCKED: ${line}`);
  console.error('[clean-slate] Free those ports (or set the *_PORT env overrides) before starting.');
  process.exit(1);
}
console.log('[clean-slate] clean');
