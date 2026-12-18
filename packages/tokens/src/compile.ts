/**
 * `@ds/tokens/compile` (Node only): the one implementation that turns per-mode
 * token layers into a design system and emits its frozen-format artifacts.
 * Used by the static build (`scripts/build.ts`) and by `@ds/token-compiler`, so
 * presets compiled either way are byte-identical.
 */
import StyleDictionary from 'style-dictionary';
import type { DesignTokens } from 'style-dictionary/types';
import { canonicalTokenNames, canonicalVersion, colorModes, type CanonicalTokenMap, type CanonicalTokenName, type ColorMode } from './canonical';
import { evaluateContrast, summarizeContrast, type VendorTrust } from './contrast';
import { deriveMissing } from './derive';
import {
  systemSelector,
  systemWithoutModeSelector,
  type DesignSystem,
  type DesignSystemArtifacts,
  type DesignSystemFont,
  type DesignSystemManifest,
  type GeneratorProvenance,
  type TokenOrigin,
} from './system';
import { assertCompleteCanonical, assertPartialCanonical, canonicalToDtcg, orderCanonical } from './adapters/dtcg';

declare const baseLayerBrand: unique symbol;

/**
 * A preset's tokens prepared as the base of a system that extends it. Only `baseLayer()`
 * makes one, so a raw preset map (which would carry the preset's derived values into the
 * tenant) cannot be passed as `ModeLayers.base` by mistake: it does not type-check.
 */
export type BaseLayer = Partial<CanonicalTokenMap> & { readonly [baseLayerBrand]: true };

/** The value sources of one mode, highest precedence first: authored > generated > base > derived. */
export interface ModeLayers {
  authored: Record<string, string>;
  generated?: Record<string, string>;
  /** The `extends` preset for this mode, from `baseLayer(preset, mode)`. Presets have no base. */
  base?: BaseLayer;
}

export interface CompiledMode {
  tokens: CanonicalTokenMap;
  origins: Record<CanonicalTokenName, TokenOrigin>;
}

/**
 * The `base` layer a system extending `preset` gets for `mode`: the preset's values
 * except the ones the preset itself derived. Those are re-derived from the extending
 * system's own layers, so a tenant that authors only its brand also gets message
 * bubbles and gradients in its brand, not in the preset's. Values the preset authored
 * deliberately (even when equal to an alias) stay.
 */
export function baseLayer(preset: DesignSystem, mode: ColorMode): BaseLayer {
  const origins = preset.manifest.origins[mode];
  const tokens = preset.tokens[mode];
  return Object.fromEntries(canonicalTokenNames.filter((n) => origins?.[n] !== 'derived').map((n) => [n, tokens[n]])) as BaseLayer;
}

/** Canonical tokens no layer or derive rule can fill. */
export function missingTokens(layers: ModeLayers): CanonicalTokenName[] {
  const { tokens } = deriveMissing({ ...layers.base, ...layers.generated, ...layers.authored });
  return canonicalTokenNames.filter((n) => tokens[n] === undefined || tokens[n] === '');
}

/**
 * Resolves one mode. Derive rules only fill tokens that no layer provides, so
 * authoring one token never silently rewrites a value the base set deliberately
 * (e.g. Fluent's radius.surface). Throws if the result is not the complete contract.
 */
export function compileMode(layers: ModeLayers, label: string): CompiledMode {
  const { authored, generated = {}, base } = layers;
  assertPartialCanonical(authored, label);
  assertPartialCanonical(generated, label);
  const { tokens: merged, derived } = deriveMissing({ ...base, ...generated, ...authored });
  const tokens = orderCanonical(merged as Record<string, string>);
  assertCompleteCanonical(tokens, label);
  const derivedSet = new Set<string>(derived);
  const origin = (n: string): TokenOrigin => {
    if (n in authored) return 'authored';
    if (n in generated) return 'generated';
    return derivedSet.has(n) ? 'derived' : 'base';
  };
  const origins = Object.fromEntries(canonicalTokenNames.map((n) => [n, origin(n)])) as Record<CanonicalTokenName, TokenOrigin>;
  return { tokens, origins };
}

export interface SystemMeta {
  id: string;
  label: string;
  version: string;
  extends?: string;
  /** Provenance of generated tokens, per mode (omitted from the manifest when empty). */
  generators?: Partial<Record<ColorMode, Partial<Record<CanonicalTokenName, GeneratorProvenance>>>>;
  /** Web fonts the system uses (omitted from the manifest when empty; callers validate them). */
  fonts?: DesignSystemFont[];
}

