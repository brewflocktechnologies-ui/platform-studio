/**
 * Fluent 2 export (Figma variables, DTCG, Token Press) to the platform's canonical light and dark files.
 *
 * The export is Fluent 2's semantic layer in LIGHT mode only (`semantic-mode-light.json`): no dark mode file.
 * So the mapping has two halves, both one row per canonical token in ROWS:
 *   light  every colour is a semantic token of the export, resolved through its aliases (`zip`);
 *   dark   every colour is a primitive of the export (a grey, brand or palette step), chosen by Fluent 2's own
 *          dark theme (`dark-theme`: the export has no dark mode, so the choice is Fluent's, not the export's), or
 *          an export token that already is the dark value (`zip`: the "Inverted" family).
 * Shadows follow the same rule: the export's one (light) set is used as is, and dark doubles the alpha, as
 * Fluent 2's dark theme does. Mode-independent tokens (type, space, shape) come from the export in both modes.
 * A dark value that fails the platform's contrast gate moves to the next step of the export's own palette
 * (`gate-adjusted`). Everything that is neither in the export nor Fluent 2's published dark theme is `inferred`.
 * Every value that is not plain `zip` is listed for sign-off. Nothing is guessed at run time: every choice is a
 * row below, and the converter fails loudly when the export no longer matches.
 */
import { mergedExport, cssShadow, isObj, px, srgbHex, type Resolved } from '../dtcg-read.ts';
import { gateAdjust, runRules, type ConvertedRow, type Rule, type RuleContext, type RuleRow } from '../rules.ts';
import type { ExportReader } from '../archive.ts';

/** The contrast the platform's gate asks of text on a surface. */
const MIN_TEXT = 4.5;

/** The export's token files, merged into one tree before any alias is followed (their root names do not collide). */
export const FILES = [
  'primitive-primitive',
  'semantic-brand',
  'semantic-layout',
  'semantic-swatches',
  'semantic-mode-light',
  'semantic-shape',
  'typography',
  'shadows',
  'auto-bound-tokens',
];

const FALLBACK_FONTS = ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Helvetica', 'Arial', 'sans-serif'];

interface FluentContext extends RuleContext {
  exp: { resolve: (path: string) => Resolved };
}
type FluentRule = Rule<FluentContext>;

const short = (path: string) => path.replace(/^primitive\.Colors\./, 'primitive.');
const note = (text?: string) => (text ? ` (${text})` : '');

/** An opaque sRGB colour of the export, alias-resolved. */
function opaque(r: Resolved): string {
  if (r.type !== 'color') throw new Error(`${r.path}: not an srgb colour`);
  return srgbHex(r.value, r.path);
}

/** A px dimension object or a plain number (Figma exports line heights as numbers) as `<n>px`. */
function lengthOf({ type, value, path }: Resolved): string {
  if (typeof value === 'number') return px(value);
  if (isObj(value) && typeof value.value === 'number' && value.unit === 'px') return px(value.value);
  throw new Error(`${path}: expected a px length or a number, got ${type} ${JSON.stringify(value)}`);
}

// ---------------------------------------------------------------------------
// The rule vocabulary of this export. Paths are absolute in the merged export (`semantic.Neutral.Foreground.1.Rest`).
// ---------------------------------------------------------------------------

/** A colour taken as is from a semantic token of the export; it must be opaque. */
const Z = (p: string): FluentRule => (ctx) => ({ kind: 'zip', value: opaque(ctx.exp.resolve(p)), source: short(p) });
/** A dark colour: an export token or primitive chosen by Fluent 2's published dark theme (the export has no dark mode). */
const DK = (p: string): FluentRule => (ctx) => ({ kind: 'dark-theme', value: opaque(ctx.exp.resolve(p)), source: `${short(p)} (Fluent 2 dark theme step; the export has no dark mode)` });
/** A colour the export does not define in either mode, chosen by analogy with a sibling and listed for sign-off. */
const INF = (p: string, why: string): FluentRule => (ctx) => ({ kind: 'inferred', value: opaque(ctx.exp.resolve(p)), source: `${short(p)} (${why})` });
/**
 * A dark colour whose preferred value (`first`) fails the platform's contrast gate on `on` (a surface token):
 * `use`, the next step of the export's own palette, is taken instead. The converter checks both facts, so it
 * fails when the export changes and the adjustment is no longer needed.
 */
