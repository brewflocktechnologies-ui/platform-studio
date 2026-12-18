/**
 * Material Theme Builder export (Token Press, DTCG) to the platform's canonical light and dark files.
 *
 * The mapping is DATA, in the tables below: each entry names the canonical token and where its value comes from.
 * A `pick` entry lists M3 roles in order of preference; the first whose contrast checks pass is used (the baseline
 * scheme takes the first; a high-contrast scheme can need the second). Anything not listed here (status success
 * and warning, spacing, sizes, stroke widths, monospace, bold) is left to the Default system the tenant extends.
 *
 * Export layout: `<scheme>/m3.json` per colour scheme (`light`, `dark`, `light-high-contrast`, `blue-lt`, ...),
 * `shared/{shape,typescale,shadows}.json`, `<fontTheme>/font-theme.json`. A different pair of scheme folders is a
 * different theme: that is how a tenant that already has its default system gets a variant.
 */
import { contrast, hueDistance, hueSaturation, luminance, mix } from '../colour.ts';
import { cssShadow, px, srgbHex } from '../dtcg-read.ts';
import { pickByContrast, runRules, type Cell, type ConvertedRow, type Rule, type RuleContext, type RuleRow } from '../rules.ts';
import type { ExportReader } from '../archive.ts';

/** A colour built from scheme roles: a role name, or a blend of two (`mix`: `t` of the second over the first). */
type Candidate = string | { mix: [string, string, number] };

type ColourSpec =
  | { role: string }
  | { mix: [string, string, number] }
  | { tint: [string, number] }
  /** `on`: surfaces (roles, or `@name` of an already-mapped token) the candidate is read on; `text`: a role read on the candidate. */
  | { pick: Candidate[]; on?: string[]; text?: string; min: number };

/** Canonical colour name -> how it is built from the scheme's roles. A `tint` is the role at an opacity over the canvas. */
export const COLOUR_MAP: [string, ColourSpec][] = [
  ['color.brand.background', { role: 'Primary' }],
  ['color.brand.background-hover', { mix: ['Primary', 'On-Primary', 0.08] }],
  ['color.brand.background-pressed', { mix: ['Primary', 'On-Primary', 0.1] }],
  ['color.brand.foreground', { role: 'Primary' }],
  ['color.brand.stroke', { role: 'Primary' }],
  ['color.foreground.1', { role: 'On-Surface' }],
  ['color.foreground.2', { role: 'On-Surface-Variant' }],
  ['color.foreground.3', { pick: ['Outline', { mix: ['Outline', 'On-Surface-Variant', 0.5] }, 'On-Surface-Variant'], on: ['Surface', 'Surface-Container-Lowest'], min: 4.5 }],
  ['color.foreground.disabled', { tint: ['On-Surface', 0.38] }],
  ['color.foreground.on-brand', { role: 'On-Primary' }],
  ['color.background.1', { role: 'Surface-Container-Lowest' }],
  ['color.background.1-hover', { mix: ['Surface-Container-Lowest', 'On-Surface', 0.08] }],
  ['color.background.1-pressed', { mix: ['Surface-Container-Lowest', 'On-Surface', 0.1] }],
  ['color.background.2', { role: 'Surface-Container' }],
  ['color.background.3', { role: 'Surface-Container-High' }],
  ['color.background.disabled', { tint: ['On-Surface', 0.12] }],
  ['color.background.subtle-hover', { tint: ['On-Surface', 0.08] }],
  ['color.surface.canvas', { role: 'Surface' }],
  ['color.surface.card', { role: 'Surface-Container-Lowest' }],
  ['color.surface.raised', { role: 'Surface-Container' }],
  // Error text sits on a tint. In the standard schemes the tint is Error-Container; in the high-contrast
  // schemes Error-Container is a strong fill, so the tint is a light wash of Error over the card instead.
  ['color.status.danger.background', { pick: ['Error-Container', { mix: ['Surface-Container-Lowest', 'Error', 0.1] }], text: 'Error', min: 4.5 }],
  ['color.status.danger.foreground', { pick: ['Error', 'On-Error-Container'], on: ['Surface-Container-Lowest', '@color.status.danger.background'], min: 4.5 }],
  ['color.status.danger.border', { role: 'Error' }],
  ['color.stroke.1', { role: 'Outline' }],
  ['color.stroke.2', { role: 'Outline-Variant' }],
  ['color.stroke.accessible', { role: 'Outline' }],
  ['color.stroke.disabled', { tint: ['On-Surface', 0.12] }],
  ['color.focus.stroke-outer', { role: 'Primary' }],
  ['color.focus.stroke-inner', { role: 'Surface' }],
];

