/**
 * The converter command line (`runCli`, shared by scripts/onboard/{convert,m3-to-canonical,fluent2-to-canonical}.mjs),
 * called in process: argument handling, usage and exit codes, vendor detection, writing and `--check`. Output goes to
 * temp folders that are removed afterwards; the committed onboarding files are only ever read.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { runCli } from '../src/converters/cli.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const onboarding = join(root, 'docs', 'onboarding');
const google = join(onboarding, 'google', 'fixture');
const microsoft = join(onboarding, 'microsoft', 'fixture');

let tmp: string;
let log: MockInstance<typeof console.log>;
let error: MockInstance<typeof console.error>;
const logged = () => log.mock.calls.map((c) => c.join(' '));
const errors = () => error.mock.calls.map((c) => c.join(' '));

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ds-convert-cli-'));
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(tmp, { recursive: true, force: true });
});

/** A stored (deflated) zip of the files of a flat folder. */
function zipFolder(dir: string): Buffer {
  const parts: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const name of readdirSync(dir)) {
    const data = readFileSync(join(dir, name));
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
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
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
  end.writeUInt16LE(centrals.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

describe('usage and exit code 2', () => {
  it('prints the usage, with the vendor option, when the input or the output is missing', () => {
    expect(runCli([])).toBe(2);
    expect(runCli(['--from', google])).toBe(2);
    expect(runCli(['--out', tmp])).toBe(2);
    // A flag at the end with no value counts as missing.
    expect(runCli(['--from', google, '--out'])).toBe(2);
    expect(errors()).toHaveLength(4);
    for (const line of errors()) {
      expect(line).toBe('usage: convert.mjs (--zip <file> | --from <dir>) --out <dir> [--vendor m3|fluent2] [--light <scheme>] [--dark <scheme>] [--label Name] [--mapping <file>] [--check]');
    }
    expect(readdirSync(tmp)).toEqual([]);
  });

  it('leaves the vendor option out of the usage of a per-vendor script, and names that script', () => {
    expect(runCli([], 'm3', 'm3-to-canonical.mjs')).toBe(2);
    expect(errors()).toEqual(['usage: m3-to-canonical.mjs (--zip <file> | --from <dir>) --out <dir> [--light <scheme>] [--dark <scheme>] [--label Name] [--mapping <file>] [--check]']);
  });

  it('refuses a positional argument', () => {
    expect(() => runCli(['export.zip', '--out', tmp])).toThrow('unexpected argument export.zip');
  });

  it('refuses an unknown vendor, and an export whose vendor it cannot tell', () => {
    expect(runCli(['--from', google, '--out', tmp, '--vendor', 'figma'])).toBe(2);
    expect(errors()).toEqual(['unknown vendor "figma" (known: m3, fluent2)']);
    error.mockClear();

    const unknown = join(tmp, 'unknown');
    mkdirSync(unknown);
    writeFileSync(join(unknown, 'tokens.json'), '{}');
    expect(runCli(['--from', unknown, '--out', join(tmp, 'out')])).toBe(2);
    expect(errors()).toEqual(['cannot tell which vendor made this export; pass --vendor (m3, fluent2)']);
    expect(readdirSync(tmp)).toEqual(['unknown']);
  });

  it('a fixed vendor wins over --vendor', () => {
    expect(runCli(['--from', google, '--out', tmp, '--vendor', 'fluent2'], 'nope', 'x.mjs')).toBe(2);
    expect(errors()).toEqual(['unknown vendor "nope" (known: m3, fluent2)']);
  });
});

describe('writing the canonical files', () => {
  it('detects a Material export, writes both modes and the mapping, and prints the summary', () => {
    const out = join(tmp, 'inputs');
    const mapping = join(tmp, 'docs', 'mapping.md');
    expect(runCli(['--from', google, '--out', out, '--label', 'Google', '--mapping', mapping])).toBe(0);
    for (const file of ['light.tokens.json', 'dark.tokens.json']) {
      expect(readFileSync(join(out, file), 'utf8')).toBe(readFileSync(join(onboarding, 'google', 'inputs', file), 'utf8'));
    }
    expect(readFileSync(mapping, 'utf8')).toBe(readFileSync(join(onboarding, 'google', 'mapping.md'), 'utf8'));
    expect(logged()).toEqual([`wrote ${join(out, 'light.tokens.json')}`, `wrote ${join(out, 'dark.tokens.json')}`, `wrote ${mapping}`, '56 tokens authored per mode (light + dark)']);
    expect(errors()).toEqual([]);
  });

  it('names the chosen scheme folders in the summary, prints pair warnings, and an empty --vendor still detects', () => {
    expect(runCli(['--from', google, '--out', tmp, '--vendor', '', '--light', 'light', '--dark', 'light-high-contrast'])).toBe(0);
    expect(errors()).toEqual([
      'warning: scheme "light-high-contrast" is chosen as the dark scheme but its surface #FDF7FF is light.',
      'warning: Dark schemes in this export closest to #6750A4: dark (#D0BCFF).',
    ]);
    expect(logged().at(-1)).toBe('56 tokens authored per mode (light + light-high-contrast)');
    expect(readdirSync(tmp).sort()).toEqual(['dark.tokens.json', 'light.tokens.json']);
    const dark = JSON.parse(readFileSync(join(tmp, 'dark.tokens.json'), 'utf8'));
    expect(dark.$description).toMatch(/^Tenant tenant, dark mode\..*light-high-contrast\/m3\.json/);
  });

  it('reads a zip, writes the Fluent 2 mapping with the default label and summarises what needs sign-off', () => {
    const zip = join(tmp, 'fluent2.zip');
    writeFileSync(zip, zipFolder(microsoft));
    const out = join(tmp, 'out');
    const mapping = join(tmp, 'mapping.md');
    expect(runCli(['--zip', zip, '--out', out, '--mapping', mapping], 'fluent2', 'fluent2-to-canonical.mjs')).toBe(0);
    expect(readFileSync(join(out, 'dark.tokens.json'), 'utf8')).toBe(readFileSync(join(onboarding, 'microsoft', 'inputs', 'dark.tokens.json'), 'utf8'));
    expect(readFileSync(mapping, 'utf8')).toBe(readFileSync(join(onboarding, 'microsoft', 'mapping.md'), 'utf8'));
    expect(logged().at(-1)).toMatch(/^\d+ tokens authored per mode; \d+ values are not from the export \((\d+ (dark-theme|gate-adjusted|inferred)(, )?)+\)$/);
    expect(logged().at(-1)).toContain('1 gate-adjusted');
  });
});

describe('--check', () => {
  it('exits 0 when the committed files match, and writes nothing', () => {
    const args = ['--from', microsoft, '--out', join(onboarding, 'microsoft', 'inputs'), '--mapping', join(onboarding, 'microsoft', 'mapping.md'), '--check'];
    expect(runCli(args)).toBe(0);
    expect(logged()).toEqual(['up to date: 3 files']);
  });

  it('exits 1 and names every file that is missing or different', () => {
    expect(runCli(['--from', google, '--out', tmp, '--check'])).toBe(1);
    expect(errors()).toEqual([`out of date: ${join(tmp, 'light.tokens.json')}, ${join(tmp, 'dark.tokens.json')}`]);
    expect(readdirSync(tmp)).toEqual([]);
    error.mockClear();

    expect(runCli(['--from', google, '--out', tmp])).toBe(0);
    writeFileSync(join(tmp, 'dark.tokens.json'), '{}\n');
    expect(runCli(['--check', '--from', google, '--out', tmp])).toBe(1);
    expect(errors()).toEqual([`out of date: ${join(tmp, 'dark.tokens.json')}`]);
    expect(readFileSync(join(tmp, 'dark.tokens.json'), 'utf8')).toBe('{}\n');
  });
});
