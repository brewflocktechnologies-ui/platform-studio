/**
 * The reusable rules layer. A vendor converter is DATA: a list of rows, one per canonical token, each with a rule
 * that says where the value comes from. This file is the engine that runs them, and the vocabulary every vendor
 * shares; it knows nothing about Material, Fluent or any export layout.
 *
 *   rule(ctx, row) -> Cell { value, kind, source }
 *
 * `kind` is the provenance class written at the start of every `$description` (`zip`, `dark-theme`,
 * `gate-adjusted`, `inferred`); `source` says exactly where the value came from. Rules throw on anything the
 * export no longer provides: nothing is guessed at run time.
 */
import { contrast } from './colour.ts';
import { setPath } from './dtcg-read.ts';

/** Provenance classes. Anything that is not `zip` is listed for the tenant's sign-off. */
export type Kind = 'zip' | 'dark-theme' | 'gate-adjusted' | 'inferred';

export interface Cell {
  value: unknown;
  kind: Kind;
  source: string;
}

/** What every rule can see; a vendor extends it with its own export reader. */
export interface RuleContext {
  mode: 'light' | 'dark';
  /** Values already authored in this mode, by canonical name (a rule may read an earlier row). */
  emitted: Map<string, unknown>;
}

export interface RowRef {
  name: string;
  type: string;
}

export type Rule<C extends RuleContext = RuleContext> = (ctx: C, row: RowRef) => Cell;

/** One canonical token and the rule that produces it. The order of rows is part of the committed bytes. */
export interface RuleRow<C extends RuleContext = RuleContext> extends RowRef {
  rule: Rule<C>;
}

/** One authored token, as recorded for the mapping table and the sign-off list. */
export interface ConvertedRow extends Cell {
  name: string;
  type: string;
  /** `kind: source`, exactly what is written to the token's `$description`. */
  description: string;
}

export const describe = (cell: Pick<Cell, 'kind' | 'source'>): string => `${cell.kind}: ${cell.source}`;

/** Runs every row in order against one mode; returns the canonical document and one record per token. */
export function runRules<C extends RuleContext>(rows: RuleRow<C>[], ctx: C, header: string): { doc: Record<string, any>; rows: ConvertedRow[] } {
  const doc: Record<string, any> = { $description: header };
  const out: ConvertedRow[] = [];
  for (const row of rows) {
    const cell = row.rule(ctx, row);
    const description = describe(cell);
    setPath(doc, row.name, { $type: row.type, $value: cell.value, $description: description });
    ctx.emitted.set(row.name, cell.value);
    out.push({ name: row.name, type: row.type, value: cell.value, kind: cell.kind, source: cell.source, description });
  }
  return { doc, rows: out };
}

/** A rule with a fixed provenance and a value computed from the context. */
export const rule = <C extends RuleContext>(kind: Kind, make: (ctx: C, row: RowRef) => { value: unknown; source: string }): Rule<C> => (ctx, row) => ({ kind, ...make(ctx, row) });

/**
 * The first candidate that reads at `min`:1 against every surface in `on`, and (when `text` is given) whose own
 * reading as a background under `text` also reaches it; `undefined` when none does (the caller names the error).
 */
export function pickByContrast<T extends { value: string }>(options: { candidates: T[]; on: string[]; text?: string; min: number }): { chosen: T; index: number } | undefined {
  const { candidates, on, text, min } = options;
  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index]!;
    if (on.every((bg) => contrast(candidate.value, bg) >= min) && (!text || contrast(text, candidate.value) >= min)) return { chosen: candidate, index };
  }
  return undefined;
}

/**
 * A preferred colour that fails the gate on `on`, replaced by `use`. Both facts are checked, so the converter
 * fails when the export changes and the adjustment is no longer needed (or no longer enough).
 */
export function gateAdjust(options: { first: string; use: string; on: string; min: number; names: { first: string; use: string } }): { before: number; after: number } {
  const { first, use, on, min, names } = options;
  const [before, after] = [contrast(first, on), contrast(use, on)];
  if (before >= min) throw new Error(`${names.first} (${first}) now passes ${min}:1 on ${on}: drop the gate adjustment`);
  if (after < min) throw new Error(`${names.use} (${use}) does not reach ${min}:1 on ${on}`);
  return { before, after };
}

/** The tokens a tenant must confirm: every value that is not taken as is from the export. */
export function signOff({ rows }: { rows: { light: ConvertedRow[]; dark: ConvertedRow[] } }): { mode: 'light' | 'dark'; name: string; kind: Kind; value: unknown }[] {
  return (['light', 'dark'] as const).flatMap((mode) => rows[mode].filter((r) => r.kind !== 'zip').map((r) => ({ mode, name: r.name, kind: r.kind, value: r.value })));
}
