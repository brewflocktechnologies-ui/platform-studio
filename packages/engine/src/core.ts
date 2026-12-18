/**
 * Token engine core: framework-free, safe on the server, in React, Lit or plain JS.
 *
 * A design system is data (`DesignSystem` from @ds/tokens) with an open string
 * id; the engine resolves a mode, writes `data-ds-system` / `data-ds-mode` and
 * `color-scheme`, and can optionally write tokens inline (local previews, or
 * when the system's tokens.css is not on the page).
 */
import {
  MODE_ATTRIBUTE,
  SYSTEM_ATTRIBUTE,
  canonicalTokenNames,
  colorModePreferences,
  cssVarName,
  type CanonicalTokenMap,
  type ColorMode,
  type ColorModePreference,
  type DesignSystem,
  type TokenOrigin,
} from '@brewflocktechnologies-ui/design-tokens';

export interface ResolvedTokenRow {
  name: string;
  cssVar: string;
  value: string;
  origin: TokenOrigin;
}

export function resolveTokens(system: DesignSystem, mode: ColorMode): CanonicalTokenMap {
  const tokens = system.tokens[mode];
  if (!tokens) throw new Error(`Design system "${system.manifest.id}" has no "${mode}" mode`);
  return tokens;
}

/** Rows for the Token Inspector, in canonical schema order, with provenance. */
export function resolveTokensDetailed(system: DesignSystem, mode: ColorMode): ResolvedTokenRow[] {
  const tokens = resolveTokens(system, mode);
  const origins = system.manifest.origins[mode];
  return canonicalTokenNames.map((name) => ({ name, cssVar: cssVarName(name), value: tokens[name], origin: origins[name] }));
}

/** Canonical map → `{ '--ds-color-brand-background': '#0f6cbd', ... }` */
export function toCssVariables(tokens: Partial<CanonicalTokenMap>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(tokens)) {
    if (value !== undefined) out[cssVarName(name)] = value;
  }
  return out;
}

/** Writes canonical tokens onto an element's inline style. No reload needed. */
export function applyTokens(target: HTMLElement, tokens: Partial<CanonicalTokenMap>): void {
  for (const [prop, value] of Object.entries(toCssVariables(tokens))) target.style.setProperty(prop, value);
}

/** Selects a design system and mode on an element; its tokens.css (or inline tokens) does the rest. */
export function applySelection(target: HTMLElement, systemId: string, mode: ColorMode): void {
  target.setAttribute(SYSTEM_ATTRIBUTE, systemId);
  target.setAttribute(MODE_ATTRIBUTE, mode);
  // Native controls, scrollbars and the default canvas follow the mode too.
  target.style.colorScheme = mode;
}

export const DARK_QUERY = '(prefers-color-scheme: dark)';

export function getSystemMode(): ColorMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

/** Calls back whenever the OS colour scheme changes. Returns an unsubscribe function. */
export function watchSystemMode(onChange: (mode: ColorMode) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mql = window.matchMedia(DARK_QUERY);
  const listener = () => onChange(mql.matches ? 'dark' : 'light');
  mql.addEventListener('change', listener);
  return () => mql.removeEventListener('change', listener);
}

export function resolveMode(preference: ColorModePreference, systemMode: ColorMode): ColorMode {
  return preference === 'system' ? systemMode : preference;
}

export function isColorModePreference(value: unknown): value is ColorModePreference {
  return colorModePreferences.includes(value as ColorModePreference);
}

export interface StoredSelection {
  system?: string;
  mode?: ColorModePreference;
}

/** Reads `{ system, mode }` from localStorage, dropping anything unknown. */
export function readSelection(storageKey: string, isKnownSystem: (id: string) => boolean): StoredSelection {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}') as Record<string, unknown>;
    return {
      system: typeof parsed.system === 'string' && isKnownSystem(parsed.system) ? parsed.system : undefined,
      mode: isColorModePreference(parsed.mode) ? parsed.mode : undefined,
    };
  } catch {
    return {};
  }
}

export function writeSelection(storageKey: string, selection: Required<StoredSelection>): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(selection));
  } catch {
    /* storage unavailable: the selection just isn't remembered */
  }
}
