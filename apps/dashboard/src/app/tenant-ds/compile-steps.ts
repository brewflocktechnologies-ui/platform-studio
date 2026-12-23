/**
 * The zip-to-publish checks as a list of steps, read from what the upload and the compile already return. Pure, so the
 * upload form (in the browser) and the draft card (on the server) use it alike.
 */
import type { ColorMode, DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import type { CompileReport } from '@brewflocktechnologies-ui/design-tokens/compile';
import type { ExportInspection } from '../../server/studio/export-zip';
import type { ActionState } from '../../server/studio/validation';

export type StepState = 'passed' | 'warning' | 'failed' | 'not-run' | 'ready' | 'blocked';

export type StepId = 'file' | 'read' | 'convert' | 'values' | 'gaps' | 'contrast' | 'build' | 'publish';

export interface Step {
  id: StepId;
  label: string;
  state: StepState;
  summary: string;
  /** The id of the section with this step's details. */
  target?: string;
  detail?: StepDetail;
}

/** What ran in a step and what it reported. */
export interface StepDetail {
  /** The functions that ran, in order (for a `pending` step, the ones that will). */
  functions: string[];
  /** The step has not happened yet. */
  pending?: boolean;
  facts: [label: string, value: string][];
  tables?: { caption: string; head: string[]; rows: string[][] }[];
}

/** What the report does not carry, for the detail panels. */
export interface DraftContext {
  generated?: GeneratedValue[];
  nextVersion?: string;
  currentVersion?: string;
}

/** Ids of the sections a step links to (page.tsx). */
export const STEP_TARGETS = { errors: 'draft-errors', warnings: 'draft-warnings', contrast: 'contrast-results', publish: 'publish-card' } as const;

/** What is read of a draft: its flow, its source documents and its pins. */
export interface DraftOrigins {
  flow: string;
  source?: unknown;
  pins?: unknown;
  extends?: string;
}

/** The compiler's own prefix for a token no layer can fill (matched on text: it carries no error code). */
const MISSING = 'missing:';
const MIXED_MODE = '(mixed mode)';
const MODE_NAMES = { light: 'Light', dark: 'Dark' } as const;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

export function draftSteps(report: CompileReport, draft: DraftOrigins, context: DraftContext = {}): Step[] {
  const missing = report.errors.filter((e) => e.reason.startsWith(MISSING));
  const invalid = report.errors.filter((e) => !e.reason.startsWith(MISSING));
  const mixed = report.warnings.filter((w) => w.reason.endsWith(MIXED_MODE));
  const imported = report.warnings.filter((w) => !w.reason.endsWith(MIXED_MODE));
  // The compiler returns before assembling the system when the settings are invalid or a token is missing.
  const stopped = report.contrast.length === 0;
  const failing = report.contrast.filter((r) => !r.pass).length;
  const steps: Step[] = [];

  // A draft records `dtcg` for zip and DTCG imports alike, so both are called "Import".
  if (draft.flow === 'dtcg') {
    const unmapped = report.unmapped.length;
    steps.push({
      id: 'convert',
      label: 'Import',
      state: imported.length || unmapped ? 'warning' : 'passed',
      summary: unmapped ? `${unmapped} unmapped` : imported.length ? count(imported.length, 'warning') : 'Passed',
      ...(imported.length ? { target: STEP_TARGETS.warnings } : {}),
      detail: {
        functions: ['importSource'],
        facts: [
          ['Unmapped source paths', String(unmapped)],
          ['Import warnings', String(imported.length)],
        ],
        ...(unmapped ? { tables: [{ caption: 'Unmapped source paths', head: ['Path'], rows: report.unmapped.map((path) => [path]) }] } : {}),
      },
    });
  }

  steps.push({
    id: 'values',
    label: 'Values and settings',
    state: invalid.length ? 'failed' : 'passed',
    summary: invalid.length ? count(invalid.length, 'error') : 'Passed',
    ...(invalid.length ? { target: STEP_TARGETS.errors } : {}),
    detail: {
      functions: ['validateMeta', 'checkDocuments', 'sanitizeMode', 'sanitizeValue', ...(draft.pins ? ['applyPins'] : [])],
      facts: [
        ['Settings', 'id, version, label, fonts (at most 8), base preset'],
        ['Source limits', '512 KB, 2,000 tokens, depth 32'],
        ['Values', 'px lengths and opaque colours; no url(), var(), @import, comments or hidden characters'],
        ['Errors', String(invalid.length)],
      ],
      ...(invalid.length ? { tables: [{ caption: 'Invalid values', head: ['Token', 'Reason'], rows: invalid.map((e) => [e.token, e.reason]) }] } : {}),
    },
  });

  let gaps: Pick<Step, 'state' | 'summary' | 'target'>;
  if (missing.length) gaps = { state: 'failed', summary: `${missing.length} missing`, target: STEP_TARGETS.errors };
  else if (stopped) gaps = { state: 'not-run', summary: 'Not run' };
  else if (mixed.length) gaps = { state: 'warning', summary: count(mixed.length, 'warning'), target: STEP_TARGETS.warnings };
  else gaps = { state: 'passed', summary: 'Passed' };
  const generated = context.generated ?? [];
  const gapTables: NonNullable<StepDetail['tables']> = [];
  // The counts are all zero when the compile stopped early.
  if (!stopped && report.provenance) {
    gapTables.push({
      caption: 'Where each value came from',
      head: ['Mode', 'Authored', 'Generated', 'Base preset', 'Derived'],
      rows: (['light', 'dark'] as const).map((mode) => {
        const c = report.provenance[mode];
        return [MODE_NAMES[mode], String(c.authored), String(c.generated), String(c.base), String(c.derived)];
      }),
    });
  }
  if (generated.length) {
    gapTables.push({ caption: 'Generated for the missing mode', head: ['Token', 'Mode', 'Value'], rows: generated.map((v) => [v.token, MODE_NAMES[v.mode], v.value]) });
  }
  if (missing.length) gapTables.push({ caption: 'Missing tokens', head: ['Token', 'Mode'], rows: missing.map((e) => [e.token, e.mode ? MODE_NAMES[e.mode] : 'Both']) });
  steps.push({
    id: 'gaps',
    label: 'Fill gaps',
    ...gaps,
    detail: {
      functions: ['generate', ...(draft.extends ? ['baseLayer'] : []), 'missingTokens', 'deriveMissing'],
      facts: [['Order', 'authored, then generated, then base preset, then derived']],
      tables: gapTables,
    },
  });

  let contrast: Pick<Step, 'state' | 'summary' | 'target'>;
  if (stopped) contrast = { state: 'not-run', summary: 'Not run' };
  else if (failing) contrast = { state: 'failed', summary: `${count(failing, 'pair')} ${failing === 1 ? 'fails' : 'fail'}`, target: STEP_TARGETS.contrast };
  else contrast = { state: 'passed', summary: 'Passed', target: STEP_TARGETS.contrast };
  const modes = stopped ? [] : (['light', 'dark'] as const).map((mode) => ({ mode, results: report.contrast.filter((r) => r.mode === mode) })).filter((m) => m.results.length);
  steps.push({
    id: 'contrast',
    label: 'Contrast',
    ...contrast,
    detail: {
      functions: stopped ? [] : ['contrastGate', ...(failing ? ['suggestFix', 'planFixes'] : [])],
      facts: [['Required ratio', '4.5:1 for text; 3:1 for borders, focus rings and presence']],
      ...(modes.length
        ? {
            tables: [
              {
                caption: 'Contrast by mode',
                head: ['Mode', 'Pairs passed', 'Lowest ratio', 'Lowest pair'],
                rows: modes.map(({ mode, results }) => {
                  const lowest = results.reduce((a, b) => (b.ratio < a.ratio ? b : a), results[0]);
                  return [MODE_NAMES[mode], `${results.filter((r) => r.pass).length} of ${results.length}`, `${lowest.ratio?.toFixed(2)}:1`, `${lowest.fg} on ${lowest.bg}`];
                }),
              },
            ],
          }
        : {}),
    },
  });

  // The files are built whenever the system could be assembled, passing contrast or not; publish saves them.
  steps.push({
    id: 'build',
    label: 'Build files',
    state: stopped ? 'not-run' : 'passed',
    summary: stopped ? 'Not run' : '3 files',
    detail: {
      functions: stopped ? [] : ['artifactsFor', 'canonicalToDtcg', 'StyleDictionary.formatPlatform', 'JSON.stringify'],
      facts: [
        ['tokens.css', 'CSS variables, written by Style Dictionary'],
        ['tokens.json', 'the resolved values of light and dark'],
        ['manifest.json', 'id, version, origins and contrast results'],
        ['Kept', 'in memory until you publish'],
      ],
    },
  });

  steps.push({
    id: 'publish',
    label: 'Publish',
    state: report.passed ? 'ready' : 'blocked',
    summary: report.passed ? 'Ready' : 'Blocked',
    target: STEP_TARGETS.publish,
    detail: {
      pending: true,
      functions: ['publish', 'compileDesignSystem', 'artifactsFor', 'store.publishVersion', 'store.setCurrent'],
      facts: [
        ['Current version', context.currentVersion ?? 'None yet'],
        ['Next version', context.nextVersion ?? 'Set on publish'],
        ['Saves', 'the three files, built again from the draft'],
      ],
    },
  });
  return steps;
}

export interface Upload {
  /** What the server found in the chosen zip; undefined while it is being read. */
  inspection?: ExportInspection;
  /** The import's outcome for this file; idle until it is submitted. */
  result: ActionState;
}

/** Steps 1 to 3, for the file chosen in the zip form. */
export function uploadSteps({ inspection, result }: Upload): Step[] {
  const error = inspection?.error;
  const fileFailed = Boolean(error) && inspection?.stage !== 'read';
  const readFailed = Boolean(error) && !fileFailed;

  const file: Step = !inspection
    ? { id: 'file', label: 'File', state: 'not-run', summary: 'Checking' }
    : { id: 'file', label: 'File', state: fileFailed ? 'failed' : 'passed', summary: fileFailed ? 'Failed' : 'Passed' };

  const size = inspection?.file;
  file.detail = {
    functions: !inspection ? [] : ['exportZipUpload', ...(inspection.stage === 'upload' ? [] : ['readZip'])],
    facts: size
      ? [
          ['Zip size', `${(size.bytes / 1024).toFixed(1)} KB (limit ${size.maxBytes / 1024 / 1024} MB)`],
          ['Files in the zip', `${size.files} (limit ${size.maxFiles})`],
        ]
      : [['Result', fileFailed ? 'Rejected: see the message on the field' : 'Checking']],
  };

  let read: Pick<Step, 'state' | 'summary'>;
  if (!inspection || fileFailed) read = { state: 'not-run', summary: 'Not run' };
  else if (readFailed) read = { state: 'failed', summary: 'Failed' };
  else if (inspection.warnings.length) read = { state: 'warning', summary: count(inspection.warnings.length, 'warning') };
  else read = { state: 'passed', summary: inspection.vendor?.label ?? 'Passed' };

  const fields = result.fieldErrors ?? {};
  let convert: Pick<Step, 'state' | 'summary'> = { state: 'not-run', summary: 'Not run' };
  if (!error && (fields.zip || fields.light || fields.dark)) convert = { state: 'failed', summary: 'Failed' };
  else if (!error && result.status === 'success') convert = { state: 'passed', summary: 'Imported' };

  const readDetail: StepDetail = {
    // Schemes are listed and paired for a Material export only.
    functions:
      !inspection || fileFailed
        ? []
        : ['detectConverter', ...(inspection.schemes.length ? ['listSchemes', 'defaultPair'] : []), ...(inspection.light && inspection.dark ? ['pairAdvice'] : [])],
    facts: [
      ['Vendor', inspection?.vendor?.label ?? (readFailed ? 'Not recognised: see the message on the field' : 'Not read')],
      ...(inspection?.light ? [['Light scheme', inspection.light] as [string, string]] : []),
      ...(inspection?.dark ? [['Dark scheme', inspection.dark] as [string, string]] : []),
    ],
    ...(inspection?.schemes.length
      ? { tables: [{ caption: 'Schemes in the export', head: ['Folder', 'Surface', 'Primary'], rows: inspection.schemes.map((s) => [s.folder, MODE_NAMES[s.mode], s.primary]) }] }
      : {}),
  };
  const convertDetail: StepDetail = {
    functions: convert.state === 'not-run' ? [] : ['convertExportZip', 'convert', 'runRules'],
    facts: [['Output', 'A light and a dark DTCG document, one rule per token']],
  };
  return [file, { id: 'read', label: 'Read export', ...read, detail: readDetail }, { id: 'convert', label: 'Convert', ...convert, detail: convertDetail }];
}

export interface GeneratedValue {
  mode: ColorMode;
  token: string;
  value: string;
}

/**
 * What the compiler made up for the modes its mixed-mode warnings name (the warning gives only a count): the colours
 * and shadows of that mode whose origin is `generated`, which includes brand hover and pressed states.
 */
export function generatedValues(report: CompileReport, system: DesignSystem, isModeDependent: (token: string) => boolean): GeneratedValue[] {
  const modes = report.warnings.filter((w) => w.reason.endsWith(MIXED_MODE)).map((w) => w.token as ColorMode);
  return modes.flatMap((mode) =>
    Object.entries(system.manifest.origins[mode])
      .filter(([token, origin]) => origin === 'generated' && isModeDependent(token))
      .map(([token]) => ({ mode, token, value: system.tokens[mode][token as keyof DesignSystem['tokens'][ColorMode]] })),
  );
}

export interface ValueOrigins {
  /** Taken from the export as they are. */
  fromExport: number;
  /** Set by the converter: from the dark theme, adjusted for contrast, or inferred. */
  converter: number;
  pins: number;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const ORIGIN = /^(zip|dark-theme|gate-adjusted|inferred):/;

/** `token name → origin` of every converter-written token of one mode's document (or list of documents). */
function originsOf(node: unknown, path: string[], found: Map<string, string>): Map<string, string> {
  if (Array.isArray(node)) for (const document of node) originsOf(document, path, found);
  if (!isObject(node)) return found;
  if ('$value' in node) {
    const origin = typeof node.$description === 'string' ? ORIGIN.exec(node.$description)?.[1] : undefined;
    if (origin) found.set(path.join('.'), origin);
    return found;
  }
  for (const [key, child] of Object.entries(node)) if (!key.startsWith('$')) originsOf(child, [...path, key], found);
  return found;
}

/**
 * Where the authored values of a converted export came from, over light and dark; a pinned token counts only as a pin.
 * Undefined when the source carries no converter origins (every other kind of draft).
 */
export function valueOrigins(draft: DraftOrigins): ValueOrigins | undefined {
  const modes = isObject(draft.source) && isObject(draft.source.modes) ? draft.source.modes : {};
  const pins = isObject(draft.pins) ? draft.pins : {};
  const totals: ValueOrigins = { fromExport: 0, converter: 0, pins: 0 };
  let converted = false;
  for (const mode of ['light', 'dark']) {
    const origins = originsOf(modes[mode], [], new Map());
    const pinned = isObject(pins[mode]) ? Object.keys(pins[mode]) : [];
    converted ||= origins.size > 0;
    totals.pins += pinned.length;
    for (const [name, origin] of origins) {
      if (pinned.includes(name)) continue;
      if (origin === 'zip') totals.fromExport++;
      else totals.converter++;
    }
  }
  return converted ? totals : undefined;
}
