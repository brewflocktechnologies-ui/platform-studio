/**
 * Tenant web fonts (proposal 001 §3.4): `.woff2` only, at most 2 MB, uploaded with
 * a licence attestation and stored content-addressed. A font uploaded to a draft
 * is private (the Studio preview loads it through a Studio-only route); publishing
 * a version that uses it makes it public, served immutable from `/fonts/<tenant>/`.
 * Families are namespaced `ds-<tenant>-<name>`, so they never collide with a host
 * page's `@font-face`. The manifest of each version lists its fonts (`fonts`).
 *
 * Residual risk: files are validated by their WOFF2 header only. There is no
 * maintained OTS (OpenType Sanitizer) binding for Node that builds on Windows, so
 * table contents are not sanitised server-side; browsers run OTS on every web font
 * they load, which is the backstop. Add server-side sanitising with the storage vendor.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertValidSystemId, type DesignSystemFont } from '@brewflocktechnologies-ui/design-tokens';
import { fontStacks } from '../../studio/options';
import type { FontFaceRef, FontRef } from './repository';

export const MAX_FONT_BYTES = 2 * 1024 * 1024;
/** Per tenant, across draft and published fonts. */
export const FONT_QUOTA = { files: 10, bytes: 10 * 1024 * 1024 } as const;
/** WOFF2 header (48 bytes): signature `wOF2`, flavor, total length, numTables, reserved (0), … */
const WOFF2_SIGNATURE = [0x77, 0x4f, 0x46, 0x32];
const WOFF2_HEADER_BYTES = 48;
/** sfnt flavors a WOFF2 may wrap: TrueType (0x00010000 or `true`) and CFF (`OTTO`). */
const WOFF2_FLAVORS = new Set([0x00010000, 0x74727565, 0x4f54544f]);
/** A display name: letters, digits, spaces and dashes, starting with a letter. */
/** `font-weight` of a face: 1–1000, or a variable range such as `100 900` (the manifest's own rule). */
export function fontWeightProblem(weight: string): string | undefined {
  const m = /^(\d{1,4})(?: (\d{1,4}))?$/.exec(weight);
  const [lo, hi] = [Number(m?.[1]), Number(m?.[2] ?? m?.[1])];
  return m && lo >= 1 && hi <= 1000 && lo <= hi ? undefined : 'Use a weight from 1 to 1000, or a range such as "100 900".';
}

/** The files of a family: its `faces`, or the single file of a record written before families had several. */
export function fontFaces(font: FontRef): FontFaceRef[] {
  return font.faces?.length ? font.faces : [{ sha256: font.sha256 }];
}

/** Two faces are the same slot when weight and style agree (an absent weight is 400, an absent style is normal). */
export const sameFace = (a: FontFaceRef, b: FontFaceRef) => (a.weight ?? '400') === (b.weight ?? '400') && (a.style ?? 'normal') === (b.style ?? 'normal');

export const FONT_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9 -]{0,39}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

/** Why `bytes` is not an acceptable font file, or undefined. Checks the content, never the file name or MIME type. */
export function woff2Problem(bytes: Uint8Array): string | undefined {
  if (bytes.byteLength === 0) return 'The file is empty.';
  if (bytes.byteLength > MAX_FONT_BYTES) return `The file is larger than ${MAX_FONT_BYTES / 1024 / 1024} MB.`;
  if (bytes.byteLength < WOFF2_HEADER_BYTES || WOFF2_SIGNATURE.some((b, i) => bytes[i] !== b)) {
    return 'The file is not a WOFF2 font (it must start with the wOF2 signature).';
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(8) !== bytes.byteLength) return 'The WOFF2 header does not match the file length (truncated or corrupt).';
  const flavor = header.getUint32(4);
  const numTables = header.getUint16(12);
  const reserved = header.getUint16(14);
  const compressed = header.getUint32(20);
  if (!WOFF2_FLAVORS.has(flavor) || numTables === 0 || reserved !== 0 || compressed === 0 || compressed > bytes.byteLength) {
    return 'The WOFF2 header is invalid (flavor, table count or compressed size).';
  }
  return undefined;
}

/** `ds-acme-brand-sans`: the tenant-namespaced CSS family of an uploaded font. */
export function fontFamilyName(tenantId: string, fontName: string): string {
  assertValidSystemId(tenantId);
  if (!FONT_NAME_PATTERN.test(fontName)) throw new Error(`Invalid font name "${fontName}"`);
  return `ds-${tenantId}-${fontName.trim().toLowerCase().replace(/[\s-]+/g, '-')}`;
}

/** The `font.family.base` value: the namespaced family, then its fallback stack. */
export function fontFamilyValue(tenantId: string, font: FontRef): string {
  return `"${fontFamilyName(tenantId, font.name)}", ${fontStacks[font.fallback].stack}`;
}

const checkedSha = (sha256: string) => {
  if (!SHA256_PATTERN.test(sha256)) throw new Error('Invalid font hash');
  return sha256;
};

const manifestFace = (tenantId: string, name: string, face: FontFaceRef): DesignSystemFont => ({
  family: fontFamilyName(tenantId, name),
  src: `/fonts/${tenantId}/${checkedSha(face.sha256)}.woff2`,
  ...(face.weight ? { weight: face.weight } : {}),
  ...(face.style ? { style: face.style } : {}),
  display: 'swap',
});

/** The manifest entry for a tenant font's first file (public URL, relative to the CDN root). */
export function manifestFont(tenantId: string, font: FontRef): DesignSystemFont {
  return manifestFace(tenantId, font.name, fontFaces(font)[0]!);
}

/** The manifest entries of a tenant font family, one per file. */
export function manifestFonts(tenantId: string, font: FontRef): DesignSystemFont[] {
  return fontFaces(font).map((face) => manifestFace(tenantId, font.name, face));
}

