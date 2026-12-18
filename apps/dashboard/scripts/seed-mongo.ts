/**
 * Loads design systems and Studio records into the MongoDB store (DS_STORAGE=mongo). Safe to run again: it only adds
 * what is missing and never overwrites a published version, a draft, a tenant or embed settings that already exist.
 *
 *   tsx --env-file=<file with MONGO_URI> scripts/seed-mongo.ts [--ds <dir>]... [--studio <dir>]...
 *
 * The built-in systems (the design-tokens package's built Default) are always loaded: with MongoDB there is no read-only built-in store to
 * fall back on, so `default` must be in the database. `--ds <dir>` adds a directory of systems laid out like the
 * filesystem store (`<id>/<version>/{tokens.css,tokens.json,manifest.json}` and `<id>/current.json`), for example
 * a store directory such as `.data/ds`. `--studio <dir>` adds Studio records laid out like the filesystem repository (`tenants.json`,
 * `drafts/`, `versions/<system>/`, `embed/`), for example `.data/studio`.
 * A system's `current` pointer is set only when it has none, so a rollback made in the Studio survives a re-seed.
 *
 * Reads MONGO_URI and MONGO_DB from the environment (never from arguments, so a password is not in the command line).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { artifactNames, assertValidSystemId, assertValidVersion, type DesignSystemArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { builtInStoreRoot } from '../src/server/built-in-root';
import { mongoConfig, MongoDesignSystemStore, MongoStudioRepository, sharedDb } from '../src/server/mongo';
import { asEmbedSettings, emptyEmbedSettings, type StudioDraft, type VersionRecord } from '../src/server/studio/repository';
import type { TenantRecord } from '../src/tenants';

const argv = process.argv.slice(2);
const dirs = (flag: string) => argv.flatMap((a, i) => (a === flag && argv[i + 1] ? [resolve(argv[i + 1]!)] : []));
if (argv.some((a, i) => a.startsWith('--') && !['--ds', '--studio'].includes(a) && argv[i - 1] !== a)) {
  console.error('usage: tsx --env-file=<file> scripts/seed-mongo.ts [--ds <dir>]... [--studio <dir>]...');
  process.exit(2);
}

const db = sharedDb(mongoConfig());
const store = new MongoDesignSystemStore(db);
const repository = new MongoStudioRepository(db);

const readJson = async <T>(file: string): Promise<T | undefined> => {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
};
const subdirs = async (dir: string) =>
  (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.name.startsWith('_')).map((e) => e.name);
const files = async (dir: string) => (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((e) => e.isFile()).map((e) => e.name);

const counts = { versions: 0, pointers: 0, tenants: 0, drafts: 0, records: 0, embed: 0, kept: 0 };

async function seedSystems(root: string) {
  for (const id of await subdirs(root)) {
    try {
      assertValidSystemId(id);
    } catch {
      continue; // not a system (the filesystem store also holds `fonts/`)
    }
    const pointer = await readJson<{ version: string }>(join(root, id, 'current.json'));
    if (!pointer) continue;
    for (const version of await subdirs(join(root, id))) {
      try {
        assertValidVersion(version);
      } catch {
        continue;
      }
      const artifacts = Object.fromEntries(await Promise.all(artifactNames.map(async (name) => [name, await readFile(join(root, id, version, name), 'utf8')]))) as unknown as DesignSystemArtifacts;
      try {
        await store.publishVersion(id, version, artifacts);
        counts.versions++;
      } catch (error) {
        if (!/already published/.test(String(error))) throw error;
        counts.kept++;
      }
    }
    if (!(await store.getCurrent(id))) {
      await store.setCurrent(id, pointer.version);
      counts.pointers++;
    }
  }
}

async function seedStudio(root: string) {
  const known = new Set((await repository.listTenants()).map((t) => t.id));
  for (const record of (await readJson<{ tenants: TenantRecord[] }>(join(root, 'tenants.json')))?.tenants ?? []) {
    if (known.has(record.id)) counts.kept++;
    else {
      await repository.saveTenant(record);
      counts.tenants++;
    }
  }
  for (const name of await files(join(root, 'drafts'))) {
    const systemId = name.replace(/\.json$/, '');
    if (await repository.getDraft(systemId)) counts.kept++;
    else {
      await repository.saveDraft(systemId, (await readJson<StudioDraft>(join(root, 'drafts', name)))!);
      counts.drafts++;
    }
  }
  for (const systemId of await subdirs(join(root, 'versions'))) {
    for (const name of await files(join(root, 'versions', systemId))) {
      const record = (await readJson<VersionRecord>(join(root, 'versions', systemId, name)))!;
      try {
        await repository.saveVersion(systemId, record);
        counts.records++;
      } catch (error) {
        if (!/immutable/.test(String(error))) throw error;
        counts.kept++;
      }
    }
  }
  for (const name of await files(join(root, 'embed'))) {
    const tenantId = name.replace(/\.json$/, '');
    const settings = asEmbedSettings(await readJson(join(root, 'embed', name)));
    if (!settings) {
      console.error(`[seed-mongo] embed/${name} is not valid embed settings: skipped`);
      continue;
    }
    const stored = await repository.getEmbedSettings(tenantId);
    if (JSON.stringify(stored) !== JSON.stringify(emptyEmbedSettings())) counts.kept++;
    else {
      await repository.updateEmbedSettings(tenantId, () => settings);
      counts.embed++;
    }
  }
}

for (const root of [builtInStoreRoot(), ...dirs('--ds')]) await seedSystems(root);
for (const root of dirs('--studio')) await seedStudio(root);
console.log(
  `[seed-mongo] published ${counts.versions} versions, set ${counts.pointers} pointers, added ${counts.tenants} tenants, ${counts.drafts} drafts, ${counts.records} version records, ${counts.embed} embed settings; left ${counts.kept} existing as they were (database ${mongoConfig().dbName})`,
);
process.exit(0);
