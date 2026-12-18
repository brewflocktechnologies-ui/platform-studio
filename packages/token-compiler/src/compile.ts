/**
 * compileDesignSystem: tenant input → complete, gated design system in the frozen format.
 *
 *   limits + import (importers/) → sanitize + type check (values/sanitize.ts) → pins
 *   → generate (seed / cross-mode / brand-state) → layer: authored > generated > base > derived
 *   → completeness → assemble + emit (`@ds/tokens/compile`, the static build's own code)
 *   → contrast gate with suggestions and a joint fix plan (gate.ts)
 *
 * The publish gate passes only with no errors (steps 1–3) and no contrast failure (step 4).
 *
 * Two entry points share one pipeline:
 *   compileDesignSystem  tenant input: preset ids are reserved,
 *                        vendor exceptions apply only to unmodified `extends` values, no `:root`;
 *   compileBuiltIn       repo-owned sources only (the Default preset): built-in privileges,
 *                        byte-identical to the static build. Never route tenant input here.
 */
import {
  assertValidSystemId,
  assertValidVersion,
  colorModes,
  designSystemFontProblem,
  presetList,
  type CanonicalTokenName,
  type ColorMode,
  type ContrastResult,
  type DesignSystem,
  type DesignSystemArtifacts,
  type DesignSystemFont,
  type DesignSystemStore,
  type GeneratorProvenance,
  type TokenOrigin,
  type VendorTrust,
} from '@ds/tokens';
import { artifactsFor, assembleSystem, baseLayer, builtInPrivileges, missingTokens, modeRecord, type ModeLayers, type TrustedEmit } from '@ds/tokens/compile';
import { contrastGate, planFixes, type FixPlan, type Suggestion } from './gate';
import { generateBrandStates, generateFromSeed, generateModeFrom, type GeneratedMode } from './generate/generator';
import { mcuSpecVersion } from './generate/palette';
import { importSource, type ImportedMode, type ImportInput, type ImportResult, type Issue, type TokenMapping } from './importers';
import { checkDocuments } from './limits';
import { canonicalTypes, isObject } from './util';
import { sanitizeValue } from './values/sanitize';

/** Per mode, canonical name → value. */
export type ModeValues = Partial<Record<ColorMode, Partial<Record<string, string>>>>;

export interface CompileInput {
  id: string;
  label: string;
  version: string;
  /** Preset whose values fill what the source does not provide. */
  extends?: string;
  source: ImportInput;
  /** DTCG sources: `{ canonical name: source path }`. */
  mapping?: TokenMapping;
  /**
   * Values the tenant pinned (e.g. in the Studio), applied over the source. Pinned values are
   * authored, so regeneration never changes them; store them with each version and pass them
   * back on recompile.
   */
  pins?: ModeValues;
  /**
   * Web fonts the system's families use, recorded in the manifest for runtimes to load
   * (`@font-face`). Each must belong to this system: family `ds-<id>-<name>`, src
   * `/fonts/<id>/<sha256>.woff2` (see `designSystemFontProblem` in `@ds/tokens`).
   */
  fonts?: DesignSystemFont[];
  generate?: {
    /** Generate the dark colours dark does not author from their light values. Default: true (not for seeds). */
    darkFromLight?: boolean;
    /** Generate the light colours light does not author from their dark values. Default: true (not for seeds). */
    lightFromDark?: boolean;
  };
}

export interface CompileOptions {
  /** Presets that `extends` may name (e.g. the built-ins from `@ds/tokens/catalog`). */
  presets: readonly DesignSystem[];
}

export interface CompileReport {
  /** The publish gate: no errors and every contrast pair passes. */
  passed: boolean;
  errors: Issue[];
  warnings: Issue[];
  /** Source tokens with no canonical slot. */
  unmapped: string[];
  contrast: ContrastResult[];
  /** Per failing pair, the nearest passing tone (each on its own). */
  suggestions: Suggestion[];
  /** All suggestions planned jointly and re-gated; present when the contrast gate fails. */
  fix?: FixPlan;
  /** Per mode, how many tokens came from each origin. */
  provenance: Record<ColorMode, Record<TokenOrigin, number>>;
  mcuSpecVersion: string;
}

export interface CompileResult {
  /** Absent when the input cannot produce a complete system (invalid meta, missing tokens). */
  system?: DesignSystem;
  artifacts?: DesignSystemArtifacts;
  report: CompileReport;
}