/** Shape: canonical radius -> the M3 corner step. */
export const RADIUS_MAP: [string, string][] = [
  ['radius.small', 'Small'],
  ['radius.medium', 'Medium'],
  ['radius.large', 'Large'],
  ['radius.xlarge', 'Extra-large'],
  ['radius.circular', 'Full'],
  ['radius.control', 'Full'],
  ['radius.input', 'Extra-small'],
  ['radius.surface', 'Medium'],
];
/** M3 "Full" is 1000 px; the platform's circular radius is 9999 px so any surface stays pill-shaped. */
const FULL_PX = 9999;

/** Type: canonical size / line-height -> the M3 type-scale step. */
export const TYPE_MAP: [string, string][] = [
  ['200', 'Body-Small'],
  ['300', 'Body-Medium'],
  ['400', 'Body-Large'],
  ['500', 'Title-Large'],
  ['600', 'Headline-Medium'],
  ['700', 'Display-Small'],
];
const LINE_HEIGHT_STEPS = ['200', '300', '400', '600'];

/** Elevation: canonical shadow -> the M3 elevation level (per mode). */
export const SHADOW_MAP: [string, number][] = [
  ['shadow.2', 1],
  ['shadow.4', 2],
  ['shadow.8', 3],
  ['shadow.16', 4],
  ['shadow.card', 2],
];

const FALLBACK_FONTS = ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Helvetica', 'Arial', 'sans-serif'];
const WEIGHTS: Record<string, number> = { Light: 300, Regular: 400, Medium: 500, SemiBold: 600, Bold: 700 };

// ---------------------------------------------------------------------------
// The rules: how a mapping entry is read against one scheme folder
// ---------------------------------------------------------------------------

interface M3Context extends RuleContext {
  folder: string;
  fontThemeFolder: string;
  schemes: Record<string, any>;
  shared: { shape: any; typescale: any; shadows: any };
  fontTheme: any;
  /** The canvas colour (Surface) that tints are composited over. */
  canvas: string;
}

function role(ctx: M3Context, name: string): string {
  const token = ctx.schemes[name];
  if (!token) throw new Error(`${ctx.folder}/m3.json has no Schemes.${name}`);
  return srgbHex(token.$value, `${ctx.folder} Schemes.${name}`);
}

function resolve(ctx: M3Context, spec: Candidate): { value: string; source: string } {
  if (typeof spec === 'string') return { value: role(ctx, spec), source: `Schemes.${spec}` };
  const [a, b, t] = spec.mix;
  return { value: mix(role(ctx, a), role(ctx, b), t), source: `Schemes.${a} with ${Math.round(t * 100)}% Schemes.${b}` };
}

function leaf(shared: unknown, path: string): any {
  const node = path.split('/').reduce((o: any, k) => o?.[k], shared);
  if (node === undefined) throw new Error(`the export has no ${path}`);
  return node;
}

const zip = (value: unknown, source: string): Cell => ({ value, kind: 'zip', source });

