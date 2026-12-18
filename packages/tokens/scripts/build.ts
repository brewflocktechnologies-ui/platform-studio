/**
 * Static design-system build (the Default system), in the frozen format.
 *
 *   sources/default/base.tokens.json + <mode>.tokens.json   DTCG, canonical names
 *     → adapter map → derive rules → complete canonical set per mode
 *   Tenant systems are not built here: they are Studio data that `extends` Default.
 *
 * Compilation and emission live in `@ds/tokens/compile` (shared with
 * `@ds/token-compiler`); this script only reads sources and orchestrates.
 * These sources are repo-owned and trusted: they get built-in privileges (vendor
 * contrast exceptions, `:root` for `default`) and skip the compiler's sanitizer and
 * generators. `@ds/token-compiler` (which depends on this package, so cannot be
 * called from here) proves parity: its trusted `compileBuiltIn` path compiles the
 * same sources to byte-identical artifacts.
 * Each design system is published through the DesignSystemStore into
 * dist/ds/<id>/<version>/{tokens.css,tokens.json,manifest.json} (+ current.json).
 * Also emitted: dist/css/all.css (every system, for no-flash boot) and
 * dist/systems.json (the built-in catalog imported by `@ds/tokens`).
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalTokenNames, canonicalVersion, colorModes } from '../src/canonical.ts';
import { artifactsFor, assembleSystem, builtInPrivileges, modeRecord } from '../src/compile.ts';
import { FsDesignSystemStore } from '../src/store-fs.ts';
import type { DesignSystem } from '../src/system.ts';
import { mergeDtcg, themeSources, type DtcgTree } from '../src/adapters/index.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { version: string };

const readJson = async (rel: string) => JSON.parse(await readFile(join(root, rel), 'utf8')) as DtcgTree;

async function compilePresets(): Promise<DesignSystem[]> {
  const presets: DesignSystem[] = [];
  for (const preset of themeSources) {
    const base = await readJson(`${preset.dir}/base.tokens.json`);
    const modeTrees = await Promise.all(colorModes.map((mode) => readJson(`${preset.dir}/${mode}.tokens.json`)));
    const layers = modeRecord((m) => ({ authored: preset.map(mergeDtcg(base, modeTrees[colorModes.indexOf(m)])) }));
    presets.push(assembleSystem({ id: preset.id, label: preset.label, version }, layers, builtInPrivileges(preset.id).trust));
  }
  return presets;
}

// ---------------------------------------------------------------------------
// Safe to run concurrently (every dev server's root script starts with `pnpm tokens`):
// builds are serialised by a lock file, and a build whose inputs are unchanged since
// the last complete build is skipped, so a running server never sees `dist/` wiped.
// `--force` rebuilds regardless.
// ---------------------------------------------------------------------------
const FORCE = process.argv.includes('--force');
const INPUTS = ['package.json', 'sources', 'src', 'scripts'];
const stampFile = join(distDir, '.inputs.sha256');
const lockFile = join(root, '.build.lock');
const LOCK_STALE_MS = 120_000;

async function inputFiles(rel: string): Promise<string[]> {
  const info = await stat(join(root, rel));
  if (!info.isDirectory()) return [rel];
  const entries = await readdir(join(root, rel), { withFileTypes: true });
  const nested = await Promise.all(entries.map((e) => inputFiles(`${rel}/${e.name}`)));
  return nested.flat();
}

async function inputsFingerprint(): Promise<string> {
  const hash = createHash('sha256');
  const files = (await Promise.all(INPUTS.map(inputFiles))).flat().sort((a, b) => Number(a > b) - Number(a < b));
  for (const file of files) hash.update(`${file}\0`).update(await readFile(join(root, file))).update('\0');
  return hash.digest('hex');
}

/** Runs `fn` while holding the build lock; waits for (or clears a stale) lock held by another build. */
async function withBuildLock(fn: () => Promise<void>): Promise<void> {
  const deadline = Date.now() + LOCK_STALE_MS;
  for (;;) {
    try {
      await writeFile(lockFile, String(process.pid), { flag: 'wx' });
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      const age = Date.now() - ((await stat(lockFile).catch(() => undefined))?.mtimeMs ?? Date.now());
      if (age > LOCK_STALE_MS) await rm(lockFile, { force: true });
      else if (Date.now() > deadline) throw new Error('Timed out waiting for another token build to finish');
      else await new Promise((r) => setTimeout(r, 200));
    }
  }
  try {
    await fn();
  } finally {
    await rm(lockFile, { force: true });
  }
}

async function main() {
  await withBuildLock(async () => {
    const fingerprint = await inputsFingerprint();
    const previous = await readFile(stampFile, 'utf8').catch(() => '');
    if (!FORCE && previous === fingerprint) {
      console.log('tokens up to date (inputs unchanged; use --force to rebuild)');
      return;
    }
    await build();
    // Written last: an interrupted build is never mistaken for a complete one.
    await writeFile(stampFile, fingerprint);
  });
}

async function build() {
  await rm(join(root, 'build'), { recursive: true, force: true });
  await rm(distDir, { recursive: true, force: true });
  const store = new FsDesignSystemStore(join(distDir, 'ds'));
  const systems = await compilePresets();

  const allCss: string[] = [];
  for (const system of systems) {
    const artifacts = await artifactsFor(system, builtInPrivileges(system.manifest.id, system.manifest.extends));
    await store.publishVersion(system.manifest.id, version, artifacts);
    await store.setCurrent(system.manifest.id, version);
    allCss.push(artifacts['tokens.css']);
    console.log(`system ${system.manifest.id.padEnd(20)} ${canonicalTokenNames.length} tokens × ${colorModes.length} modes`);
  }

  await mkdir(join(distDir, 'css'), { recursive: true });
  await writeFile(join(distDir, 'css', 'all.css'), allCss.join('\n'));
  await writeFile(join(distDir, 'systems.json'), `${JSON.stringify({ canonicalVersion, systems }, null, 2)}\n`);
  console.log(`css    all.css              ${systems.length} design systems bundled`);
}

try {
  await main();
} catch (err) {
  console.error(err);
  process.exit(1);
}
