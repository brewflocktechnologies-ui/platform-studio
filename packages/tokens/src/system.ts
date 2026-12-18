/**
 * Design systems: the unit the platform compiles, stores and serves.
 *
 * A design system is a COMPLETE canonical token set for every colour mode, so
 * the runtime never layers anything: one attribute, `data-ds-system`, selects
 * it and `data-ds-mode` selects the mode. Presets (Default, Material 3,
 * Fluent 2) are design systems; so is every tenant's published version.
 *
 * Frozen output format (proposal 001 §2.3). Each version is three files:
 *   tokens.css     all modes, scoped [data-ds-system="<id>"][data-ds-mode="<mode>"].
 *                  An element with data-ds-system but no data-ds-mode follows the OS
 *                  (light, or dark under prefers-color-scheme: dark), so `system` mode
 *                  works without JavaScript. The `default` system's light block also
 *                  matches :root, so an unattributed page is still themed.
 *   tokens.json    { "<mode>": { "<canonical name>": "<value>" } }, canonical order
 *   manifest.json  DesignSystemManifest
 * stored at /ds/<id>/<version>/, with /ds/<id>/current.json → { "version": … }.
 * Token order follows the canonical schema, so output is byte-stable.
 *
 * Browser-safe: no Node imports here (the filesystem store is `@ds/tokens/store`).
 */
import type { CanonicalTokenMap, CanonicalTokenName, ColorMode } from './canonical';
import type { ContrastSummary } from './contrast';
import { assertValidSystemId } from './ids';

export const SYSTEM_ATTRIBUTE = 'data-ds-system';
export const MODE_ATTRIBUTE = 'data-ds-mode';

/** Where a resolved value came from, in precedence order (highest first). */
export type TokenOrigin = 'authored' | 'generated' | 'derived' | 'base';

/** How a `generated` token was produced, so regeneration is reproducible. */
export interface GeneratorProvenance {
  /** Generator rule id, e.g. `seed-role` or `dark-from-light`. */
  rule: string;
  /** The inputs the rule read (seed colours, source token, palette hue/chroma, tone). */
  inputs: Record<string, string | number>;
  /** `@material/material-color-utilities` spec version the HCT maths followed. */
  mcuSpecVersion: string;
}

export interface DesignSystemManifest {
  /** Lowercase, digits and dashes: safe as a path segment and an attribute value. */
  id: string;
  label: string;
  version: string;
  canonicalVersion: string;
  /** Preset whose values fill tokens the system does not author. Absent for presets. */
  extends?: string;
  modes: ColorMode[];
  /** Per mode, per token: where the value came from. */
  origins: Record<ColorMode, Record<CanonicalTokenName, TokenOrigin>>;
  /** Per mode, provenance of every `generated` token. Absent when nothing was generated. */
  generators?: Partial<Record<ColorMode, Partial<Record<CanonicalTokenName, GeneratorProvenance>>>>;
  /** Per mode, the WCAG contrast report at compile time (proposal 001 §2.3). */
  contrast?: Record<ColorMode, ContrastSummary>;
  /** Web fonts the system's font families use, for runtimes to load (`@font-face`). Absent when there are none. */
  fonts?: DesignSystemFont[];
}

/**
 * A web font of a design system (proposal 001 §3.4). Runtimes turn it into an
 * `@font-face` rule with `fontFaceRule`: the dashboard in its document, embeds
 * once in the host page's light DOM (`@font-face` does not apply inside shadow roots).
 */
export interface DesignSystemFont {
  /** Namespaced CSS family, `ds-<system id>-<name>`, so it never collides with a host page's fonts. */
  family: string;
  /** The WOFF2 file, relative to the CDN root: `/fonts/<system id>/<sha256>.woff2` (content-addressed, immutable). */
  src: string;
  /** `font-weight` descriptor: one weight (`400`) or a variable range (`100 900`). CSS default when absent. */
  weight?: string;
  /** `font-style` descriptor. CSS default (`normal`) when absent. */
  style?: 'normal' | 'italic';
  display: 'auto' | 'block' | 'swap' | 'fallback' | 'optional';
}

const FONT_DISPLAYS: readonly string[] = ['auto', 'block', 'swap', 'fallback', 'optional'];
const FONT_WEIGHT = /^(\d{1,4})(?: (\d{1,4}))?$/;
const FONT_KEYS = new Set(['family', 'src', 'weight', 'style', 'display']);

/**
 * Why `font` is not a valid web font of system `systemId`, or undefined. The family
 * and the file must belong to that system, so one system cannot load another's fonts.
 */
export function designSystemFontProblem(systemId: string, font: unknown): string | undefined {
  if (typeof font !== 'object' || font === null || Array.isArray(font)) return 'a font must be an object';
  const f = font as Record<string, unknown>;
  const extra = Object.keys(f).find((k) => !FONT_KEYS.has(k));
  if (extra) return `unknown font field "${extra}"`;
  const name = typeof f.family === 'string' && f.family.startsWith(`ds-${systemId}-`) ? f.family.slice(systemId.length + 4) : undefined;
  if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return `family must be "ds-${systemId}-<name>" (lowercase letters, digits and dashes)`;
  if (typeof f.src !== 'string' || f.src !== `/fonts/${systemId}/${/^\/fonts\/[^/]+\/([0-9a-f]{64})\.woff2$/.exec(f.src)?.[1]}.woff2`) {
    return `src must be "/fonts/${systemId}/<sha256>.woff2"`;
  }
  if (f.weight !== undefined) {
    const m = typeof f.weight === 'string' ? FONT_WEIGHT.exec(f.weight) : null;
    if (!m || [m[1], m[2]].some((w) => w !== undefined && (Number(w) < 1 || Number(w) > 1000))) return 'weight must be 1–1000, or a range "100 900"';
  }
  if (f.style !== undefined && f.style !== 'normal' && f.style !== 'italic') return 'style must be "normal" or "italic"';
  if (typeof f.display !== 'string' || !FONT_DISPLAYS.includes(f.display)) return `display must be one of ${FONT_DISPLAYS.join(', ')}`;
  return undefined;
}