function colourRule(spec: ColourSpec): Rule<M3Context> {
  if ('role' in spec) return (ctx) => { const r = resolve(ctx, spec.role); return zip(r.value, r.source); };
  if ('mix' in spec) return (ctx) => { const r = resolve(ctx, { mix: spec.mix }); return zip(r.value, r.source); };
  if ('tint' in spec) {
    const [r, t] = spec.tint;
    return (ctx) => zip(mix(ctx.canvas, role(ctx, r), t), `Schemes.${r} at ${Math.round(t * 100)}% over Schemes.Surface (the M3 state opacity, composited opaque)`);
  }
  return (ctx, row) => {
    const against = (spec.on ?? []).map((on) => (on.startsWith('@') ? (ctx.emitted.get(on.slice(1)) as string) : role(ctx, on)));
    const picked = pickByContrast({ candidates: spec.pick.map((c) => resolve(ctx, c)), on: against, text: spec.text ? role(ctx, spec.text) : undefined, min: spec.min });
    if (!picked) throw new Error(`${ctx.folder}: no role for ${row.name} reaches ${spec.min}:1 (${[...(spec.on ?? []), spec.text].filter(Boolean).join(', ')})`);
    const { chosen, index } = picked;
    const first = spec.pick[0]!;
    const firstName = typeof first === 'string' ? first : 'mix';
    return {
      value: chosen.value,
      kind: index > 0 ? 'gate-adjusted' : 'zip',
      source: chosen.source + (index > 0 ? ` (first choice ${firstName} fails ${spec.min}:1)` : ''),
    };
  };
}

const radiusRule = (step: string): Rule<M3Context> => (ctx) => {
  const v = leaf(ctx.shared.shape, `Corner/${step}/$value`);
  if (v.unit !== 'px') throw new Error(`Corner ${step} is not in px`);
  const value = step === 'Full' ? FULL_PX : v.value;
  return zip(px(value), `shared/shape.json Corner.${step}${step === 'Full' ? ' (1000 px raised to 9999 px so large surfaces stay pill-shaped)' : ''}`);
};

const scale = (ctx: M3Context, step: string, key: string) => leaf(ctx.shared.typescale, `Static/${step}/${key}/$value`);

const fontFamilyRule: Rule<M3Context> = (ctx) => {
  const family = ctx.fontTheme.Static.Font.Plain.$value;
  return zip([family, ...FALLBACK_FONTS], `${ctx.fontThemeFolder}/font-theme.json Static.Font.Plain = ${family}; system fallback stack added (no web font ships with the import)`);
};

const sizeRule = (step: string): Rule<M3Context> => (ctx) => zip(px(scale(ctx, step, 'Size').value), `shared/typescale.json ${step}.Size`);

const weightRule = (key: string): Rule<M3Context> => (ctx) => {
  const w = ctx.fontTheme.Static.Weight[key].$value;
  if (!(w in WEIGHTS)) throw new Error(`unknown font weight "${w}"`);
  return zip(WEIGHTS[w], `${ctx.fontThemeFolder}/font-theme.json Static.Weight.${key} = ${w}`);
};

const lineHeightRule = (step: string): Rule<M3Context> => (ctx) => zip(px(scale(ctx, step, 'Line-Height')), `shared/typescale.json ${step}.Line-Height`);

const shadowRule = (level: number): Rule<M3Context> => (ctx) => {
  const set = ctx.mode === 'light' ? 'Elevation-Light' : 'Elevation-Dark';
  return zip(cssShadow(leaf(ctx.shared.shadows, `M3/${set}/${level}/$value`), `shared/shadows.json M3.${set}.${level}`), `shared/shadows.json M3.${set}.${level}`);
};

/** Every canonical token this ruleset authors, in the order they are written. */
export const m3Rows: RuleRow<M3Context>[] = [
  ...COLOUR_MAP.map(([name, spec]): RuleRow<M3Context> => ({ name, type: 'color', rule: colourRule(spec) })),
  ...RADIUS_MAP.map(([name, step]): RuleRow<M3Context> => ({ name, type: 'dimension', rule: radiusRule(step) })),
  { name: 'font.family.base', type: 'fontFamily', rule: fontFamilyRule },
  ...TYPE_MAP.map(([size, step]): RuleRow<M3Context> => ({ name: `font.size.${size}`, type: 'dimension', rule: sizeRule(step) })),
  ...([['regular', 'Regular'], ['medium', 'Medium'], ['semibold', 'Bold']] as const).map(([name, key]): RuleRow<M3Context> => ({ name: `font.weight.${name}`, type: 'fontWeight', rule: weightRule(key) })),
  ...LINE_HEIGHT_STEPS.map((size): RuleRow<M3Context> => ({ name: `line-height.${size}`, type: 'dimension', rule: lineHeightRule(TYPE_MAP.find(([s]) => s === size)![1]) })),
  ...SHADOW_MAP.map(([name, level]): RuleRow<M3Context> => ({ name, type: 'shadow', rule: shadowRule(level) })),
];

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

