#!/usr/bin/env node
/**
 * Unit-test coverage for SonarCloud (`pnpm coverage`).
 *
 * Runs every workspace package's Vitest suite (the packages whose `test` script runs vitest) with V8
 * coverage and an lcov report, then merges the reports into `coverage/lcov.info` at the repo root with
 * every `SF:` path relative to the root, the form `sonar.javascript.lcov.reportPaths` resolves
 * (sonar-project.properties). No Vitest config changes: coverage is switched on from the command line.
 *
 * Needs what `pnpm test` needs: `pnpm build` (or at least `pnpm tokens` and the packages' builds) first,
 * and Playwright's Chromium for the browser-mode suites (@ds/engine, @ds/lit). Exits 1 if any suite fails,
 * after writing the report for the ones that ran.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const toPosix = (path) => path.split('\\').join('/');

/** Workspace packages (packages/*, apps/*) whose `test` script runs Vitest. */
const suites = ['packages', 'apps'].flatMap((group) =>
  readdirSync(join(root, group), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, group, entry.name, 'package.json')))
    .map((entry) => {
      const dir = `${group}/${entry.name}`;
      const manifest = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'));
      return { dir, name: manifest.name, test: manifest.scripts?.test ?? '' };
    })
    .filter((pkg) => pkg.test.includes('vitest')),
);

const failed = [];
const merged = [];
for (const { dir, name } of suites) {
  const reportDir = join(root, dir, 'coverage');
  rmSync(reportDir, { recursive: true, force: true });
  console.log(`\n=== ${name} (${dir})`);
  const command = [
    'pnpm', '--filter', name, 'exec', 'vitest', 'run',
    '--coverage.enabled', '--coverage.provider=v8', '--coverage.reporter=lcov', '--coverage.reportsDirectory=coverage',
  ].join(' ');
  // One command line through the shell: pnpm is a .cmd shim on Windows. Package names hold no spaces or shell characters.
  const { status } = spawnSync(command, { cwd: root, stdio: 'inherit', shell: true });
  if (status !== 0) failed.push(name);

  const lcov = join(reportDir, 'lcov.info');
  if (!existsSync(lcov)) continue;
  // `SF:` paths are relative to the package (or absolute): make them relative to the repo root.
  const lines = readFileSync(lcov, 'utf8').split(/\r?\n/).map((line) => {
    if (!line.startsWith('SF:')) return line;
    const file = line.slice(3);
    return `SF:${toPosix(relative(root, isAbsolute(file) ? file : resolve(root, dir, file)))}`;
  });
  merged.push(lines.join('\n').trimEnd());
}

mkdirSync(join(root, 'coverage'), { recursive: true });
writeFileSync(join(root, 'coverage', 'lcov.info'), `${merged.join('\n')}\n`);
console.log(`\ncoverage/lcov.info: ${merged.length} of ${suites.length} suites reported.`);
if (failed.length) {
  console.error(`Failed: ${failed.join(', ')}`);
  process.exit(1);
}