type Values = Record<string, string>;

const MAX_LABEL = 80;
const MAX_FONTS = 8;
/** Colour and elevation vary by mode; everything else is shared between modes. */
const isModeDependent = (name: string) => ['color', 'shadow'].includes(canonicalTypes.get(name) ?? '');

/** Gate steps 1–2 for one mode's values: allow-list and type/unit check against the canonical type. */
function sanitizeMode(tokens: ImportedMode, mode: ColorMode, errors: Issue[]): Values {
  const values: Values = {};
  for (const [name, token] of Object.entries(tokens)) {
    const type = canonicalTypes.get(name);
    const issue = (reason: string) => errors.push({ token: name, value: String(token.value), mode, reason: `${reason} (from ${token.source})` });
    if (!type) issue('not a canonical token');
    else if (token.sourceType && token.sourceType !== type) issue(`source $type "${token.sourceType}" does not match canonical type "${type}"`);
    else {
      const sanitized = sanitizeValue(type, token.value);
      if (sanitized.ok) values[name] = sanitized.value;
      else issue(sanitized.reason);
    }
  }
  return values;
}

function sanitizeImport(imported: ImportResult, errors: Issue[]): Partial<Record<ColorMode, Values>> {
  const authored: Partial<Record<ColorMode, Values>> = {};
  for (const mode of colorModes) {
    const tokens = imported.modes[mode];
    if (tokens) authored[mode] = sanitizeMode(tokens, mode, errors);
  }
  // A single-mode source still authors the mode-independent tokens (type, spacing, radius…) of both modes.
  const present = colorModes.filter((m) => authored[m]);
  if (present.length === 1) {
    const shared = Object.fromEntries(Object.entries(authored[present[0]]!).filter(([n]) => !isModeDependent(n)));
    for (const mode of colorModes) authored[mode] ??= { ...shared };
  }
  return authored;
}

/** Pins go through the same sanitizer and override the source. */
function applyPins(pins: unknown, authored: Record<ColorMode, Values>, errors: Issue[]) {
  if (pins === undefined) return;
  if (!isObject(pins)) {
    errors.push({ token: 'pins', reason: 'pins must be an object of { mode: { token: value } }' });
    return;
  }
  for (const mode of Object.keys(pins)) {
    const values = pins[mode];
    if (!(colorModes as readonly string[]).includes(mode) || !isObject(values)) {
      errors.push({ token: 'pins', value: mode, reason: 'pins are keyed by colour mode, each an object of token values' });
      continue;
    }
    const asImported = Object.fromEntries(Object.entries(values).map(([n, v]) => [n, { value: v as string, source: 'pin' }]));
    Object.assign(authored[mode as ColorMode], sanitizeMode(asImported, mode as ColorMode, errors));
  }
}

const valuesOf = (layer: GeneratedMode): Values => Object.fromEntries(Object.entries(layer).map(([n, g]) => [n, g!.value]));
const other = (mode: ColorMode): ColorMode => (mode === 'dark' ? 'light' : 'dark');

/** Generates `mode`'s missing colours from the other mode, warning when that mixes authored and generated colours. */
function fillFromOtherMode(mode: ColorMode, authored: Record<ColorMode, Values>, layers: Record<ColorMode, GeneratedMode>, warnings: Issue[]): void {
  let from: Values;
  if (mode === 'light') from = authored.dark;
  else from = { ...valuesOf(layers.light), ...authored.light };
  const fromOther = generateModeFrom(mode, from);
  const filled = Object.keys(fromOther).filter((n) => !(n in authored[mode]) && isModeDependent(n));
  const authoredColours = Object.keys(authored[mode]).some(isModeDependent);
  if (filled.length && authoredColours) {
    warnings.push({ token: mode, mode, reason: `${filled.length} token(s) ${mode} does not author were generated from ${other(mode)} (mixed mode)` });
  }
  Object.assign(layers[mode], fromOther);
}