export interface M3Options {
  read: ExportReader;
  light: string;
  dark: string;
  label?: string;
  fontTheme?: string;
}

export interface M3Result {
  light: Record<string, any>;
  dark: Record<string, any>;
  rows: { light: ConvertedRow[]; dark: ConvertedRow[] };
  folders: { light: string; dark: string };
  /** Things worth a human look that do not stop the conversion (for example a light/dark pair that is not one theme). */
  warnings: string[];
}

/** Converts a scheme pair; `read(name)` returns parsed JSON of a file in the export. */
export function convertM3({ read, light, dark, label = 'Tenant', fontTheme = 'baseline' }: M3Options): M3Result {
  const shared = { shape: read('shared/shape.json'), typescale: read('shared/typescale.json'), shadows: read('shared/shadows.json') };
  const font = read(`${fontTheme}/font-theme.json`);
  const out: Record<string, { doc: Record<string, any>; rows: ConvertedRow[] }> = {};
  for (const [mode, folder] of [['light', light], ['dark', dark]] as const) {
    const ctx: M3Context = { mode, emitted: new Map(), folder, fontThemeFolder: fontTheme, schemes: read(`${folder}/m3.json`).Schemes, shared, fontTheme: font, canvas: '' };
    ctx.canvas = role(ctx, 'Surface');
    out[mode] = runRules(m3Rows, ctx, `${label} tenant, ${mode} mode. Canonical token names, opaque colours, px lengths. Generated from a Material Theme Builder export (${folder}/m3.json); see the mapping table.`);
  }
  return {
    light: out.light!.doc,
    dark: out.dark!.doc,
    rows: { light: out.light!.rows, dark: out.dark!.rows },
    folders: { light, dark },
    warnings: pairWarnings(read, light, dark),
  };
}

// ---------------------------------------------------------------------------
// The scheme folders of an export, and the checks that a pair is one theme
// ---------------------------------------------------------------------------

/** A scheme counts as a dark one when its surface is this dark (relative luminance); light ones sit near 0.9, dark ones near 0.01. */
const DARK_SURFACE = 0.2;

export type SchemeMode = 'light' | 'dark';

export interface SchemeSummary {
  folder: string;
  primary: string;
  onPrimary: string;
  surface: string;
  /** Light or dark, from the scheme's own surface colour: the folder name is not trusted. */
  mode: SchemeMode;
}

/** Which mode a surface colour belongs to. */
export const modeOfSurface = (surface: string): SchemeMode => (luminance(surface) < DARK_SURFACE ? 'dark' : 'light');

/** Every `<folder>/m3.json` of the export with its anchor colours and mode (needs a reader that can list files). */
export function listSchemes(read: ExportReader): SchemeSummary[] {
  const names = read.names?.() ?? [];
  const folders = names.map((n) => /^([^/]+)\/m3\.json$/.exec(n)?.[1]).filter((f): f is string => !!f).sort((a, b) => Number(a > b) - Number(a < b));
  return folders.map((folder) => {
    const schemes = read(`${folder}/m3.json`).Schemes;
    const colour = (name: string) => srgbHex(schemes?.[name]?.$value, `${folder} Schemes.${name}`);
    const surface = colour('Surface');
    return { folder, primary: colour('Primary'), onPrimary: colour('On-Primary'), surface, mode: modeOfSurface(surface) };
  });
}

