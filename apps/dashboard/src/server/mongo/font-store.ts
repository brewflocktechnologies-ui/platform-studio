/**
 * MongoDB FontStore: the same contract as `FsFontStore` (studio/fonts.ts). One document per file and scope
 * (`draft`: private, `public`: served from `/fonts/<tenant>/`), content-addressed by SHA-256. A font is at most
 * 2 MB, far under a document's 16 MB limit. The per-tenant quota counts a file once across both scopes.
 */
import { createHash } from 'node:crypto';
import { Binary } from 'mongodb';
import { assertValidSystemId } from '@brewflocktechnologies-ui/design-tokens';
import { FONT_QUOTA, FontQuotaError, woff2Problem, type FontStore } from '../studio/fonts';
import { openCollections, type DbProvider } from './client';

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const checkedSha = (sha256: string) => {
  if (!SHA256_PATTERN.test(sha256)) throw new Error('Invalid font hash');
  return sha256;
};
const bytesOf = (binary: Binary): Uint8Array => Uint8Array.from(binary.buffer.subarray(0, binary.length()));

export class MongoFontStore implements FontStore {
  constructor(private readonly db: DbProvider) {}

  #c() {
    return openCollections(this.db);
  }

  async putDraft(tenantId: string, bytes: Uint8Array): Promise<string> {
    assertValidSystemId(tenantId);
    const problem = woff2Problem(bytes);
    if (problem) throw new Error(problem);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const { fonts } = await this.#c();
    // sha256 → size of every stored file of the tenant (draft and public counted once).
    const usage = new Map((await fonts.find({ tenantId }, { projection: { sha256: 1, size: 1 } }).toArray()).map((d) => [d.sha256, d.size]));
    if (!usage.has(sha256)) {
      const total = [...usage.values()].reduce((a, b) => a + b, 0);
      if (usage.size + 1 > FONT_QUOTA.files || total + bytes.byteLength > FONT_QUOTA.bytes) throw new FontQuotaError();
    }
    await fonts.updateOne({ tenantId, sha256, scope: 'draft' }, { $setOnInsert: { size: bytes.byteLength, bytes: new Binary(bytes) } }, { upsert: true });
    return sha256;
  }

  async getDraft(tenantId: string, sha256: string) {
    assertValidSystemId(tenantId);
    const doc = await (await this.#c()).fonts.findOne({ tenantId, sha256: checkedSha(sha256), scope: 'draft' });
    return doc ? bytesOf(doc.bytes) : this.get(tenantId, sha256);
  }

  async publish(tenantId: string, sha256: string): Promise<void> {
    assertValidSystemId(tenantId);
    checkedSha(sha256);
    const { fonts } = await this.#c();
    if (await fonts.countDocuments({ tenantId, sha256, scope: 'public' }, { limit: 1 })) return;
    const draft = await fonts.findOne({ tenantId, sha256, scope: 'draft' });
    if (!draft) throw new Error(`Font ${sha256} of ${tenantId} is not stored`);
    await fonts.updateOne({ tenantId, sha256, scope: 'public' }, { $setOnInsert: { size: draft.size, bytes: draft.bytes } }, { upsert: true });
  }

  async get(tenantId: string, sha256: string) {
    assertValidSystemId(tenantId);
    const doc = await (await this.#c()).fonts.findOne({ tenantId, sha256: checkedSha(sha256), scope: 'public' });
    return doc ? bytesOf(doc.bytes) : undefined;
  }

  async retain(tenantId: string, keep: ReadonlySet<string>): Promise<void> {
    assertValidSystemId(tenantId);
    await (await this.#c()).fonts.deleteMany({ tenantId, sha256: { $nin: [...keep] } });
  }
}
