/**
 * The zip-to-publish checks as a list of steps, read from what the upload and the compile already return. Pure, so the
 * upload form (in the browser) and the draft card (on the server) use it alike.
 */
import type { CompileReport } from '@brewflocktechnologies-ui/design-tokens/compile';
import type { ExportInspection } from '../../server/studio/export-zip';
import type { ActionState } from '../../server/studio/validation';

export type StepState = 'passed' | 'warning' | 'failed' | 'not-run' | 'ready' | 'blocked';

export type StepId = 'file' | 'read' | 'convert' | 'values' | 'gaps' | 'contrast' | 'publish';

export interface Step {
  id: StepId;
  label: string;
  state: StepState;
  summary: string;
  /** The id of the section with this step's details. */
  target?: string;
}

/** Ids of the sections a step links to (page.tsx). */
export const STEP_TARGETS = { errors: 'draft-errors', warnings: 'draft-warnings', contrast: 'contrast-results', publish: 'publish-card' } as const;

/** What is read of a draft: its flow, its source documents and its pins. */
export interface DraftOrigins {
  flow: string;
  source?: unknown;
  pins?: unknown;
}

/** The compiler's own prefix for a token no layer can fill (matched on text: it carries no error code). */
const MISSING = 'missing:';
const MIXED_MODE = '(mixed mode)';

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

export function draftSteps(report: CompileReport, draft: DraftOrigins): Step[] {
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
    });
  }

  steps.push({
    id: 'values',
    label: 'Values and settings',
    state: invalid.length ? 'failed' : 'passed',
    summary: invalid.length ? count(invalid.length, 'error') : 'Passed',
    ...(invalid.length ? { target: STEP_TARGETS.errors } : {}),
  });

  let gaps: Pick<Step, 'state' | 'summary' | 'target'>;
  if (missing.length) gaps = { state: 'failed', summary: `${missing.length} missing`, target: STEP_TARGETS.errors };
  else if (stopped) gaps = { state: 'not-run', summary: 'Not run' };
  else if (mixed.length) gaps = { state: 'warning', summary: count(mixed.length, 'warning'), target: STEP_TARGETS.warnings };
  else gaps = { state: 'passed', summary: 'Passed' };
  steps.push({ id: 'gaps', label: 'Fill gaps', ...gaps });

  let contrast: Pick<Step, 'state' | 'summary' | 'target'>;
  if (stopped) contrast = { state: 'not-run', summary: 'Not run' };
  else if (failing) contrast = { state: 'failed', summary: `${count(failing, 'pair')} ${failing === 1 ? 'fails' : 'fail'}`, target: STEP_TARGETS.contrast };
  else contrast = { state: 'passed', summary: 'Passed', target: STEP_TARGETS.contrast };
  steps.push({ id: 'contrast', label: 'Contrast', ...contrast });

  steps.push({
    id: 'publish',
    label: 'Publish',
    state: report.passed ? 'ready' : 'blocked',
    summary: report.passed ? 'Ready' : 'Blocked',
    target: STEP_TARGETS.publish,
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
  const fileFailed = Boolean(error) && inspection?.stage === 'file';
  const readFailed = Boolean(error) && !fileFailed;

  const file: Step = !inspection
    ? { id: 'file', label: 'File', state: 'not-run', summary: 'Checking' }
    : { id: 'file', label: 'File', state: fileFailed ? 'failed' : 'passed', summary: fileFailed ? 'Failed' : 'Passed' };

  let read: Pick<Step, 'state' | 'summary'>;
  if (!inspection || fileFailed) read = { state: 'not-run', summary: 'Not run' };
  else if (readFailed) read = { state: 'failed', summary: 'Failed' };
  else if (inspection.warnings.length) read = { state: 'warning', summary: count(inspection.warnings.length, 'warning') };
  else read = { state: 'passed', summary: inspection.vendor?.label ?? 'Passed' };

  const fields = result.fieldErrors ?? {};
  let convert: Pick<Step, 'state' | 'summary'> = { state: 'not-run', summary: 'Not run' };
  if (!error && (fields.zip || fields.light || fields.dark)) convert = { state: 'failed', summary: 'Failed' };
  else if (!error && result.status === 'success') convert = { state: 'passed', summary: 'Imported' };

  return [file, { id: 'read', label: 'Read export', ...read }, { id: 'convert', label: 'Convert', ...convert }];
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
