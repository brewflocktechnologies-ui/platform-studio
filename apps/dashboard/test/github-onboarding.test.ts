/**
 * The GitHub (Primer) onboarding inputs and the progress registry (docs/onboarding).
 * The committed token files must keep compiling through the real Studio flow with no errors,
 * warnings or unmapped paths, and the registry's contract (log-event.mjs) must keep holding.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalTokenNames, parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { importSource } from '@brewflocktechnologies-ui/design-tokens/compile';
import { importInput } from '../src/server/studio/inputs';
import { tempStudio } from './helpers';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'onboarding');
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
const light = () => readJson(join(docs, 'github', 'inputs', 'light.tokens.json'));
const dark = () => readJson(join(docs, 'github', 'inputs', 'dark.tokens.json'));

interface Token {
  $type: string;
  $value: unknown;
  $description: string;
}

/** `{ "color.brand.background": token }` for every token node of a DTCG document. */
function tokensOf(doc: Record<string, unknown>): Record<string, Token> {
  const out: Record<string, Token> = {};
  const walk = (node: Record<string, unknown>, path: string[]) => {
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$')) continue;
      const next = [...path, key];
      const record = child as Record<string, unknown>;
      if ('$value' in record) out[next.join('.')] = record as unknown as Token;
      else walk(record, next);
    }
  };
  walk(doc, []);
  return out;
}

let ctx: ReturnType<typeof tempStudio> | undefined;
let tmp: string | undefined;
afterEach(() => {
  ctx?.cleanup();
  ctx = undefined;
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = undefined;
});

