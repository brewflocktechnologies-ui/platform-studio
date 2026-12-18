/**
 * Filesystem DesignSystemStore (Node only). Layout mirrors the CDN:
 *   <root>/<id>/<version>/{tokens.css,tokens.json,manifest.json}   immutable
 *   <root>/<id>/current.json                                       { "version": "…" }
 *   <root>/_drafts/<id>/{…}                                         mutable
 * Writes go to a temporary sibling and are renamed into place, so a failed or
 * concurrent publish never leaves a half-written (and thus "burned") version.
 */
import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  artifactNames,
  assertValidSystemId,
  assertValidVersion,
  type ArtifactName,
  type DesignSystemArtifacts,
  type DesignSystemManifest,
  type DesignSystemStore,
} from './system';

/** True when `name` is a valid design-system id (the validator throws otherwise). */
function isSystemId(name: string): boolean {
  try {
    assertValidSystemId(name);
    return true;
  } catch {
    return false;
  }
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

async function readArtifacts(dir: string): Promise<DesignSystemArtifacts | undefined> {
  if (!(await exists(dir))) return undefined;
  const entries = await Promise.all(artifactNames.map(async (f) => [f, await readFile(join(dir, f), 'utf8')] as const));
  return Object.fromEntries(entries) as unknown as DesignSystemArtifacts;
}

/** All three artifacts present; when `expect` is given, the manifest must describe that id/version. */
function validateArtifacts(artifacts: DesignSystemArtifacts, expect?: { id: string; version: string }): void {
  for (const f of artifactNames) {
    if (typeof artifacts[f] !== 'string' || artifacts[f].length === 0) throw new Error(`Missing artifact ${f}`);
  }
  if (!expect) return;
  const manifest = JSON.parse(artifacts['manifest.json']) as Partial<DesignSystemManifest>;
  if (manifest.id !== expect.id || manifest.version !== expect.version) {
    throw new Error(`manifest.json describes ${manifest.id}@${manifest.version}, not ${expect.id}@${expect.version}`);
  }
}

/** Writes into a temp sibling, then renames into place (fails if the target exists). */
async function writeAtomically(dir: string, artifacts: DesignSystemArtifacts, { replace }: { replace: boolean }) {
  const tmp = `${dir}.tmp-${randomUUID()}`;
  await mkdir(tmp, { recursive: true });
  try {
    for (const f of artifactNames) await writeFile(join(tmp, f), artifacts[f]);
    if (replace) await rm(dir, { recursive: true, force: true });
    await rename(tmp, dir);
  } catch (err) {
    await rm(tmp, { recursive: true, force: true });
    throw err;
  }
}

export class FsDesignSystemStore implements DesignSystemStore {
  constructor(
    private readonly root: string,
    private readonly baseUrl = '/ds',
  ) {}

  async saveDraft(id: string, artifacts: DesignSystemArtifacts) {
    assertValidSystemId(id);
    validateArtifacts(artifacts);
    await mkdir(join(this.root, '_drafts'), { recursive: true });
    await writeAtomically(join(this.root, '_drafts', id), artifacts, { replace: true });
  }

  getDraft(id: string) {
    assertValidSystemId(id);
    return readArtifacts(join(this.root, '_drafts', id));
  }

  async publishVersion(id: string, version: string, artifacts: DesignSystemArtifacts) {
    assertValidSystemId(id);
    assertValidVersion(version);
    validateArtifacts(artifacts, { id, version });
    const dir = join(this.root, id, version);
    const taken = () => new Error(`Design system ${id}@${version} is already published (versions are immutable)`);
    if (await exists(dir)) throw taken();
    await mkdir(join(this.root, id), { recursive: true });
    try {
      await writeAtomically(dir, artifacts, { replace: false });
    } catch (err) {
      if (await exists(dir)) throw taken(); // lost a race with a concurrent publish
      throw err;
    }
  }

  getVersion(id: string, version: string) {
    assertValidSystemId(id);
    assertValidVersion(version);
    return readArtifacts(join(this.root, id, version));
  }

  async listVersions(id: string) {
    assertValidSystemId(id);
    const dir = join(this.root, id);
    if (!(await exists(dir))) return [];
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && !e.name.includes('.tmp-'))
      .map((e) => e.name)
      .sort();
  }

  async listSystems() {
    if (!(await exists(this.root))) return [];
    const entries = await readdir(this.root, { withFileTypes: true });
    const ids = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.includes('.tmp-') && isSystemId(e.name))
      // The store root also holds non-system folders (the fonts store); only a published `current` makes a system.
      .map((e) => e.name);
    const published = await Promise.all(ids.map(async (id) => ((await exists(join(this.root, id, 'current.json'))) ? id : undefined)));
    return published.filter((id): id is string => id !== undefined).sort();
  }

  async getCurrent(id: string) {
    assertValidSystemId(id);
    const file = join(this.root, id, 'current.json');
    if (!(await exists(file))) return undefined;
    return (JSON.parse(await readFile(file, 'utf8')) as { version: string }).version;
  }

  async setCurrent(id: string, version: string) {
    assertValidSystemId(id);
    assertValidVersion(version);
    if (!(await exists(join(this.root, id, version)))) throw new Error(`Cannot point ${id} at unpublished version ${version}`);
    const file = join(this.root, id, 'current.json');
    const tmp = `${file}.tmp-${randomUUID()}`;
    await writeFile(tmp, `${JSON.stringify({ version }, null, 2)}\n`);
    await rename(tmp, file);
  }

  async removeSystem(id: string) {
    assertValidSystemId(id);
    // The pointer goes first, so nothing resolves a half-deleted system; then the versions and the draft.
    await rm(join(this.root, id, 'current.json'), { force: true });
    await rm(join(this.root, id), { recursive: true, force: true });
    await rm(join(this.root, '_drafts', id), { recursive: true, force: true });
  }

  assetUrl(id: string, version: string, file: ArtifactName) {
    assertValidSystemId(id);
    assertValidVersion(version);
    return `${this.baseUrl}/${id}/${version}/${file}`;
  }
}