const GATE = (first: string, use: string, on: string): FluentRule => (ctx) => {
  const [f, u, o] = [first, use, on].map((p) => opaque(ctx.exp.resolve(p))) as [string, string, string];
  const { before } = gateAdjust({ first: f, use: u, on: o, min: MIN_TEXT, names: { first, use } });
  return { kind: 'gate-adjusted', value: u, source: `${short(first)} is ${f} (${before.toFixed(2)}:1 on ${o}, needs ${MIN_TEXT}); ${short(use)} used` };
};
/** A non-colour token of the export, the same in both modes. `why` is added to the provenance. */
const T = (p: string, why?: string): FluentRule => (ctx, row) => {
  const r = ctx.exp.resolve(p);
  const value = row.type === 'fontWeight' ? r.value : lengthOf(r);
  if (row.type === 'fontWeight' && typeof value !== 'number') throw new Error(`${p}: expected a number`);
  return { kind: 'zip', value, source: `${p}${note(why)}` };
};
/** A non-colour value that is in the export only as a primitive, with no semantic role: listed for sign-off. */
const TI = (p: string, why: string): FluentRule => (ctx) => ({ kind: 'inferred', value: lengthOf(ctx.exp.resolve(p)), source: `${p} (${why})` });
/** The font stack: the export's base family, then the platform's system fallbacks. */
const FONT = (p: string): FluentRule => (ctx) => {
  const r = ctx.exp.resolve(p);
  if (typeof r.value !== 'string') throw new Error(`${p}: expected a font name`);
  return { kind: 'zip', value: [r.value, ...FALLBACK_FONTS], source: `${p} = ${r.value}; system fallback stack added (no web font ships with the import)` };
};
/** A shadow token of the export (a list of layers). */
const SH = (p: string): FluentRule => (ctx) => {
  const r = ctx.exp.resolve(p);
  return { kind: 'zip', value: cssShadow(r.value, r.path, 1), source: p };
};
/** The same shadow in dark: Fluent 2's dark theme doubles the alpha of every layer. */
const SHD = (p: string): FluentRule => (ctx) => {
  const r = ctx.exp.resolve(p);
  return { kind: 'dark-theme', value: cssShadow(r.value, r.path, 2), source: `${p} with every alpha doubled (Fluent 2 dark shadows; the export has one set)` };
};

const NEUTRAL = (n: string) => `primitive.Colors.Neutral.${n}`;
const PALETTE = (family: string, step: string) => `primitive.Colors.Shared.${family}.${step}`;
const BRAND = (n: number) => `primitive.Brand-${n}`;
const N = 'semantic.Neutral';
const B = 'semantic.Brand';
const S = 'semantic.Status';

