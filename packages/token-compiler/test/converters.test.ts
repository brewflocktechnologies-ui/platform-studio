/**
 * The reusable converter layer (src/converters): the rules engine, the archive reader's limits, the registry and the
 * checks that every rule row names a real canonical token. The byte-for-byte reproduction of the committed Google and
 * Microsoft inputs is covered where those inputs are (apps/dashboard/test/*-onboarding.test.ts).
 */
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { canonicalTokenNames } from '@ds/tokens';
import { archiveLimits, converterById, converters, detectConverter, exportReader, listSchemes, readZip } from '../src/converters/index.ts';
import { hueDistance, hueSaturation } from '../src/converters/colour.ts';
import { gateAdjust, pickByContrast, runRules } from '../src/converters/rules.ts';
import { defaultPair, m3Rows, modeOfSurface, pairAdvice, pairWarnings } from '../src/converters/rulesets/m3.ts';
import { fluent2Rows } from '../src/converters/rulesets/fluent2.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const google = join(root, 'docs', 'onboarding', 'google', 'fixture');
const microsoft = join(root, 'docs', 'onboarding', 'microsoft', 'fixture');

/** A zip of `{ name: text }` entries, deflated, with optional header tampering for the hostile cases. */
function zipOf(files: Record<string, string>, options: { flags?: number; count?: number; size?: number } = {}): Buffer {
  const parts: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const body = deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(options.flags ?? 0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(options.size ?? data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    const file = Buffer.concat([local, nameBuf, body]);
    parts.push(file);
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += file.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(options.count ?? centrals.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

describe('rule rows', () => {
  const known = new Set<string>(canonicalTokenNames);
  for (const [id, rows] of [['m3', m3Rows], ['fluent2', fluent2Rows]] as const) {
    it(`${id}: every row names a real canonical token, once, with a known type`, () => {
      const names = rows.map((r) => r.name);
      expect(new Set(names).size).toBe(names.length);
      for (const row of rows) {
        expect(known.has(row.name), `${row.name} is canonical`).toBe(true);
        expect(['color', 'dimension', 'fontFamily', 'fontWeight', 'shadow']).toContain(row.type);
      }
    });
  }
});

describe('the rules engine', () => {
  it('runs rows in order, writes provenance into $description and lets a later rule read an earlier value', () => {
    const rows = [
      { name: 'color.a', type: 'color', rule: () => ({ value: '#111111', kind: 'zip' as const, source: 'one' }) },
      { name: 'color.b', type: 'color', rule: (ctx: { emitted: Map<string, unknown> }) => ({ value: ctx.emitted.get('color.a'), kind: 'inferred' as const, source: 'copy of a' }) },
    ];
    const { doc, rows: out } = runRules(rows as any, { mode: 'light', emitted: new Map() }, 'header');
    expect(doc).toEqual({
      $description: 'header',
      color: { a: { $type: 'color', $value: '#111111', $description: 'zip: one' }, b: { $type: 'color', $value: '#111111', $description: 'inferred: copy of a' } },
    });
    expect(out.map((r) => [r.name, r.kind, r.description])).toEqual([['color.a', 'zip', 'zip: one'], ['color.b', 'inferred', 'inferred: copy of a']]);
  });

  it('picks the first candidate that passes every surface, or none', () => {
    const candidates = [{ value: '#CCCCCC' }, { value: '#555555' }];
    expect(pickByContrast({ candidates, on: ['#FFFFFF'], min: 4.5 })).toMatchObject({ index: 1, chosen: { value: '#555555' } });
    expect(pickByContrast({ candidates: [{ value: '#EEEEEE' }], on: ['#FFFFFF'], min: 4.5 })).toBeUndefined();
  });

  it('adjusts a gate only while it is needed, and both facts are checked', () => {
    expect(gateAdjust({ first: '#CCCCCC', use: '#222222', on: '#FFFFFF', min: 4.5, names: { first: 'a', use: 'b' } }).before).toBeLessThan(4.5);
    expect(() => gateAdjust({ first: '#111111', use: '#222222', on: '#FFFFFF', min: 4.5, names: { first: 'a', use: 'b' } })).toThrow(/a \(#111111\) now passes 4\.5:1/);
    expect(() => gateAdjust({ first: '#CCCCCC', use: '#DDDDDD', on: '#FFFFFF', min: 4.5, names: { first: 'a', use: 'b' } })).toThrow(/b \(#DDDDDD\) does not reach 4\.5:1/);
  });
});

describe('the archive reader treats a zip as untrusted', () => {
  it('reads entries and lists them', () => {
    const read = readZip(zipOf({ 'a/m3.json': '{"x":1}', 'b.json': '{}' }));
    expect(read('a/m3.json')).toBe('{"x":1}');
    expect(read.names()).toEqual(['a/m3.json', 'b.json']);
    expect(() => read('missing.json')).toThrow(/not in the zip/);
  });

  it('refuses an archive over the size limit, one with too many entries, an encrypted entry and zip64', () => {
    const zip = zipOf({ 'a.json': '{}' });
    expect(() => readZip(zip, { ...archiveLimits, zipBytes: 10 })).toThrow(/larger than 10 bytes/);
    expect(() => readZip(zip, { ...archiveLimits, entries: 0 })).toThrow(/more than 0 entries/);
    expect(() => readZip(zipOf({ 'a.json': '{}' }, { flags: 1 }))).toThrow(/encrypted/);
    expect(() => readZip(zipOf({ 'a.json': '{}' }, { count: 0xffff }))).toThrow(/zip64/);
  });

  it('refuses an entry that declares, or really inflates to, more than the per-entry limit (a zip bomb)', () => {
    const big = 'x'.repeat(200_000);
    const limits = { ...archiveLimits, entryBytes: 1_000 };
    expect(() => readZip(zipOf({ 'big.json': big }), limits)('big.json')).toThrow(/larger than 1000 bytes/);
    // The declared size lies (small), the real data is large: the inflate itself is capped.
    expect(() => readZip(zipOf({ 'big.json': big }, { size: 10 }), limits)('big.json')).toThrow(/larger than 1000 bytes once unpacked/);
  });

  it('rejects something that is not a zip, and a corrupt central directory', () => {
    expect(() => readZip(Buffer.from('not a zip'))).toThrow(/not a zip/);
    const zip = zipOf({ 'a.json': '{}' });
    zip.writeUInt32LE(0, zip.length - 22 + 16); // central directory offset points at the start of a local header
    expect(() => readZip(zip)).toThrow(/corrupt zip central directory/);
  });

  it('reads parsed JSON through exportReader from bytes, and lists a folder export', () => {
    const read = exportReader({ bytes: zipOf({ 'a.json': '{"k":2}' }) });
    expect(read('a.json')).toEqual({ k: 2 });
    expect(exportReader({ from: google }).names!()).toContain('shared/shape.json');
  });
});

describe('the registry', () => {
  it('detects each vendor from the files of its export, and refuses an unknown layout', () => {
    expect(detectConverter(exportReader({ from: google }))?.id).toBe('m3');
    expect(detectConverter(exportReader({ from: microsoft }))?.id).toBe('fluent2');
    expect(detectConverter(exportReader({ bytes: zipOf({ 'x.json': '{}' }) }))).toBeUndefined();
    expect(converters.map((c) => c.id)).toEqual(['m3', 'fluent2']);
    expect(converterById('m3')!.label).toMatch(/Material/);
  });

  it('lists the scheme folders of a Material export with their anchor colours', () => {
    const schemes = listSchemes(exportReader({ from: google }));
    expect(schemes.map((s) => s.folder)).toEqual(['dark', 'dark-high-contrast', 'light', 'light-high-contrast']);
    expect(schemes.find((s) => s.folder === 'light')).toMatchObject({ primary: '#6750A4', onPrimary: '#FFFFFF' });
  });
});

describe('a light and dark scheme that are not one theme', () => {
  it('stays quiet for a pair of the same hue, and warns when the hues are far apart', () => {
    const read = exportReader({ from: google });
    expect(pairWarnings(read, 'light', 'dark')).toEqual([]);
    const redDark = Object.assign((name: string) => {
      const doc = structuredClone(read(name));
      if (name === 'dark/m3.json') doc.Schemes.Primary.$value.components = [0.92, 0, 0.1];
      return doc;
    }, { names: read.names });
    const [warning] = pairWarnings(redDark, 'light', 'dark');
    expect(warning).toMatch(/scheme "light" has primary #6750A4 and scheme "dark" has primary #EB001A: their hues differ by \d+°/);
  });

  /** A reader of a made-up Material export: each scheme is `[primary, surface]`. */
  const exportOfSchemes = (schemes: Record<string, [string, string]>) => {
    const colour = (hex: string) => ({ $value: { colorSpace: 'srgb', components: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), alpha: 1 } });
    const docs = Object.fromEntries(Object.entries(schemes).map(([folder, [primary, surface]]) => [`${folder}/m3.json`, { Schemes: { Primary: colour(primary), 'On-Primary': colour('#FFFFFF'), Surface: colour(surface) } }]));
    return Object.assign((name: string) => docs[name], { names: () => Object.keys(docs) });
  };

  it('recommends the dark schemes of the same export closest in hue to the light primary, nearest first, and re-exporting', () => {
    const read = exportOfSchemes({
      light: ['#EB001B', '#FFFBFF'],
      dark: ['#D0BCFF', '#141218'], // the stock purple the export came with
      'red-dt': ['#FFA79B', '#1A1110'],
      'rose-dt': ['#FFB2BD', '#191112'],
      'teal-dt': ['#82D5C7', '#0E1513'], // far away in hue
      'red-lt': ['#914B43', '#FFF8F7'], // a light scheme is never offered as a dark one
    });
    const advice = pairAdvice(read, 'light', 'dark');
    expect(advice.suggestions.map((s) => s.folder)).toEqual(['rose-dt', 'red-dt']);
    expect(advice.suggestions[0]).toMatchObject({ primary: '#FFB2BD' });
    expect(advice.warnings[0]).toMatch(/Dark schemes in this export closest to #EB001B: rose-dt \(#FFB2BD\), red-dt \(#FFA79B\)\./);
    expect(advice.warnings[0]).toMatch(/export again from Material Theme Builder with the same seed colour/);
  });

  it("offers the export's own plain dark schemes only when no scheme matches the hue; with a hue match they would only repeat the list", () => {
    const own = {
      light: ['#EB001B', '#FFFBFF'],
      dark: ['#D0BCFF', '#141218'], // the one chosen, so not offered
      'dark-medium-contrast': ['#D3C1FF', '#141218'],
      'dark-high-contrast': ['#FFF9FF', '#141218'],
      'teal-dt': ['#82D5C7', '#0E1513'], // a colour dark scheme (-dt) is never in the plain group
      'light-high-contrast': ['#27174E', '#FDF7FF'], // a light scheme is never a dark suggestion
    } as Record<string, [string, string]>;
    const none = pairAdvice(exportOfSchemes(own), 'light', 'dark');
    expect(none.suggestions.map((s) => [s.group, s.folder])).toEqual([['export', 'dark-high-contrast'], ['export', 'dark-medium-contrast']]);
    expect(none.warnings[0]).toMatch(/No other dark scheme in this export is close to it\. This export's own dark schemes: dark-high-contrast \(#FFF9FF\), dark-medium-contrast \(#D3C1FF\)\./);
    // With a hue match, only that match is offered.
    const matched = pairAdvice(exportOfSchemes({ ...own, 'rose-dt': ['#FFB2BD', '#191112'] }), 'light', 'dark');
    expect(matched.suggestions.map((s) => [s.group, s.folder])).toEqual([['hue', 'rose-dt']]);
    expect(matched.warnings[0]).not.toMatch(/own dark schemes/);
  });

  it('says so when no dark scheme in the export is close, and never offers the one already chosen', () => {
    const read = exportOfSchemes({ light: ['#EB001B', '#FFFBFF'], dark: ['#D0BCFF', '#141218'], 'teal-dt': ['#82D5C7', '#0E1513'] });
    const advice = pairAdvice(read, 'light', 'dark');
    expect(advice.suggestions).toEqual([]);
    expect(advice.warnings[0]).toMatch(/No other dark scheme in this export is close to it\./);
    // A near-white primary (high contrast) has no hue to compare: it is neither a mismatch nor a suggestion.
    expect(pairAdvice(exportOfSchemes({ light: ['#EB001B', '#FFFBFF'], dark: ['#FFF9FF', '#141218'] }), 'light', 'dark')).toEqual({ warnings: [], suggestions: [] });
  });

  it('classifies a scheme as light or dark by its surface colour, and picks the default pair by that, not by folder name', () => {
    expect(modeOfSurface('#FFFBFF')).toBe('light');
    expect(modeOfSurface('#141218')).toBe('dark');
    const schemes = (map: Record<string, [string, string]>) => listSchemes(exportOfSchemes(map));
    // Conventional names.
    expect(defaultPair(schemes({ light: ['#6750A4', '#FFFBFF'], dark: ['#D0BCFF', '#141218'], 'blue-dt': ['#B0C6FF', '#121318'] }))).toEqual({ light: 'light', dark: 'dark' });
    // No `light` / `dark` folders: Material Theme Builder's -lt / -dt, never an alphabetically-first scheme of the wrong mode.
    expect(defaultPair(schemes({ 'blue-dt': ['#B0C6FF', '#121318'], 'blue-lt': ['#485E92', '#FAF8FF'], 'amber-hc': ['#111111', '#FFFFFF'] }))).toEqual({ light: 'blue-lt', dark: 'blue-dt' });
    // The names lie: the scheme called light is dark.
    expect(defaultPair(schemes({ light: ['#D0BCFF', '#141218'], dark: ['#6750A4', '#FFFBFF'], 'x-lt': ['#485E92', '#FAF8FF'] }))).toEqual({ light: 'x-lt', dark: 'light' });
    // A choice that exists wins, even of the other mode; a choice that does not exist is ignored; a mode with no scheme gets none.
    expect(defaultPair(schemes({ light: ['#6750A4', '#FFFBFF'], dark: ['#D0BCFF', '#141218'] }), { light: 'dark', dark: 'nope' })).toEqual({ light: 'dark', dark: 'dark' });
    expect(defaultPair(schemes({ a: ['#6750A4', '#FFFBFF'] }))).toEqual({ light: 'a', dark: undefined });
  });

  it('flags a scheme chosen as light that is dark, or chosen as dark that is light, whatever its folder is called', () => {
    const read = exportOfSchemes({ light: ['#6750A4', '#FFFBFF'], dark: ['#D0BCFF', '#141218'], 'x-dt': ['#CFBCFB', '#151218'] });
    expect(pairAdvice(read, 'light', 'dark')).toEqual({ warnings: [], suggestions: [] });
    expect(pairAdvice(read, 'dark', 'dark').warnings[0]).toBe('scheme "dark" is chosen as the light scheme but its surface #141218 is dark.');
    const wrongDark = pairAdvice(read, 'light', 'light');
    expect(wrongDark.warnings[0]).toBe('scheme "light" is chosen as the dark scheme but its surface #FFFBFF is light.');
    expect(wrongDark.warnings[1]).toMatch(/^Dark schemes in this export closest to #6750A4: /);
    // Both are dark schemes in the light primary's hue; the closer one comes first.
    expect(wrongDark.suggestions.map((s) => s.folder).sort()).toEqual(['dark', 'x-dt']);
    expect(wrongDark.suggestions[0]!.distance).toBeLessThanOrEqual(wrongDark.suggestions[1]!.distance);
  });

  it('measures hue around the colour wheel', () => {
    expect(hueDistance(350, 10)).toBe(20);
    expect(hueSaturation('#FF0000').hue).toBe(0);
    expect(hueSaturation('#808080').saturation).toBe(0);
  });
});

describe('plain Node', () => {
  it('runs the CLI without a bundler: detects the vendor, reproduces the committed files and exits 0', () => {
    const run = (...args: string[]) => execFileSync(process.execPath, [join(root, 'scripts', 'onboard', 'convert.mjs'), ...args], { cwd: root, encoding: 'utf8' });
    expect(run('--from', google, '--label', 'Google', '--out', join(root, 'docs', 'onboarding', 'google', 'inputs'), '--mapping', join(root, 'docs', 'onboarding', 'google', 'mapping.md'), '--check')).toContain('up to date: 3 files');
    expect(run('--from', microsoft, '--out', join(root, 'docs', 'onboarding', 'microsoft', 'inputs'), '--mapping', join(root, 'docs', 'onboarding', 'microsoft', 'mapping.md'), '--check')).toContain('up to date: 3 files');
  });
});