/** Generated layers per mode (never for authored tokens) and their provenance. */
function generate(
  input: CompileInput,
  authored: Record<ColorMode, Values>,
  base: Record<ColorMode, Values> | undefined,
  errors: Issue[],
  warnings: Issue[],
): Record<ColorMode, GeneratedMode> {
  const layers = modeRecord((): GeneratedMode => ({}));
  if (input.source?.format === 'seed') {
    const seeded = generateFromSeed(input.source.seed);
    errors.push(...seeded.errors);
    for (const mode of colorModes) Object.assign(layers[mode], seeded.modes[mode]);
  }
  const isSeed = input.source?.format === 'seed';
  const crossMode = { dark: input.generate?.darkFromLight ?? !isSeed, light: input.generate?.lightFromDark ?? !isSeed };
  // Light first from dark's AUTHORED values, then dark from light's authored and generated values.
  for (const mode of ['light', 'dark'] as const) {
    if (crossMode[mode]) fillFromOtherMode(mode, authored, layers, warnings);
    const fill = authored[mode]['color.brand.background'];
    const onBrand = authored[mode]['color.foreground.on-brand'] ?? layers[mode]['color.foreground.on-brand']?.value ?? base?.[mode]['color.foreground.on-brand'];
    if (fill && onBrand) Object.assign(layers[mode], generateBrandStates(fill, onBrand));
    for (const name of Object.keys(authored[mode])) delete layers[mode][name as CanonicalTokenName];
  }
  return layers;
}

function provenanceSummary(system: DesignSystem): CompileReport['provenance'] {
  return modeRecord((mode) => {
    const counts: Record<TokenOrigin, number> = { authored: 0, generated: 0, base: 0, derived: 0 };
    for (const origin of Object.values(system.manifest.origins[mode])) counts[origin]++;
    return counts;
  });
}

/**
 * Ids the static build owns: the presets. A `<tenant>--<variant>` id is an ordinary tenant system; which
 * tenant may publish which id is decided by the Studio, and it never gets preset privileges or `:root`.
 */
function isReservedId(id: string, presets: readonly DesignSystem[]): boolean {
  return presetList.some((p) => p.id === id) || presets.some((p) => p.manifest.id === id);
}

function validateMeta(input: CompileInput, presets: readonly DesignSystem[], trusted: boolean, errors: Issue[]): DesignSystem | undefined {
  const fail = (token: string, value: unknown, reason: string) => errors.push({ token, value: String(value), reason });
  for (const [token, check] of [['id', assertValidSystemId], ['version', assertValidVersion]] as const) {
    const value: unknown = input[token];
    try {
      if (typeof value !== 'string') throw new Error(`${token} must be a string`);
      check(value);
    } catch (err) {
      fail(token, value, (err as Error).message);
    }
  }
  if (!trusted && typeof input.id === 'string' && isReservedId(input.id, presets)) {
    fail('id', input.id, 'reserved: preset ids belong to the built-in catalog');
  }
  if (typeof input.label !== 'string' || input.label.length === 0 || input.label.length > MAX_LABEL || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(input.label)) {
    fail('label', input.label, `label must be 1–${MAX_LABEL} characters without control or formatting characters`);
  }
  if (input.fonts !== undefined) {
    if (!Array.isArray(input.fonts) || input.fonts.length > MAX_FONTS) fail('fonts', '', `fonts must be a list of at most ${MAX_FONTS}`);
    else if (typeof input.id === 'string') {
      input.fonts.forEach((font, i) => {
        const problem = designSystemFontProblem(input.id, font);
        if (problem) fail(`fonts[${i}]`, JSON.stringify(font), problem);
      });
    }
  }
  if (input.extends === undefined) return undefined;
  const preset = presets.find((p) => p.manifest.id === input.extends && !p.manifest.extends);
  if (!preset) fail('extends', input.extends, `no preset "${input.extends}"`);
  return preset;
}