/** [canonical token, type, light rule, dark rule (defaults to light for non-colours)]. The order is part of the committed bytes. */
const ROWS: [string, string, FluentRule, FluentRule?][] = [
  ['color.brand.background', 'color', Z(`${B}.Background.1.Rest`), DK(BRAND(70))],
  ['color.brand.background-hover', 'color', Z(`${B}.Background.1.Hover`), DK(BRAND(80))],
  ['color.brand.background-pressed', 'color', Z(`${B}.Background.1.Pressed`), DK(BRAND(40))],
  ['color.brand.foreground', 'color', Z(`${B}.Foreground.1.Rest`), Z(`${B}.Foreground.Inverted.Rest`)],
  ['color.brand.stroke', 'color', Z(`${B}.Stroke.1.Rest`), DK(BRAND(100))],
  ['color.foreground.1', 'color', Z(`${N}.Foreground.1.Rest`), Z(`${N}.Foreground.Inverted.1.Rest`)],
  ['color.foreground.2', 'color', Z(`${N}.Foreground.2.Rest`), DK(NEUTRAL('Grey-84'))],
  ['color.foreground.3', 'color', Z(`${N}.Foreground.3.Rest`), DK(NEUTRAL('Grey-68'))],
  ['color.foreground.on-brand', 'color', Z(`${N}.Foreground.On-Brand.Rest`), Z(`${N}.Foreground.On-Brand.Rest`)],
  ['color.foreground.disabled', 'color', Z(`${N}.Foreground.Disabled.Rest`), DK(NEUTRAL('Grey-36'))],
  ['color.focus.stroke-outer', 'color', Z(`${N}.Stroke.Focus.2.Rest`), DK(`${N}.Stroke.Focus.1.Rest`)],
  ['color.focus.stroke-inner', 'color', Z(`${N}.Stroke.Focus.1.Rest`), DK(`${N}.Stroke.Focus.2.Rest`)],
  ['color.background.1', 'color', Z(`${N}.Background.1.Rest`), Z(`${N}.Background.Inverted.Rest`)],
  ['color.background.2', 'color', Z(`${N}.Background.2.Rest`), DK(NEUTRAL('Grey-12'))],
  ['color.background.3', 'color', Z(`${N}.Background.3.Rest`), DK(NEUTRAL('Grey-8'))],
  ['color.background.1-hover', 'color', Z(`${N}.Background.1.Hover`), DK(NEUTRAL('Grey-24'))],
  ['color.background.1-pressed', 'color', Z(`${N}.Background.1.Pressed`), DK(NEUTRAL('Grey-12'))],
  ['color.background.disabled', 'color', Z(`${N}.Background.Disabled.Rest`), DK(NEUTRAL('Grey-8'))],
  ['color.background.subtle-hover', 'color', Z(`${N}.Background.Subtle.Hover`), DK(NEUTRAL('Grey-22'))],
  ['color.surface.canvas', 'color', Z(`${N}.Background.2.Rest`), DK(NEUTRAL('Grey-12'))],
  ['color.surface.card', 'color', Z(`${N}.Background.1.Rest`), Z(`${N}.Background.Inverted.Rest`)],
  ['color.surface.raised', 'color', Z(`${N}.Background.1.Rest`), Z(`${N}.Background.Inverted.Rest`)],
  [
    'color.status.danger.foreground',
    'color',
    Z(`${S}.Danger.Foreground.1.Rest`),
    GATE(`${S}.Danger.Foreground.Inverted.Rest`, PALETTE('Cranberry', 'Tint-40'), `${N}.Background.Inverted.Rest`),
  ],
  ['color.status.danger.background', 'color', Z(`${S}.Danger.Background.1.Rest`), DK(PALETTE('Cranberry', 'Shade-40'))],
  ['color.status.danger.border', 'color', Z(`${S}.Danger.Stroke.2.Rest`), DK(PALETTE('Cranberry', 'Tint-30'))],
  ['color.status.success.foreground', 'color', Z(`${S}.Success.Foreground.1.Rest`), DK(PALETTE('Green', 'Tint-30'))],
  ['color.status.success.background', 'color', Z(`${S}.Success.Background.1.Rest`), DK(PALETTE('Green', 'Shade-40'))],
  [
    'color.status.success.border',
    'color',
    Z(`${S}.Success.Stroke.1.Rest`),
    INF(PALETTE('Green', 'Tint-30'), "dark success border is not in the export or in Fluent 2's dark theme; it takes the success text colour, as the platform derive rule does"),
  ],
  ['color.status.warning.foreground', 'color', Z(`${S}.Warning.Foreground.1.Rest`), Z(`${S}.Warning.Foreground.Inverted.Rest`)],
  ['color.status.warning.background', 'color', Z(`${S}.Warning.Background.1.Rest`), DK(PALETTE('Orange', 'Shade-40'))],
  [
    'color.status.warning.border',
    'color',
    Z(`${S}.Warning.Stroke.1.Rest`),
    INF(PALETTE('Orange', 'Tint-30'), "dark warning border is not in the export or in Fluent 2's dark theme; it takes the warning text colour, as the platform derive rule does"),
  ],
  ['color.stroke.1', 'color', Z(`${N}.Stroke.1.Rest`), DK(NEUTRAL('Grey-40'))],
  ['color.stroke.2', 'color', Z(`${N}.Stroke.2.Rest`), DK(NEUTRAL('Grey-32'))],
  ['color.stroke.accessible', 'color', Z(`${N}.Stroke.Accessible.Rest`), DK(NEUTRAL('Grey-68'))],
  ['color.stroke.disabled', 'color', Z(`${N}.Stroke.Disabled.Rest`), DK(NEUTRAL('Grey-26'))],

  ['stroke.width.thin', 'dimension', T('semantic.Stroke-width.Thin')],
  ['stroke.width.thick', 'dimension', T('semantic.Stroke-width.Thick')],
  ['focus.width', 'dimension', T('semantic.Stroke-width.Thick')],

  ['radius.small', 'dimension', T('semantic.Corner-radius.Small')],
  ['radius.medium', 'dimension', T('semantic.Corner-radius.Medium')],
  ['radius.large', 'dimension', T('semantic.Corner-radius.Large')],
  ['radius.xlarge', 'dimension', T('semantic.Corner-radius.X-Large')],
  ['radius.circular', 'dimension', T('semantic.Corner-radius.Radius-Circular')],
  ['radius.control', 'dimension', T('component.Button.Container')],
  ['radius.input', 'dimension', T('semantic.Corner-radius.Medium')],
  ['radius.surface', 'dimension', T('semantic.Corner-radius.Large')],

  ['spacing.xxs', 'dimension', T('semantic.Spacing.Horizontal.XXS')],
  ['spacing.xs', 'dimension', T('semantic.Spacing.Horizontal.XS')],
  ['spacing.s', 'dimension', T('semantic.Spacing.Horizontal.S')],
  ['spacing.m', 'dimension', T('semantic.Spacing.Horizontal.M')],
  ['spacing.l', 'dimension', T('semantic.Spacing.Horizontal.L')],
  ['spacing.xl', 'dimension', T('semantic.Spacing.Horizontal.XL')],
  ['spacing.xxl', 'dimension', T('semantic.Spacing.Horizontal.XXL')],
  ['spacing.xxxl', 'dimension', T('semantic.Spacing.Horizontal.XXXL')],
  ['spacing.control-padding-x', 'dimension', T('semantic.Spacing.Horizontal.M')],
  ['size.unit', 'dimension', T('semantic.Spacing.Horizontal.XS')],
  ['size.control-height', 'dimension', TI('primitive.Size.320', "the export has no control size token; Fluent 2's medium control is 32 px (primitive Size.320)")],
  ['size.input-height', 'dimension', TI('primitive.Size.320', "the export has no control size token; Fluent 2's medium input is 32 px (primitive Size.320)")],

  ['font.family.base', 'fontFamily', FONT('primitive.Typography.Font-family.Base')],
  ['font.size.200', 'dimension', T('primitive.Typography.Font-size.200')],
  ['font.size.300', 'dimension', T('primitive.Typography.Font-size.300')],
  ['font.size.400', 'dimension', T('primitive.Typography.Font-size.400')],
  ['font.size.500', 'dimension', T('primitive.Typography.Font-size.500')],
  ['font.size.600', 'dimension', T('primitive.Typography.Font-size.600')],
  ['font.size.700', 'dimension', T('primitive.Typography.Font-size.700')],
  ['font.weight.regular', 'fontWeight', T('primitive.Typography.Weight.Regular')],
  ['font.weight.semibold', 'fontWeight', T('primitive.Typography.Weight.Semibold')],
  ['font.weight.bold', 'fontWeight', T('primitive.Typography.Weight.Bold')],
  ['line-height.200', 'dimension', T('primitive.Typography.Line-height.200', 'number, converted to px')],
  ['line-height.300', 'dimension', T('primitive.Typography.Line-height.300', 'number, converted to px')],
  ['line-height.400', 'dimension', T('primitive.Typography.Line-height.400', 'number, converted to px')],
  ['line-height.600', 'dimension', T('primitive.Typography.Line-height.600', 'number, converted to px')],

  ['shadow.2', 'shadow', SH('Shadow-02'), SHD('Shadow-02')],
  ['shadow.4', 'shadow', SH('Shadow-04'), SHD('Shadow-04')],
  ['shadow.8', 'shadow', SH('Shadow-08'), SHD('Shadow-08')],
  ['shadow.16', 'shadow', SH('Shadow-16'), SHD('Shadow-16')],
  ['shadow.card', 'shadow', SH('Shadow-04'), SHD('Shadow-04')],
];

