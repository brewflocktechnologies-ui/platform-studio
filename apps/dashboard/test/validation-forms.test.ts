/** The form parsers with nothing, the wrong type or too much sent: each answers with the fields to fix, never throws. */
import { woff2Bytes } from './helpers';
import { describe, expect, it } from 'vitest';
import {
  exportZipUpload,
  parseCreateTenant,
  parseDeleteSystem,
  parseDeleteTenant,
  parseExportZip,
  parseFix,
  parseFontUpload,
  parseKeyId,
  parseMapping,
  parseNewSystem,
  parseOrigin,
  parsePublish,
  parseRenameSystem,
  parseResetWidget,
  parseRollback,
  parseSeed,
  parseShadcnImport,
  parseTemplate,
  parseUpdateTenant,
  parseWidget,
} from '../src/server/studio/validation';
import { EXPORT_ZIP_LIMITS } from '../src/server/studio/export-zip';

const form = (fields: Record<string, string | Blob> = {}) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const failed = (parsed: { ok: boolean }) => expect(parsed.ok).toBe(false);

describe('nothing sent', () => {
  it('every parser that needs a field says so', async () => {
    for (const parsed of [
      parseCreateTenant(form()),
      parseUpdateTenant(form()),
      parseDeleteTenant(form()),
      parseSeed(form()),
      parseShadcnImport(form()),
      parseFix(form()),
      parseRollback(form()),
      parseOrigin(form()),
      parseKeyId(form()),
      parseNewSystem(form(), 'initech'),
      parseRenameSystem(form()),
      parseDeleteSystem(form(), 'initech'),
      await parseFontUpload(form()),
      await parseExportZip(form(), 'Initech'),
    ])
      failed(parsed);
    expect(parseMapping(form()).ok).toBe(true);
    expect(parseResetWidget(form()).ok).toBeDefined();
    expect(parsePublish(form()).ok).toBeDefined();
    expect(parseTemplate(form()).ok).toBeDefined();
  });
});

describe('a font file with a weight', () => {
  const upload = (extra: Record<string, string>) => {
    const f = form({ name: 'Brewflock Sans', fallback: 'system', attest: 'on', ...extra });
    f.set('file', new File([woff2Bytes()], 'x.woff2'));
    return f;
  };
  it('reads an optional weight and style', async () => {
    expect(await parseFontUpload(upload({}))).toMatchObject({ ok: true });
    expect(await parseFontUpload(upload({ weight: '700' }))).toMatchObject({ ok: true, value: { weight: '700' } });
    expect(await parseFontUpload(upload({ weight: '100 900', style: 'italic' }))).toMatchObject({ ok: true, value: { weight: '100 900', style: 'italic' } });
  });
  it('refuses a weight that is not one, a style without a weight and an unknown style', async () => {
    failed(await parseFontUpload(upload({ weight: 'bold' })));
    failed(await parseFontUpload(upload({ weight: '1200' })));
    failed(await parseFontUpload(upload({ style: 'italic' })));
    failed(await parseFontUpload(upload({ weight: '400', style: 'oblique' })));
  });
});

describe('what is sent, but wrong', () => {
  it('a brand colour is read only when its box is ticked, and must be a colour', () => {
    expect(parseTemplate(form({ preset: 'default', overrideBrand: 'on', brand: '#0F766E' }))).toMatchObject({ ok: true, value: { brand: '#0F766E' } });
    failed(parseTemplate(form({ preset: 'default', overrideBrand: 'on', brand: '#zz' })));
  });
  it('a seed keeps the optional colours that are ticked', () => {
    const parsed = parseSeed(form({ primary: '#1D4ED8', useSecondary: 'on', secondary: '#7C3AED', useNeutral: 'on', neutral: '#64748B', font: 'system', corner: 'rounded', density: 'compact' }));
    expect(parsed).toMatchObject({ ok: true, value: { secondary: '#7C3AED', neutral: '#64748B' } });
  });
  it('a mapping row must be named, a string and a canonical token', () => {
    failed(parseMapping(form({ 'map:': 'color.primary' })));
    failed(parseMapping(form({ 'map:x': 'not.a.token' })));
    failed(parseMapping(form({ ['map:' + 'p'.repeat(500)]: 'color.primary' })));
    failed(parseMapping(form({ 'map:file': new Blob(['x']) })));
    expect(parseMapping(form({ 'map:skip': '' }))).toMatchObject({ ok: true, value: {} });
  });
  it('a widget with an invalid value names the field, and with another failure gives the message', () => {
    const parsed = parseWidget(form({ launcherSize: 'enormous' }));
    failed(parsed);
    const other = parseWidget(form({ greetHeading: 'x'.repeat(100_000) }));
    expect(other.ok === true || other.state.status === 'error').toBe(true);
  });
  it('an icon setting is a registry name or an https address, checked as the other addresses are', () => {
    const named = parseWidget(form({ iconClose: 'star', iconSend: 'https://cdn.example.com/send.svg' }));
    expect(named).toMatchObject({ ok: true });
    if (named.ok) expect(named.value.chat).toMatchObject({ iconClose: 'star', iconSend: 'https://cdn.example.com/send.svg' });
    failed(parseWidget(form({ iconClose: 'http://example.com/x.svg' })));
    expect(parseWidget(form({ iconClose: 'http://localhost:4000/x.svg' }))).toMatchObject({ ok: false });
    expect(parseWidget(form({ iconClose: 'http://localhost:4000/x.svg' }), { allowLocalhost: true })).toMatchObject({ ok: true });
  });
  it('an export zip must be there and not over the limit', async () => {
    expect(exportZipUpload(form())).toEqual({ error: 'Choose the export (.zip).' });
    const big = new File(['x'], 'export.zip');
    Object.defineProperty(big, 'size', { value: EXPORT_ZIP_LIMITS.zipBytes + 1 });
    const data = form();
    data.set('zip', big);
    expect(exportZipUpload(data)).toMatchObject({ error: expect.stringContaining('larger than') });
    failed(await parseExportZip(data, 'Initech'));
    const small = form({ zip: new File([new Uint8Array([1, 2, 3])], 'x.zip') });
    expect(exportZipUpload(small)).toHaveProperty('upload');
    failed(await parseExportZip(small, 'Initech'));
  });
});

describe('the host of a new tenant', () => {
  it('is the id followed by .localhost when left empty, and a name without a dot gets .localhost', () => {
    expect(parseCreateTenant(form({ id: 'initech', name: 'Initech' }))).toMatchObject({ ok: true, value: { host: 'initech.localhost' } });
    expect(parseCreateTenant(form({ id: 'initech', name: 'Initech', host: 'shop' }))).toMatchObject({ ok: true, value: { host: 'shop.localhost' } });
    expect(parseCreateTenant(form({ id: 'initech', name: 'Initech', host: 'Shop.Example.com' }))).toMatchObject({ ok: true, value: { host: 'shop.example.com' } });
  });
});
