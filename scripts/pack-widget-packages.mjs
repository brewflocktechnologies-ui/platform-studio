#!/usr/bin/env node
// Packs the three packages the standalone chat widget builds against (@ds/tokens, @ds/engine, @ds/lit) into
// release-packages/*.tgz, all under one version. It rewrites their package.json versions, so run it on a clean
// checkout (the release workflow does): node scripts/pack-widget-packages.mjs 0.2.0
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const version = process.argv[2] ?? '';
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`Give a version such as 0.2.0 (got "${version}").`);
  process.exit(1);
}

const run = (command) => execSync(command, { cwd: root, stdio: 'inherit' });
const names = ['tokens', 'engine', 'lit'];

for (const name of names) {
  const file = `${root}packages/${name}/package.json`;
  const json = JSON.parse(readFileSync(file, 'utf8'));
  // pnpm pack turns each `workspace:*` between them into this version.
  writeFileSync(file, `${JSON.stringify({ ...json, version }, null, 2)}\n`);
}

run('pnpm tokens');
run('pnpm --filter @ds/lit build');

rmSync(`${root}release-packages`, { recursive: true, force: true });
// A test run leaves a coverage report that would be packed with the sources.
for (const name of names) rmSync(`${root}packages/${name}/coverage`, { recursive: true, force: true });
for (const name of names) run(`pnpm --filter @ds/${name} pack --pack-destination "${root}release-packages"`);

console.log(readdirSync(`${root}release-packages`).join('\n'));