/** Every canonical token this ruleset authors, in the order they are written. */
export const fluent2Rows: RuleRow<FluentContext>[] = ROWS.map(([name, type, light, dark = light]) => ({
  name,
  type,
  rule: (ctx, row) => (ctx.mode === 'light' ? light : dark)(ctx, row),
}));

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

export interface Fluent2Options {
  read: ExportReader | ((name: string) => any);
  label?: string;
  /** Collects every token path an alias chain visits (the trimmed fixture). */
  trace?: Set<string>;
}

export interface Fluent2Result {
  light: Record<string, any>;
  dark: Record<string, any>;
  rows: { light: ConvertedRow[]; dark: ConvertedRow[] };
  warnings: string[];
}

/** Converts the export; `read(name)` returns the parsed JSON of a file in it (`primitive-primitive.json`, ...). */
export function convertFluent2({ read, label = 'Microsoft (Fluent 2)', trace }: Fluent2Options): Fluent2Result {
  const exp = mergedExport(read, FILES, trace);
  const out = {} as Record<'light' | 'dark', { doc: Record<string, any>; rows: ConvertedRow[] }>;
  for (const mode of ['light', 'dark'] as const) {
    out[mode] = runRules(
      fluent2Rows,
      { mode, emitted: new Map(), exp },
      `${label} tenant, ${mode} mode. Canonical token names, opaque colours, px lengths. Generated from fluent2.zip, which has a light mode only; "inferred" and "dark-theme" entries are not in the export and need Microsoft sign-off.`,
    );
  }
  return { light: out.light.doc, dark: out.dark.doc, rows: { light: out.light.rows, dark: out.dark.rows }, warnings: [] };
}