async function compile(input: CompileInput, { presets }: CompileOptions, privileges: TrustedEmit | undefined): Promise<CompileResult> {
  const errors: Issue[] = [];
  const preset = validateMeta(input, presets, privileges !== undefined, errors);
  const metaValid = errors.length === 0;
  const pinLimit = checkDocuments([input.pins]);
  const imported = importSource(input.source, input.mapping);
  errors.push(...imported.errors, ...(pinLimit ? [{ ...pinLimit, token: 'pins' }] : []));
  const warnings = [...imported.warnings];

  const sanitized = sanitizeImport(imported, errors);
  const authored = modeRecord((m) => sanitized[m] ?? {});
  if (!pinLimit) applyPins(input.pins, authored, errors);
  const bases = preset ? modeRecord((m) => baseLayer(preset, m)) : undefined;
  const generated = generate(input, authored, bases as Record<ColorMode, Values> | undefined, errors, warnings);
  const layers = modeRecord(
    (m): ModeLayers => ({ authored: authored[m], generated: valuesOf(generated[m]), ...(bases ? { base: bases[m] } : {}) }),
  );
  const missing = colorModes.flatMap((mode) => missingTokens(layers[mode]).map((token) => ({ mode, token })));
  for (const { mode, token } of missing) {
    errors.push({ token, mode, reason: 'missing: not authored, generated, derivable or in the extends preset' });
  }

  const report: CompileReport = {
    passed: false,
    errors,
    warnings,
    unmapped: imported.unmapped,
    contrast: [],
    suggestions: [],
    provenance: modeRecord(() => ({ authored: 0, generated: 0, base: 0, derived: 0 })),
    mcuSpecVersion,
  };
  if (!metaValid || missing.length) return { report };

  // Tenant systems may only claim exceptions for unmodified values of the preset they extend.
  let trust: VendorTrust | undefined;
  if (privileges) trust = privileges.trust;
  else if (preset) trust = { kind: 'extends', preset: preset.manifest.id };
  const generators = modeRecord((m) =>
    Object.fromEntries(Object.entries(generated[m]).map(([n, g]) => [n, g!.provenance])) as Partial<Record<CanonicalTokenName, GeneratorProvenance>>,
  );
  const meta = {
    id: input.id,
    label: input.label,
    version: input.version,
    ...(preset ? { extends: preset.manifest.id } : {}),
    generators,
    ...(input.fonts?.length ? { fonts: input.fonts.map((f) => ({ ...f })) } : {}),
  };
  const system = assembleSystem(meta, layers, trust);
  const gate = contrastGate(system, trust);
  Object.assign(report, {
    passed: errors.length === 0 && gate.passed,
    contrast: gate.results,
    suggestions: gate.suggestions,
    ...(gate.passed ? {} : { fix: planFixes(system, trust) }),
    provenance: provenanceSummary(system),
  });
  return { system, artifacts: await artifactsFor(system, { paintsRoot: privileges?.paintsRoot }), report };
}

/** Compiles tenant input. Reserved ids are rejected; no built-in privileges apply. */
export function compileDesignSystem(input: CompileInput, options: CompileOptions): Promise<CompileResult> {
  return compile(input, options, undefined);
}

/**
 * Compiles a repo-owned built-in (preset or fixture tenant) with the static build's
 * privileges, so its output is byte-identical to `dist/ds`. For trusted sources only.
 */
export function compileBuiltIn(input: CompileInput, options: CompileOptions): Promise<CompileResult> {
  return compile(input, options, builtInPrivileges(input.id, input.extends));
}

/** Thrown by `publish` when the gate does not pass; carries the report. */
export class PublishBlockedError extends Error {
  constructor(readonly report: CompileReport) {
    const failures = report.contrast.filter((r) => !r.pass).length;
    super(`publish blocked: ${report.errors.length} error(s), ${failures} contrast failure(s)`);
    this.name = 'PublishBlockedError';
  }
}

/** A compile that passed the gate: it has a system and its artifacts. */
export type PublishedResult = CompileResult & Required<Pick<CompileResult, 'system' | 'artifacts'>>;

export interface PublishOptions extends CompileOptions {
  /**
   * Runs after the immutable version is written and before `current` points at it
   * (e.g. to record the version's input). If it throws, `current` is not moved and
   * the error propagates; the written version stays, unpublished.
   */
  beforeCurrent?: (result: PublishedResult) => Promise<void>;
}

/**
 * Compiles tenant input, and only if the gate passes publishes the version and points
 * `current` at it. It never accepts a precompiled result, so a forged report cannot publish.
 */
export async function publish(store: DesignSystemStore, input: CompileInput, options: PublishOptions): Promise<PublishedResult> {
  const result = await compileDesignSystem(input, options);
  const { system, artifacts, report } = result;
  if (!report.passed || !system || !artifacts) throw new PublishBlockedError(report);
  const published: PublishedResult = { ...result, system, artifacts };
  await store.publishVersion(system.manifest.id, system.manifest.version, artifacts);
  await options.beforeCurrent?.(published);
  await store.setCurrent(system.manifest.id, system.manifest.version);
  return published;
}