/**
 * The `@font-face` rule for a font of system `systemId`. `cdnBase` is the CDN origin
 * (and optional path) the `src` is relative to, e.g. `https://cdn.example`; empty
 * for same-origin. Validates first, so a manifest from the network cannot inject CSS.
 */
export function fontFaceRule(systemId: string, font: DesignSystemFont, cdnBase = ''): string {
  assertValidSystemId(systemId);
  const problem = designSystemFontProblem(systemId, font);
  if (problem) throw new Error(`Invalid font: ${problem}`);
  if (!/^(?:https?:\/\/[^\s"'()\\;{}<>]+)?$/.test(cdnBase)) throw new Error(`Invalid CDN base "${cdnBase}"`);
  const descriptors = [
    `font-family:"${font.family}"`,
    `src:url("${cdnBase.replace(/\/$/, '')}${font.src}") format("woff2")`,
    ...(font.weight ? [`font-weight:${font.weight}`] : []),
    ...(font.style ? [`font-style:${font.style}`] : []),
    `font-display:${font.display}`,
  ];
  return `@font-face{${descriptors.join(';')}}`;
}

export interface DesignSystem {
  manifest: DesignSystemManifest;
  tokens: Record<ColorMode, CanonicalTokenMap>;
}

/** The three files of one design-system version. */
export interface DesignSystemArtifacts {
  'tokens.css': string;
  'tokens.json': string;
  'manifest.json': string;
}

export const artifactNames = ['tokens.css', 'tokens.json', 'manifest.json'] as const;
export type ArtifactName = (typeof artifactNames)[number];

/**
 * Storage for design-system drafts and immutable published versions.
 * The vendor (database, object storage, CDN) is deferred; Phase 0b ships a
 * filesystem implementation (`@ds/tokens/store`).
 */
export interface DesignSystemStore {
  saveDraft(id: string, artifacts: DesignSystemArtifacts): Promise<void>;
  getDraft(id: string): Promise<DesignSystemArtifacts | undefined>;
  /** Writes an immutable version. Throws if that version already exists. */
  publishVersion(id: string, version: string, artifacts: DesignSystemArtifacts): Promise<void>;
  getVersion(id: string, version: string): Promise<DesignSystemArtifacts | undefined>;
  listVersions(id: string): Promise<string[]>;
  /** Ids of the design systems that have a published `current` version, sorted. Drafts and non-system entries are not listed. */
  listSystems(): Promise<string[]>;
  /** The version `/ds/<id>/current.json` points at (short-TTL pointer; rollback moves it). */
  getCurrent(id: string): Promise<string | undefined>;
  setCurrent(id: string, version: string): Promise<void>;
  /**
   * Deletes a design system entirely: every published version, the `current` pointer and any draft. Idempotent
   * (nothing to delete is not an error). Published versions are otherwise immutable: this is the only way to remove one.
   */
  removeSystem(id: string): Promise<void>;
  /** Public URL of an artifact, e.g. `/ds/acme/2026.11.3/tokens.css`. */
  assetUrl(id: string, version: string, file: ArtifactName): string;
}

// The id and version rules live in ids.ts (self-contained, so plain Node can load them); re-exported here.
export { assertValidSystemId, assertValidVersion } from './ids';

/** `[data-ds-system="acme"][data-ds-mode="dark"]` */
export function systemSelector(id: string, mode: ColorMode): string {
  assertValidSystemId(id);
  return `[${SYSTEM_ATTRIBUTE}="${id}"][${MODE_ATTRIBUTE}="${mode}"]`;
}

/** `[data-ds-system="acme"]:not([data-ds-mode])`: a system whose mode follows the OS without JavaScript. */
export function systemWithoutModeSelector(id: string): string {
  assertValidSystemId(id);
  return `[${SYSTEM_ATTRIBUTE}="${id}"]:not([${MODE_ATTRIBUTE}])`;
}

/**
 * A tenant's extra design systems are named `<tenant>--<variant>`; its default system is the tenant id itself.
 * `--` cannot occur in a tenant id, so a variant id never collides with another tenant.
 */
export function variantSystemId(tenant: string, variant: string): string {
  return `${tenant}--${variant}`;
}

/** The tenant a system id belongs to (`github--high-contrast` -> `github`; `github` -> `github`). */
export function tenantOfSystemId(id: string): string {
  const at = id.indexOf('--');
  return at === -1 ? id : id.slice(0, at);
}

export function parseArtifacts(artifacts: DesignSystemArtifacts): DesignSystem {
  return {
    manifest: JSON.parse(artifacts['manifest.json']) as DesignSystemManifest,
    tokens: JSON.parse(artifacts['tokens.json']) as Record<ColorMode, CanonicalTokenMap>,
  };
}
