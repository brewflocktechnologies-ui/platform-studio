/**
 * Server-side helpers for server-rendered apps (Next.js dashboard), `@ds/engine/next`.
 * No React or Next imports: the root layout calls these with the request's
 * cookie and resolved tenant, so the first HTML response is already themed.
 *
 *   <html {...documentAttributes(id, modeFromCookie(cookie))} suppressHydrationWarning>
 *
 * `suppressHydrationWarning` is required: for `system`, `systemModeScript()` sets
 * data-ds-mode / color-scheme before React hydrates.
 */
import { MODE_ATTRIBUTE, SYSTEM_ATTRIBUTE, assertValidSystemId, assertValidVersion, type ColorMode, type ColorModePreference } from '@brewflocktechnologies-ui/design-tokens';
import { isColorModePreference } from '@brewflocktechnologies-ui/design-tokens/runtime';

/** Cookie holding the user's mode preference (light, dark or system). */
export const MODE_COOKIE = 'ds-mode';

export function modeFromCookie(value: string | undefined): ColorModePreference {
  return isColorModePreference(value) ? value : 'system';
}

const MODE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * `Set-Cookie` / `document.cookie` value persisting a mode preference for a year,
 * site-wide. Pass `secure: true` on https so the cookie is never sent in clear text.
 */
export function serializeModeCookie(mode: ColorModePreference, { secure = false }: { secure?: boolean } = {}): string {
  if (!isColorModePreference(mode)) throw new Error(`Invalid colour mode "${String(mode)}"`);
  return `${MODE_COOKIE}=${mode}; Path=/; Max-Age=${MODE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export interface DocumentDesignSystemProps {
  [SYSTEM_ATTRIBUTE]: string;
  [MODE_ATTRIBUTE]?: ColorMode;
  style?: { colorScheme: ColorMode };
}

/**
 * Props for <html>. An explicit mode is rendered by the server; `system` is left to
 * `systemModeScript()` (tokens.css also follows the OS for an element without a mode).
 */
export function documentAttributes(systemId: string, preference: ColorModePreference): DocumentDesignSystemProps {
  assertValidSystemId(systemId);
  return preference === 'system'
    ? { [SYSTEM_ATTRIBUTE]: systemId }
    : { [SYSTEM_ATTRIBUTE]: systemId, [MODE_ATTRIBUTE]: preference, style: { colorScheme: preference } };
}

/** Inline <head> script: resolves `system` before first paint when the server could not. */
export function systemModeScript(): string {
  return `(function(){var h=document.documentElement;if(h.hasAttribute('${MODE_ATTRIBUTE}'))return;var m=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';h.setAttribute('${MODE_ATTRIBUTE}',m);h.style.colorScheme=m;})();`;
}

/** URL of a published version's stylesheet, e.g. `https://cdn/ds/acme/2026.11.3/tokens.css`. */
export function tokensStylesheetHref(baseUrl: string, systemId: string, version: string): string {
  assertValidSystemId(systemId);
  assertValidVersion(version);
  return `${baseUrl.replace(/\/$/, '')}/${systemId}/${version}/tokens.css`;
}

/** Cookie holding the visitor's chosen design system (one of the tenant's systems). */
export const SYSTEM_COOKIE = 'ds-system';

/**
 * The design system the cookie names, only when it is one of `allowed` (the tenant's systems); otherwise `fallback`.
 * The cookie is visitor-controlled, so it never selects anything the server does not list.
 */
export function systemFromCookie(value: string | undefined, allowed: readonly string[], fallback: string): string {
  return value !== undefined && allowed.includes(value) ? value : fallback;
}

/** `Set-Cookie` / `document.cookie` value persisting a design-system choice for a year, site-wide (as the mode cookie). */
export function serializeSystemCookie(systemId: string, { secure = false }: { secure?: boolean } = {}): string {
  assertValidSystemId(systemId);
  return `${SYSTEM_COOKIE}=${systemId}; Path=/; Max-Age=${MODE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
}
