/**
 * Seeds a writable design-system store from the built-in systems (`pnpm tokens`
 * output), so the Studio never writes into build output:
 *   node scripts/seed-store.mjs <store root> [--clean]
 * Each built-in system directory is replaced with the fresh build; tenant systems,
 * fonts and anything else in the store are kept. `--clean` empties the store root
 * and the Studio repository beside it (`studio/`) first, for a test run.
 */
import { cp, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const [target, flag] = process.argv.slice(2);
if (!target || (flag && flag !== '--clean')) {
  console.error('usage: node scripts/seed-store.mjs <store root> [--clean]');
  process.exit(2);
}
const storeRoot = resolve(target);
const builtIn = join(dirname(createRequire(import.meta.url).resolve('@brewflocktechnologies-ui/design-tokens/systems.json')), 'ds');

if (flag === '--clean') {
  await rm(storeRoot, { recursive: true, force: true });
  await rm(join(dirname(storeRoot), 'studio'), { recursive: true, force: true });
}
const systems = (await readdir(builtIn, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
for (const id of systems) {
  await rm(join(storeRoot, id), { recursive: true, force: true });
  await cp(join(builtIn, id), join(storeRoot, id), { recursive: true });
}
console.log(`[seed-store] ${systems.length} built-in systems → ${storeRoot}`);