/**
 * The folders to use as light and dark. A choice that exists in the export wins. Otherwise: among the schemes whose
 * surface really is of that mode, the one named `light` / `dark`, then Material Theme Builder's `<colour>-lt` /
 * `<colour>-dt`, then any other (high-contrast variants), each group alphabetical. A mode with no scheme gets none.
 */
export function defaultPair(schemes: SchemeSummary[], choice: { light?: string; dark?: string } = {}): { light?: string; dark?: string } {
  const pick = (mode: SchemeMode, wanted: string | undefined): string | undefined => {
    if (wanted && schemes.some((s) => s.folder === wanted)) return wanted;
    const suffix = mode === 'light' ? '-lt' : '-dt';
    const rank = (s: SchemeSummary) => {
      if (s.folder === mode) return 0;
      return s.folder.endsWith(suffix) ? 1 : 2;
    };
    return schemes.filter((s) => s.mode === mode).sort((x, y) => rank(x) - rank(y) || x.folder.localeCompare(y.folder))[0]?.folder;
  };
  return { light: pick('light', choice.light), dark: pick('dark', choice.dark) };
}

/** Hues further apart than this (degrees) are treated as different colours; chosen so a tonal shift within one seed stays well under it. */
const HUE_LIMIT = 60;
/** Colours this grey (HSV saturation) carry no usable hue. Pastel dark-mode primaries sit around 0.25-0.35. */
const MIN_SATURATION = 0.15;
/** How many alternative dark schemes are suggested. */
const MAX_SUGGESTIONS = 3;

export interface DarkSuggestion {
  folder: string;
  primary: string;
  /** Degrees between this scheme's primary hue and the light scheme's. */
  distance: number;
  /** `hue`: closest in hue to the light primary. `export`: one of this export's own plain dark schemes (`dark`, `dark-medium-contrast`, ...), offered only when no scheme matches the hue. */
  group: 'hue' | 'export';
}

export interface PairAdvice {
  warnings: string[];
  /** Dark schemes of the same export that fit the light one better: offered when the pair's hues differ or the dark choice is not a dark scheme. */
  suggestions: DarkSuggestion[];
}

/**
 * Checks that a light and a dark scheme are what they are called and belong together; warns, and recommends. Never blocks.
 *  - a "light" scheme whose surface is dark (or a "dark" one whose surface is light) is flagged: folder names can lie;
 *  - primaries of clearly different hues are probably not one theme (the dark folder of a custom-colour export is often
 *    still the stock Material scheme); the dark schemes of the same export closest in hue to the light primary are
 *    suggested, and so is exporting again with one seed colour.
 */