/**
 * Privileges only repo-owned built-ins get. Tenant code paths never construct these:
 * `trust` lets vendor contrast exceptions apply, and `paintsRoot` makes the system's
 * light block also match `:root` (only the platform `default` does that).
 */
export interface TrustedEmit {
  trust?: VendorTrust;
  paintsRoot?: boolean;
}

/** The privileges of a built-in compiled from this repository's own sources (static build and its parity tests). */
export function builtInPrivileges(id: string, extendsPreset?: string): TrustedEmit {
  return extendsPreset
    ? { trust: { kind: 'extends', preset: extendsPreset } }
    : { trust: { kind: 'preset', preset: id }, paintsRoot: id === 'default' };
}

export const modeRecord = <T>(make: (mode: ColorMode) => T) =>
  Object.fromEntries(colorModes.map((m) => [m, make(m)])) as Record<ColorMode, T>;

/**
 * Compiles every colour mode into a complete design system. The manifest records
 * origins, generator provenance (when any) and the contrast report per mode,
 * evaluated with `trust` (tenant systems pass `extends` trust or none).
 */
export function assembleSystem(meta: SystemMeta, layers: Record<ColorMode, ModeLayers>, trust?: VendorTrust): DesignSystem {
  const byMode = modeRecord((m) => compileMode(layers[m], `${meta.id}.${m}`));
  const generators = meta.generators && Object.values(meta.generators).some((g) => g && Object.keys(g).length) ? meta.generators : undefined;
  const manifest: DesignSystemManifest = {
    id: meta.id,
    label: meta.label,
    version: meta.version,
    canonicalVersion,
    ...(meta.extends ? { extends: meta.extends } : {}),
    modes: [...colorModes],
    origins: modeRecord((m) => byMode[m].origins),
    ...(generators ? { generators } : {}),
    ...(meta.fonts?.length ? { fonts: meta.fonts } : {}),
  };
  const system: DesignSystem = { manifest, tokens: modeRecord((m) => byMode[m].tokens) };
  manifest.contrast = modeRecord((m) => summarizeContrast(evaluateContrast(system, m, trust)));
  return system;
}

// Canonical names map 1:1 to CSS vars: color.brand.background → --ds-color-brand-background
StyleDictionary.registerTransform({
  name: 'name/ds-canonical',
  type: 'name',
  transform: (token) => `ds-${token.path.join('-')}`,
});

/** Formats one mode as a CSS rule, in memory (Style Dictionary 5 `formatPlatform`, no temp files). */
async function formatCss(tokens: CanonicalTokenMap, selector: string): Promise<string> {
  const sd = new StyleDictionary({
    tokens: canonicalToDtcg(tokens, { descriptions: false }) as DesignTokens,
    usesDtcg: true,
    log: { verbosity: 'silent', warnings: 'disabled' },
    platforms: {
      css: {
        transforms: ['name/ds-canonical'],
        files: [{ destination: 'tokens.css', format: 'css/variables', options: { selector, outputReferences: false, showFileHeader: false } }],
      },
    },
  });
  const [file] = await sd.formatPlatform('css');
  return String(file.output);
}

/** The frozen-format files of one design-system version (see system.ts). */
export async function artifactsFor(system: DesignSystem, { paintsRoot = false }: Pick<TrustedEmit, 'paintsRoot'> = {}): Promise<DesignSystemArtifacts> {
  const { id } = system.manifest;
  const noMode = systemWithoutModeSelector(id);
  const { light, dark } = system.tokens;
  // Light also covers an element with no data-ds-mode (OS light, or no JS); the platform
  // default (trusted build only) also paints :root so an unattributed page is still themed.
  const lightSelector = [...(paintsRoot ? [':root'] : []), systemSelector(id, 'light'), noMode].join(', ');
  const css = [
    await formatCss(light, lightSelector),
    await formatCss(dark, systemSelector(id, 'dark')),
    `@media (prefers-color-scheme: dark) {\n${await formatCss(dark, noMode)}}\n`,
  ];
  return {
    'tokens.css': css.join('\n'),
    'tokens.json': `${JSON.stringify(system.tokens, null, 2)}\n`,
    'manifest.json': `${JSON.stringify(system.manifest, null, 2)}\n`,
  };
}
