import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { designSystemFontProblem } from '@brewflocktechnologies-ui/design-tokens';
import { sanitizeValue } from '@brewflocktechnologies-ui/design-tokens/compile';
import {
  draftFontFaceCss,
  FONT_QUOTA,
  FontQuotaError,
  fontFamilyName,
  fontFamilyValue,
  FsFontStore,
  fontFaces,
  fontWeightProblem,
  manifestFont,
  manifestFonts,
  MAX_FONT_BYTES,
  woff2Problem,
} from '../src/server/studio/fonts';
import type { FontRef } from '../src/server/studio/repository';
import { woff2Bytes } from './helpers';

const font: FontRef = { name: 'Brand Sans', sha256: 'a'.repeat(64), fallback: 'system', attestedAt: '2026-11-20T10:00:00.000Z' };

describe('WOFF2 validation (by content)', () => {
  it('accepts a well-formed header', () => {
    expect(woff2Problem(woff2Bytes())).toBeUndefined();
  });

  it('rejects bad magic bytes (a TTF, WOFF 1 or anything renamed to .woff2)', () => {
    const woff1 = woff2Bytes();
    woff1.set([0x77, 0x4f, 0x46, 0x46]);
    expect(woff2Problem(woff1)).toMatch(/not a WOFF2 font/);
    const ttf = woff2Bytes();
    ttf.set([0x00, 0x01, 0x00, 0x00]);
    expect(woff2Problem(ttf)).toMatch(/not a WOFF2 font/);
    expect(woff2Problem(new TextEncoder().encode('<svg onload=alert(1)>'.padEnd(64)))).toMatch(/not a WOFF2 font/);
  });

  it('rejects files over 2 MB, empty files and truncated or inconsistent headers', () => {
    expect(woff2Problem(woff2Bytes(MAX_FONT_BYTES + 4))).toMatch(/larger than 2 MB/);
    expect(woff2Problem(new Uint8Array())).toMatch(/empty/);
    expect(woff2Problem(woff2Bytes(64).slice(0, 32))).toMatch(/not a WOFF2 font/);
    const lying = woff2Bytes(64);
    new DataView(lying.buffer).setUint32(8, 4096);
    expect(woff2Problem(lying)).toMatch(/does not match the file length/);
    for (const [offset, value, size] of [
      [4, 0x12345678, 4], // unknown flavor
      [12, 0, 2], // no tables
      [14, 1, 2], // reserved must be 0
      [20, 0, 4], // no compressed data
      [20, 4096, 4], // compressed data larger than the file
    ] as const) {
      const bad = woff2Bytes(64);
      const view = new DataView(bad.buffer);
      if (size === 4) view.setUint32(offset, value);
      else view.setUint16(offset, value);
      expect(woff2Problem(bad), `offset ${offset}`).toMatch(/header is invalid/);
    }
  });
});

describe('font families', () => {
  it('namespaces the family per tenant', () => {
    expect(fontFamilyName('initech', 'Brand Sans')).toBe('ds-initech-brand-sans');
    expect(() => fontFamilyName('initech', 'x"; } body { color: red')).toThrow(/Invalid font name/);
    expect(() => fontFamilyName('../x', 'Brand')).toThrow(/Invalid design-system id/);
  });

  it('font.family.base passes the compiler sanitizer: the namespaced family, then the fallback stack', () => {
    const value = fontFamilyValue('initech', font);
    expect(value.startsWith('"ds-initech-brand-sans", system-ui')).toBe(true);
    expect(sanitizeValue('fontFamily', value)).toMatchObject({ ok: true });
  });

  it('the manifest entry is a valid public font of the tenant system', () => {
    const entry = manifestFont('initech', font);
    expect(entry).toEqual({ family: 'ds-initech-brand-sans', src: `/fonts/initech/${'a'.repeat(64)}.woff2`, display: 'swap' });
    expect(designSystemFontProblem('initech', entry)).toBeUndefined();
  });

  it('the draft preview loads the font through the Studio-only route', () => {
    expect(draftFontFaceCss('initech', font)).toBe(
      `@font-face{font-family:"ds-initech-brand-sans";src:url("/tenant-ds/fonts/${'a'.repeat(64)}.woff2") format("woff2");font-display:swap}`,
    );
    expect(() => draftFontFaceCss('initech', { ...font, sha256: '../../etc/passwd' })).toThrow(/Invalid font hash/);
  });

  describe('several files, one family', () => {
    const family: FontRef = {
      ...font,
      faces: [
        { sha256: 'a'.repeat(64), weight: '400' },
        { sha256: 'b'.repeat(64), weight: '700' },
        { sha256: 'c'.repeat(64), weight: '400', style: 'italic' },
      ],
    };

    it('a record written before has the one file in sha256', () => {
      expect(fontFaces(font)).toEqual([{ sha256: font.sha256 }]);
      expect(manifestFonts('initech', font)).toEqual([manifestFont('initech', font)]);
    });

    it('the manifest lists one valid entry per file, with its weight and style', () => {
      const entries = manifestFonts('initech', family);
      expect(entries.map((e) => [e.weight, e.style])).toEqual([['400', undefined], ['700', undefined], ['400', 'italic']]);
      expect(new Set(entries.map((e) => e.family))).toEqual(new Set(['ds-initech-brand-sans']));
      for (const entry of entries) expect(designSystemFontProblem('initech', entry)).toBeUndefined();
    });

    it('the draft preview has one rule per file with its descriptors', () => {
      const css = draftFontFaceCss('initech', family);
      expect(css.match(/@font-face/g)).toHaveLength(3);
      expect(css).toContain(`${'b'.repeat(64)}.woff2") format("woff2");font-weight:700;font-display:swap}`);
      expect(css).toContain('font-weight:400;font-style:italic;font-display:swap}');
    });

    it('checks the weight like the manifest does', () => {
      for (const ok of ['400', '1', '1000', '100 900']) expect(fontWeightProblem(ok)).toBeUndefined();
      for (const bad of ['0', '1001', 'bold', '900 100', '100  900', '400;}']) expect(fontWeightProblem(bad)).toMatch(/weight/);
    });
  });
});