/** The mapping table (Markdown), one row per authored token. */
export function mappingTableFluent2({ rows }: Pick<Fluent2Result, 'rows'>): string {
  const cell = (v: unknown) => `\`${Array.isArray(v) ? v.join(', ') : v}\``;
  const lines = [
    '<!-- Generated by scripts/onboard/fluent2-to-canonical.mjs from fluent2.zip. Do not edit by hand: change the mapping in the script and regenerate (`--check` verifies the committed files). -->',
    '# Fluent 2 to canonical token mapping',
    '',
    'Every authored canonical token, its value in each mode, and where it came from. **Origin**: `zip` = taken (alias-resolved) from the export; `dark-theme` = a primitive of the export chosen by Fluent 2\'s published dark theme, because the export has a light mode only; `gate-adjusted` = a dark value that fails the platform\'s 4.5:1 contrast gate, so the next step of the export\'s palette is used; `inferred` = not in the export or in Fluent 2\'s dark theme, see [README.md](README.md) for the sign-off list. Tokens not listed (`font.family.monospace`, `font.weight.medium`) come from the Default system the tenant extends.',
    '',
    '| Canonical token | Value | Origin | Source in fluent2.zip |',
    '|---|---|---|---|',
  ];
  rows.light.forEach((l, i) => {
    const d = rows.dark[i]!;
    const same = JSON.stringify(l.value) === JSON.stringify(d.value) && l.description === d.description;
    if (same) lines.push(`| \`${l.name}\` | ${cell(l.value)} (both) | ${l.kind} | ${l.description} |`);
    else lines.push(`| \`${l.name}\` | light ${cell(l.value)}, dark ${cell(d.value)} | ${l.kind} / ${d.kind} | light: ${l.description}<br>dark: ${d.description} |`);
  });
  return `${lines.join('\n')}\n`;
}
