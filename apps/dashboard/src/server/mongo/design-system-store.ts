/**
 * MongoDB DesignSystemStore: the same contract as `FsDesignSystemStore` (@ds/tokens/store).
 *   ds_versions  one document per published version, `_id` = `<id>@<version>`: a second insert fails, so a version is
 *                immutable and a concurrent publish has exactly one winner.
 *   ds_current   the `current` pointer per system (`rev` moves with every change: the cache stamp of the pointer).
 *   ds_drafts    the mutable draft per system.
 */
import {
  artifactNames,
  assertValidSystemId,
  assertValidVersion,
  type ArtifactName,
  type DesignSystemArtifacts,
  type DesignSystemManifest,
  type DesignSystemStore,
} from '@brewflocktechnologies-ui/design-tokens';
import { isDuplicateKey, openCollections, type Artifact, type DbProvider } from './client';

/** The order a plain `.sort()` gives (UTF-16 code units), stated: ids and versions are ASCII, and the file store sorts the same way. */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const toFiles = (artifacts: DesignSystemArtifacts): Artifact[] => artifactNames.map((name) => ({ name, content: artifacts[name] }));
const fromFiles = (files: Artifact[]): DesignSystemArtifacts => Object.fromEntries(files.map((f) => [f.name, f.content])) as unknown as DesignSystemArtifacts;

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

export class MongoDesignSystemStore implements DesignSystemStore {
  constructor(
    private readonly db: DbProvider,
    private readonly baseUrl = '/ds',
  ) {}

  #c() {
    return openCollections(this.db);
  }

  async saveDraft(id: string, artifacts: DesignSystemArtifacts) {
    assertValidSystemId(id);
    validateArtifacts(artifacts);
    const { dsDrafts } = await this.#c();
    await dsDrafts.replaceOne({ _id: id }, { files: toFiles(artifacts), updatedAt: new Date() }, { upsert: true });
  }

  async getDraft(id: string) {
    assertValidSystemId(id);
    const doc = await (await this.#c()).dsDrafts.findOne({ _id: id });
    return doc ? fromFiles(doc.files) : undefined;
  }

  async publishVersion(id: string, version: string, artifacts: DesignSystemArtifacts) {
    assertValidSystemId(id);
    assertValidVersion(version);
    validateArtifacts(artifacts, { id, version });
    const { dsVersions } = await this.#c();
    try {
      await dsVersions.insertOne({ _id: `${id}@${version}`, systemId: id, version, files: toFiles(artifacts), createdAt: new Date() });
    } catch (error) {
      if (isDuplicateKey(error)) throw new Error(`Design system ${id}@${version} is already published (versions are immutable)`);
      throw error;
    }
  }

  async getVersion(id: string, version: string) {
    assertValidSystemId(id);
    assertValidVersion(version);
    const doc = await (await this.#c()).dsVersions.findOne({ _id: `${id}@${version}` });
    return doc ? fromFiles(doc.files) : undefined;
  }

  async listVersions(id: string) {
    assertValidSystemId(id);
    const docs = await (await this.#c()).dsVersions.find({ systemId: id }, { projection: { version: 1 } }).toArray();
    return docs.map((d) => d.version).sort(byCodeUnit);
  }

  async listSystems() {
    const docs = await (await this.#c()).dsCurrent.find({}, { projection: { _id: 1 } }).toArray();
    return docs.map((d) => d._id).sort(byCodeUnit);
  }

  async getCurrent(id: string) {
    assertValidSystemId(id);
    return (await (await this.#c()).dsCurrent.findOne({ _id: id }))?.version;
  }

  async setCurrent(id: string, version: string) {
    assertValidSystemId(id);
    assertValidVersion(version);
    const { dsVersions, dsCurrent } = await this.#c();
    if (!(await dsVersions.countDocuments({ _id: `${id}@${version}` }, { limit: 1 }))) throw new Error(`Cannot point ${id} at unpublished version ${version}`);
    await dsCurrent.updateOne({ _id: id }, { $set: { version }, $inc: { rev: 1 } }, { upsert: true });
  }

  /** A fingerprint of the system's `current` pointer: moves on publish, rollback and recompile, in any instance. */
  async currentStamp(id: string): Promise<string | undefined> {
    assertValidSystemId(id);
    const doc = await (await this.#c()).dsCurrent.findOne({ _id: id });
    return doc ? `${doc.version}:${doc.rev}` : undefined;
  }

  async removeSystem(id: string) {
    assertValidSystemId(id);
    const { dsCurrent, dsVersions, dsDrafts } = await this.#c();
    // The pointer goes first, so nothing resolves a half-deleted system; then the versions and the draft.
    await dsCurrent.deleteOne({ _id: id });
    await dsVersions.deleteMany({ systemId: id });
    await dsDrafts.deleteOne({ _id: id });
  }

  assetUrl(id: string, version: string, file: ArtifactName) {
    assertValidSystemId(id);
    assertValidVersion(version);
    return `${this.baseUrl}/${id}/${version}/${file}`;
  }
}