describe('GitHub (Primer) inputs', () => {
  const PROVENANCE = /^(zip|inferred|gate-adjusted): \S/;

  it('author the same canonical tokens in both modes, each with a provenance note', () => {
    const [l, d] = [tokensOf(light()), tokensOf(dark())];
    expect(Object.keys(l).sort()).toEqual(Object.keys(d).sort());
    expect(Object.keys(l)).toHaveLength(74);
    const known = new Set<string>(canonicalTokenNames);
    for (const [name, token] of [...Object.entries(l), ...Object.entries(d)]) {
      expect(known.has(name), `${name} is a canonical token`).toBe(true);
      expect(token.$description, name).toMatch(PROVENANCE);
    }
  });

  it('use only values the platform accepts: opaque hex colours, px lengths, no rem or var()', () => {
    for (const doc of [light(), dark()]) {
      for (const [name, token] of Object.entries(tokensOf(doc))) {
        const value = token.$value;
        if (token.$type === 'color') expect(value, name).toMatch(/^#[0-9A-F]{6}$/);
        else if (token.$type === 'dimension') expect(value, name).toMatch(/^\d+(?:\.\d+)?px$/);
        else if (token.$type === 'shadow') expect(String(value), name).not.toMatch(/var\(|rem|em\b/);
        expect(JSON.stringify(value), name).not.toMatch(/\brem\b|var\(/);
      }
    }
  });

  it('keep the 16 values that need GitHub sign-off in step with the README', () => {
    const flagged = (doc: Record<string, unknown>) =>
      Object.values(tokensOf(doc)).filter((t) => /^(inferred|gate-adjusted):/.test(t.$description)).length;
    expect(flagged(light()) + flagged(dark())).toBe(16);
    expect(readFileSync(join(docs, 'github', 'README.md'), 'utf8')).toContain('Needs GitHub sign-off (16 values)');
  });

  it('import with no errors, no warnings and nothing unmapped (every name is canonical)', () => {
    const result = importSource({ format: 'dtcg', modes: { light: light(), dark: dark() } });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.unmapped).toEqual([]);
    expect(Object.keys(result.modes.light!)).toHaveLength(74);
    expect(Object.keys(result.modes.dark!)).toHaveLength(74);
  });

  it('go through the Studio: register, import, pass the gate, publish 1.0.0, and the tenant switches to its own system', async () => {
    ctx = tempStudio();
    const { studio, store, tenants } = ctx;
    const tenant = await studio.createTenant({ id: 'github', name: 'GitHub', host: 'github.localhost' });
    await studio.startDraft(tenant, tenant.id, importInput('dtcg', { format: 'dtcg', modes: { light: light(), dark: dark() } }, 'default'));

    const { result } = (await studio.compileDraft(tenant, tenant.id))!;
    const { report, system } = result;
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.unmapped).toEqual([]);
    expect(report.contrast.length).toBeGreaterThan(0);
    expect(report.contrast.filter((c) => !c.pass)).toEqual([]);
    expect(report.passed).toBe(true);
    // 74 authored per mode; stroke widths, focus width, monospace and bold come from the Default preset.
    expect(report.provenance.light).toMatchObject({ authored: 74, generated: 0, base: 5 });
    expect(report.provenance.dark).toMatchObject({ authored: 74, generated: 0, base: 5 });
    expect(system!.manifest).toMatchObject({ id: 'github', label: 'GitHub', extends: 'default', version: '1.0.0' });

    expect(await studio.publish(tenant, tenant.id, 'minor')).toBe('1.0.0');
    expect((await tenants.find('github.localhost'))!.systemId).toBe('github');
    const published = parseArtifacts((await store.getVersion('github', '1.0.0'))!);
    expect(published.tokens.light['color.brand.background']).toBe('#1F883D');
    expect(published.tokens.dark['color.brand.background']).toBe('#248636');
    // The dark hover and pressed values are the gate-adjusted ones, not Primer's lighter originals.
    expect(published.tokens.dark['color.brand.background-hover']).toBe('#1C8633');
    expect(published.tokens.dark['color.brand.background-pressed']).toBe('#178932');
    expect(published.tokens.light['color.surface.canvas']).toBe('#FFFFFF');
    expect(published.tokens.dark['color.surface.canvas']).toBe('#0D1117');
    // Primer's export resolves monospace to Inter: the platform must keep the preset's monospace stack.
    expect(published.tokens.light['font.family.monospace']).not.toMatch(/Inter/);
    expect(published.tokens.light['radius.control']).toBe('6px');
  });
});

/** log-event.mjs is plain Node ESM outside the TypeScript project: load it dynamically. */
async function logEvent() {
  return (await import(pathToFileURL(join(docs, 'progress', 'log-event.mjs')).href)) as {
    STATUSES: string[];
    buildEvent: (input: Record<string, unknown>, now?: Date) => Record<string, unknown>;
    validateEvent: (event: unknown) => string[];
    appendEvent: (event: Record<string, unknown>, file?: string) => void;
    looksSecret: (text: string) => boolean;
  };
}

describe('progress registry', () => {
  const input = { run: 'github-onboarding', agent: 'token-converter-1', role: 'token-converter', phase: 1, task: 'Convert', status: 'started' };

  it('every committed registry.jsonl line is a valid event', async () => {
    const { validateEvent } = await logEvent();
    const lines = readFileSync(join(docs, 'progress', 'registry.jsonl'), 'utf8').split('\n').filter(Boolean);
    expect(lines.length).toBeGreaterThan(0);
    expect(readFileSync(join(docs, 'progress', 'registry.jsonl'))[0]).not.toBe(0xef); // no BOM
    lines.forEach((line, i) => expect(validateEvent(JSON.parse(line)), `line ${i + 1}`).toEqual([]));
  });

  it('builds a timestamped event and accepts every status', async () => {
    const { buildEvent, validateEvent, STATUSES } = await logEvent();
    const event = buildEvent({ ...input, message: 'ok', artifacts: ['a.json'] }, new Date('2026-11-21T09:00:00.789Z'));
    expect(event).toEqual({ ts: '2026-11-21T09:00:00Z', runId: 'github-onboarding', agentId: 'token-converter-1', role: 'token-converter', phase: 1, task: 'Convert', status: 'started', message: 'ok', artifacts: ['a.json'] });
    for (const status of STATUSES) expect(validateEvent({ ...event, status })).toEqual([]);
  });

  it.each([
    ['an unknown status', { status: 'done' }, /status must be one of/],
    ['a phase out of range', { phase: 8 }, /phase must be an integer/],
    ['a fractional phase', { phase: 1.5 }, /phase must be an integer/],
    ['an agent id without a number', { agentId: 'converter' }, /agentId must look like/],
    ['an empty task', { task: '' }, /task is required/],
    ['a bad time', { ts: 'yesterday' }, /ts must be an ISO UTC time/],
    ['a bearer token in the message', { message: 'sent Authorization: Bearer abc123def456' }, /looks like a secret/],
    ['a JWT in the message', { message: 'got eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJ1c2VyIn0.c2ln' }, /looks like a secret/],
    ['a secret assignment in the message', { message: 'secret=abcd1234efgh' }, /looks like a secret/],
    ['a private key in an artifact', { artifacts: ['-----BEGIN PRIVATE KEY-----'] }, /looks like a secret/],
    ['too many artifacts', { artifacts: Array.from({ length: 11 }, (_, i) => `f${i}`) }, /artifacts must be a list/],
  ])('rejects %s', async (_name, change, reason) => {
    const { buildEvent, validateEvent } = await logEvent();
    const problems = validateEvent({ ...buildEvent(input), ...change });
    expect(problems.join('; ')).toMatch(reason);
  });

  it('does not mistake ordinary progress text for a secret', async () => {
    const { looksSecret } = await logEvent();
    for (const text of ['74 of 79 tokens authored', 'tokens: 74 authored', 'key id key-20261121-ab12cd34 issued', 'secret stored by the tenant backend only']) {
      expect(looksSecret(text), text).toBe(false);
    }
  });

  it('appends exactly one line per valid event and writes nothing for an invalid one', async () => {
    const { buildEvent, appendEvent } = await logEvent();
    tmp = mkdtempSync(join(tmpdir(), 'registry-'));
    const file = join(tmp, 'registry.jsonl');
    writeFileSync(file, '');
    appendEvent(buildEvent(input), file);
    appendEvent(buildEvent({ ...input, status: 'completed' }), file);
    expect(() => appendEvent({ ...buildEvent(input), status: 'nope' }, file)).toThrow(/invalid event/);
    const lines = readFileSync(file, 'utf8').split('\n');
    expect(lines).toHaveLength(3); // two events plus the trailing newline
    expect(lines.slice(0, 2).map((l) => JSON.parse(l).status)).toEqual(['started', 'completed']);
  });
});