describe('FsFontStore', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-fonts-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const store = new FsFontStore(dir);

  it('uploads are private until published; content-addressed and idempotent', async () => {
    const sha = await store.putDraft('initech', woff2Bytes());
    expect(sha).toMatch(/^[0-9a-f]{64}$/);
    expect(await store.putDraft('initech', woff2Bytes())).toBe(sha);
    expect(await store.get('initech', sha)).toBeUndefined();
    expect(await store.getDraft('initech', sha)).toEqual(Buffer.from(woff2Bytes()));
    expect(existsSync(join(dir, 'initech'))).toBe(false);

    await store.publish('initech', sha);
    await store.publish('initech', sha);
    expect(readdirSync(join(dir, 'initech'))).toEqual([`${sha}.woff2`]);
    expect(await store.get('initech', sha)).toEqual(Buffer.from(woff2Bytes()));
    await expect(store.publish('initech', 'b'.repeat(64))).rejects.toThrow(/not stored/);
  });

  it('enforces the per-tenant quota (files and bytes, draft and public counted once)', async () => {
    const own = new FsFontStore(mkdtempSync(join(tmpdir(), 'ds-fonts-quota-')));
    for (let i = 0; i < FONT_QUOTA.files; i++) await own.putDraft('quota', woff2Bytes(64, i));
    await expect(own.putDraft('quota', woff2Bytes(64, 99))).rejects.toBeInstanceOf(FontQuotaError);
    // Re-uploading a stored file is not new usage.
    await expect(own.putDraft('quota', woff2Bytes(64, 3))).resolves.toMatch(/^[0-9a-f]{64}$/);
    const big = new FsFontStore(mkdtempSync(join(tmpdir(), 'ds-fonts-bytes-')));
    for (let i = 0; i < 5; i++) await big.putDraft('big', woff2Bytes(MAX_FONT_BYTES, i));
    await expect(big.putDraft('big', woff2Bytes(1024, 9))).rejects.toBeInstanceOf(FontQuotaError);
  });

  it('retain deletes every unreferenced draft and public file of the tenant only', async () => {
    const keep = await store.putDraft('gc', woff2Bytes(64, 1));
    const drop = await store.putDraft('gc', woff2Bytes(64, 2));
    await store.publish('gc', keep);
    await store.publish('gc', drop);
    const other = await store.putDraft('initech', woff2Bytes(64, 2));
    await store.retain('gc', new Set([keep]));
    expect(await store.get('gc', keep)).toBeDefined();
    expect(await store.get('gc', drop)).toBeUndefined();
    expect(await store.getDraft('gc', drop)).toBeUndefined();
    expect(await store.getDraft('initech', other)).toBeDefined();
  });

  it('never writes an invalid file and never builds a path from bad ids or hashes', async () => {
    await expect(store.putDraft('initech', new Uint8Array(64))).rejects.toThrow(/not a WOFF2 font/);
    await expect(store.putDraft('../escape', woff2Bytes())).rejects.toThrow(/Invalid design-system id/);
    await expect(store.get('initech', '../../secret')).rejects.toThrow(/Invalid font hash/);
    await expect(store.get('_drafts', 'a'.repeat(64))).rejects.toThrow(/Invalid design-system id/);
  });
});