/** `@font-face` rules for a draft's font in the Studio preview (one per file), loaded through the Studio-only route. */
export function draftFontFaceCss(systemId: string, font: FontRef, otherTenant?: string): string {
  // A variant system's draft font is looked up by its system id (validated by the route); the default system's is the host tenant's.
  const params = new URLSearchParams();
  if (otherTenant) params.set('tenant', otherTenant);
  if (systemId.includes('--')) params.set('system', systemId);
  const query = params.size ? `?${params}` : '';
  return fontFaces(font)
    .map(
      (face) =>
        `@font-face{font-family:"${fontFamilyName(systemId, font.name)}";src:url("/tenant-ds/fonts/${checkedSha(face.sha256)}.woff2${query}") format("woff2");` +
        `${face.weight ? `font-weight:${face.weight};` : ''}${face.style ? `font-style:${face.style};` : ''}font-display:swap}`,
    )
    .join('');
}

export class FontQuotaError extends Error {
  constructor() {
    super(`A tenant can keep at most ${FONT_QUOTA.files} fonts and ${FONT_QUOTA.bytes / 1024 / 1024} MB of font files.`);
    this.name = 'FontQuotaError';
  }
}

/** Content-addressed font files, private (draft) or public (published). Vendor deferred, like the design-system store. */
export interface FontStore {
  /** Stores a validated WOFF2 file privately; returns its SHA-256 (hex). Idempotent. Throws `FontQuotaError`. */
  putDraft(tenantId: string, bytes: Uint8Array): Promise<string>;
  /** A private or public file (the Studio preview). */
  getDraft(tenantId: string, sha256: string): Promise<Uint8Array | undefined>;
  /** Makes a stored file public (on publish). Idempotent. */
  publish(tenantId: string, sha256: string): Promise<void>;
  /** A public file (`/fonts/<tenant>/<sha256>.woff2`). */
  get(tenantId: string, sha256: string): Promise<Uint8Array | undefined>;
  /** Deletes every private and public file of the tenant except `keep`. */
  retain(tenantId: string, keep: ReadonlySet<string>): Promise<void>;
}

const readOptional = (file: string) =>
  readFile(file).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return undefined;
    throw err;
  });

async function writeAtomically(file: string, bytes: Uint8Array) {
  const tmp = `${file}.tmp-${randomUUID()}`;
  try {
    await writeFile(tmp, bytes);
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

/**
 * `<root>/<tenant>/<sha256>.woff2` public, `<root>/_drafts/<tenant>/<sha256>.woff2` private
 * (the root is `fonts/` under the store root; `_drafts` can never be a tenant id).
 */
export class FsFontStore implements FontStore {
  constructor(private readonly root: string) {}

  #dir(tenantId: string, scope: 'draft' | 'public') {
    assertValidSystemId(tenantId);
    return scope === 'public' ? join(this.root, tenantId) : join(this.root, '_drafts', tenantId);
  }

  #file(tenantId: string, sha256: string, scope: 'draft' | 'public') {
    return join(this.#dir(tenantId, scope), `${checkedSha(sha256)}.woff2`);
  }

  /** sha256 → size of every stored file of the tenant (draft and public counted once). */
  async #usage(tenantId: string): Promise<Map<string, number>> {
    const usage = new Map<string, number>();
    for (const scope of ['draft', 'public'] as const) {
      const dir = this.#dir(tenantId, scope);
      for (const name of await readdir(dir).catch(() => [] as string[])) {
        const sha = /^([0-9a-f]{64})\.woff2$/.exec(name)?.[1];
        if (sha) usage.set(sha, (await stat(join(dir, name))).size);
      }
    }
    return usage;
  }

  async putDraft(tenantId: string, bytes: Uint8Array): Promise<string> {
    const problem = woff2Problem(bytes);
    if (problem) throw new Error(problem);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const usage = await this.#usage(tenantId);
    if (!usage.has(sha256)) {
      const total = [...usage.values()].reduce((a, b) => a + b, 0);
      if (usage.size + 1 > FONT_QUOTA.files || total + bytes.byteLength > FONT_QUOTA.bytes) throw new FontQuotaError();
    }
    const file = this.#file(tenantId, sha256, 'draft');
    if (await stat(file).catch(() => undefined)) return sha256;
    await mkdir(this.#dir(tenantId, 'draft'), { recursive: true });
    await writeAtomically(file, bytes);
    return sha256;
  }

  async getDraft(tenantId: string, sha256: string) {
    return (await readOptional(this.#file(tenantId, sha256, 'draft'))) ?? this.get(tenantId, sha256);
  }

  async publish(tenantId: string, sha256: string): Promise<void> {
    const target = this.#file(tenantId, sha256, 'public');
    if (await stat(target).catch(() => undefined)) return;
    const bytes = await readOptional(this.#file(tenantId, sha256, 'draft'));
    if (!bytes) throw new Error(`Font ${sha256} of ${tenantId} is not stored`);
    await mkdir(this.#dir(tenantId, 'public'), { recursive: true });
    await writeAtomically(target, bytes);
  }

  async get(tenantId: string, sha256: string) {
    return readOptional(this.#file(tenantId, sha256, 'public'));
  }

  async retain(tenantId: string, keep: ReadonlySet<string>): Promise<void> {
    for (const scope of ['draft', 'public'] as const) {
      const dir = this.#dir(tenantId, scope);
      for (const name of await readdir(dir).catch(() => [] as string[])) {
        const sha = /^([0-9a-f]{64})\.woff2$/.exec(name)?.[1];
        // Only content-addressed files are ours to collect; anything else is left alone.
        if (sha && !keep.has(sha)) await rm(join(dir, name), { force: true });
      }
    }
  }
}
