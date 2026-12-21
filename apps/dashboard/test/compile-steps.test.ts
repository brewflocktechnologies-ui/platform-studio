import type { CompileReport } from '@brewflocktechnologies-ui/design-tokens/compile';
import { describe, expect, it } from 'vitest';
import { draftSteps, generatedValues, uploadSteps, valueOrigins } from '../src/app/tenant-ds/compile-steps';

const pair = (pass: boolean) => ({ pass }) as CompileReport['contrast'][number];
const report = (over: Partial<CompileReport> = {}): CompileReport => ({ passed: true, errors: [], warnings: [], unmapped: [], contrast: [pair(true)], ...over }) as CompileReport;
const states = (r: CompileReport, flow = 'dtcg') => Object.fromEntries(draftSteps(r, { flow }).map((s) => [s.id, s.state]));

describe('draftSteps', () => {
  it('passes every step of a passing draft', () => {
    expect(states(report())).toEqual({ convert: 'passed', values: 'passed', gaps: 'passed', contrast: 'passed', build: 'passed', publish: 'ready' });
  });

  it('has no import step for a draft that was not imported', () => {
    expect(Object.keys(states(report(), 'seed'))).toEqual(['values', 'gaps', 'contrast', 'build', 'publish']);
  });

  it('names only the functions that ran', () => {
    const ran = (r: CompileReport, id: string) => draftSteps(r, { flow: 'seed' }).find((s) => s.id === id)!.detail!.functions;
    expect(ran(report(), 'contrast')).toEqual(['contrastGate']);
    expect(ran(report({ passed: false, contrast: [pair(false)] }), 'contrast')).toEqual(['contrastGate', 'suggestFix', 'planFixes']);
    expect(ran(report(), 'values')).not.toContain('applyPins');
    expect(ran(report({ passed: false, contrast: [] }), 'build')).toEqual([]);
  });

  it('marks an invalid value', () => {
    const r = report({ passed: false, errors: [{ token: 'radius.small', reason: 'only px lengths are allowed' }] });
    expect(states(r)).toMatchObject({ values: 'failed', gaps: 'passed', publish: 'blocked' });
  });

  it('never shows contrast or the gaps as passed when the compile stopped early', () => {
    const missing = report({ passed: false, contrast: [], errors: [{ token: 'color.brand.background', reason: 'missing: not authored' }] });
    expect(states(missing)).toMatchObject({ values: 'passed', gaps: 'failed', contrast: 'not-run', build: 'not-run', publish: 'blocked' });
    const invalid = report({ passed: false, contrast: [], errors: [{ token: 'id', reason: 'id must be a string' }] });
    expect(states(invalid)).toMatchObject({ values: 'failed', gaps: 'not-run', contrast: 'not-run' });
  });

  it('marks a contrast failure', () => {
    expect(states(report({ passed: false, contrast: [pair(false), pair(true)] }))).toMatchObject({ contrast: 'failed', publish: 'blocked' });
  });

  it('puts each warning on the step that raised it', () => {
    const r = report({
      warnings: [
        { token: 'source', reason: 'a property was ignored' },
        { token: 'dark', reason: '3 token(s) dark does not author were generated from light (mixed mode)' },
      ],
    });
    expect(states(r)).toMatchObject({ convert: 'warning', gaps: 'warning', publish: 'ready' });
  });
});

describe('generatedValues', () => {
  const system = {
    manifest: { origins: { light: { 'color.a': 'generated' }, dark: { 'color.a': 'generated', 'color.b': 'authored', 'radius.a': 'generated' } } },
    tokens: { light: { 'color.a': '#000000' }, dark: { 'color.a': '#111111', 'color.b': '#222222', 'radius.a': '4px' } },
  } as unknown as Parameters<typeof generatedValues>[1];
  const isColour = (token: string) => token.startsWith('color.');

  it('names the colours generated for the mode the warning is about', () => {
    const r = report({ warnings: [{ token: 'dark', reason: '1 token(s) dark does not author were generated from light (mixed mode)' }] });
    expect(generatedValues(r, system, isColour)).toEqual([{ mode: 'dark', token: 'color.a', value: '#111111' }]);
  });

  it('lists nothing without that warning', () => {
    expect(generatedValues(report(), system, isColour)).toEqual([]);
  });
});

describe('uploadSteps', () => {
  const idle = { status: 'idle' } as const;
  const of = (input: Parameters<typeof uploadSteps>[0]) => uploadSteps(input).map((s) => s.state);
  const inspection = { schemes: [], warnings: [] };

  it('follows the file through reading and converting', () => {
    expect(of({ result: idle })).toEqual(['not-run', 'not-run', 'not-run']);
    expect(of({ inspection, result: idle })).toEqual(['passed', 'passed', 'not-run']);
    expect(of({ inspection, result: { status: 'success', message: 'converted' } })).toEqual(['passed', 'passed', 'passed']);
  });

  it('marks the step that rejected the file', () => {
    expect(of({ inspection: { ...inspection, error: 'not a zip', stage: 'file' }, result: idle })).toEqual(['failed', 'not-run', 'not-run']);
    expect(of({ inspection: { ...inspection, error: 'not an export', stage: 'read' }, result: idle })).toEqual(['passed', 'failed', 'not-run']);
    expect(of({ inspection, result: { status: 'error', fieldErrors: { zip: 'a rule no longer matches' } } })).toEqual(['passed', 'passed', 'failed']);
  });
});

describe('valueOrigins', () => {
  const token = (kind: string) => ({ $type: 'color', $value: '#000000', $description: `${kind}: somewhere` });
  const document = { color: { a: token('zip'), b: token('inferred'), c: token('gate-adjusted'), d: token('dark-theme') } };

  it('separates the export’s values from the converter’s and from pins', () => {
    const draft = { flow: 'dtcg', source: { modes: { light: document, dark: document } }, pins: { light: { 'color.a': '#FFFFFF' } } };
    expect(valueOrigins(draft)).toEqual({ fromExport: 1, converter: 6, pins: 1 });
  });

  it('says nothing about a source without converter origins', () => {
    expect(valueOrigins({ flow: 'dtcg', source: { modes: { light: { color: { a: { $value: '#000000' } } } } } })).toBeUndefined();
    expect(valueOrigins({ flow: 'seed', source: { format: 'seed' } })).toBeUndefined();
  });
});