export function pairAdvice(read: ExportReader, light: string, dark: string): PairAdvice {
  const scheme = (folder: string) => read(`${folder}/m3.json`).Schemes;
  const colour = (folder: string, role: string) => srgbHex(scheme(folder)?.[role]?.$value, `${folder} Schemes.${role}`);
  const warnings: string[] = [];
  const [lightSurface, darkSurface] = [colour(light, 'Surface'), colour(dark, 'Surface')];
  if (modeOfSurface(lightSurface) === 'dark') warnings.push(`scheme "${light}" is chosen as the light scheme but its surface ${lightSurface} is dark.`);
  const darkIsLight = modeOfSurface(darkSurface) === 'light';
  if (darkIsLight) warnings.push(`scheme "${dark}" is chosen as the dark scheme but its surface ${darkSurface} is light.`);

  const [l, d] = [colour(light, 'Primary'), colour(dark, 'Primary')];
  const [hl, hd] = [hueSaturation(l), hueSaturation(d)];
  const hueApart = hl.saturation >= MIN_SATURATION && hd.saturation >= MIN_SATURATION ? hueDistance(hl.hue, hd.hue) : 0;
  const mismatch = hueApart > HUE_LIMIT;
  if (!mismatch && !darkIsLight) return { warnings, suggestions: [] };

  const darkSchemes = listSchemes(read).filter((s) => s.folder !== dark && s.mode === 'dark');
  const distanceTo = (primary: string) => (hl.saturation < MIN_SATURATION ? 0 : Math.round(hueDistance(hl.hue, hueSaturation(primary).hue)));
  const byHue: DarkSuggestion[] = hl.saturation < MIN_SATURATION ? [] : darkSchemes
    .filter((s) => hueSaturation(s.primary).saturation >= MIN_SATURATION)
    .map((s) => ({ folder: s.folder, primary: s.primary, distance: distanceTo(s.primary), group: 'hue' as const }))
    .filter((s) => s.distance <= HUE_LIMIT)
    .sort((a, b) => a.distance - b.distance || a.folder.localeCompare(b.folder))
    .slice(0, MAX_SUGGESTIONS);
  // Only when no scheme matches the hue: the export's own plain dark schemes (no colour name: `dark`, `dark-medium-contrast`, ...)
  // are then the one thing left to offer. With a hue match they only repeat the Dark scheme list.
  const own: DarkSuggestion[] = byHue.length ? [] : darkSchemes
    .filter((s) => !s.folder.endsWith('-dt'))
    .map((s) => ({ folder: s.folder, primary: s.primary, distance: distanceTo(s.primary), group: 'export' as const }))
    .sort((a, b) => a.folder.localeCompare(b.folder));
  const suggestions = [...byHue, ...own];
  const list = (items: DarkSuggestion[]) => items.map((s) => `${s.folder} (${s.primary})`).join(', ');
  const closest =
    (byHue.length ? ` Dark schemes in this export closest to ${l}: ${list(byHue)}.` : ' No other dark scheme in this export is close to it.') +
    (own.length ? ` This export's own dark schemes: ${list(own)}.` : '');
  if (mismatch) {
    warnings.push(
      `scheme "${light}" has primary ${l} and scheme "${dark}" has primary ${d}: their hues differ by ${Math.round(hueApart)}°, so they may not be one theme.${closest} For a dark mode that is really yours, export again from Material Theme Builder with the same seed colour for both.`,
    );
  } else {
    warnings.push(closest.trim());
  }
  return { warnings, suggestions };
}

export const pairWarnings = (read: ExportReader, light: string, dark: string): string[] => pairAdvice(read, light, dark).warnings;

/** Contrast of a scheme's primary text on its primary, as a quick brand-colour check. */
export const onPrimaryContrast = (s: SchemeSummary): number => contrast(s.onPrimary, s.primary);

// ---------------------------------------------------------------------------
// The mapping table (Markdown), one row per authored token
// ---------------------------------------------------------------------------

export function mappingTableM3({ rows, folders }: Pick<M3Result, 'rows' | 'folders'>, label = 'Tenant'): string {
  const byName = new Map(rows.light.map((r) => [r.name, { light: r, dark: rows.dark.find((d) => d.name === r.name)! }]));
  const cell = (r: ConvertedRow) => `\`${Array.isArray(r.value) ? r.value.join(', ') : r.value}\``;
  const lines = [
    `<!-- Generated by scripts/onboard/m3-to-canonical.mjs from the Material Theme Builder export (${folders.light} + ${folders.dark}). Do not edit by hand: change the mapping in the script and regenerate. -->`,
    `# ${label}: Material 3 to canonical token mapping`,
    '',
    `Every authored canonical token, its value in each mode and where it came from. **Origin**: \`zip\` = taken from the export (colour roles, shared shape, type scale, shadows, font theme); \`gate-adjusted\` = the preferred role failed the contrast gate, so the next role in the converter's list was used. Tokens not listed (status success and warning, spacing, sizes, stroke and focus widths, monospace, bold) come from the Default system the tenant extends.`,
    '',
    '| Canonical token | Light | Dark | Origin | Source |',
    '|---|---|---|---|---|',
  ];
  for (const [name, { light, dark }] of byName) {
    const origin = light.kind === dark.kind ? light.kind : `${light.kind} / ${dark.kind}`;
    const source = light.source === dark.source ? light.source : `light: ${light.source}<br>dark: ${dark.source}`;
    lines.push(`| \`${name}\` | ${cell(light)} | ${cell(dark)} | ${origin} | ${source} |`);
  }
  return `${lines.join('\n')}\n`;
}
