/**
 * Loads the tenant design systems published on the platform.
 *
 *   GET <platform>/api/design-systems   (Bearer DS_CATALOG_TOKEN)   the list: who is published at which version
 *   GET <platform>/ds/<id>/<version>/{manifest,tokens}.json, tokens.css   the public files of each tenant system
 *
 * Everything the platform returns is untrusted input to a dev server and is checked: the list is size-capped
 * and validated, artifact URLs are BUILT HERE from the id and version (the list's own `assets` are ignored, so
 * a hostile response cannot point the client elsewhere), the token never follows a redirect, every manifest
 * must describe exactly the id and version it was requested as, the token maps must match its manifest, bodies are
 * read with a size cap (a stream is cut off at it), and the CSS
 * must contain only `[data-ds-system="<id>"]` custom-property blocks. A system that fails is skipped with a
 * warning; a failure of the whole load is a catalogue with `status: 'error'`. This module never throws.
 *
 * Plain Node loads this file as is (a Vite config imports it): relative imports carry their `.ts` extension, and
 * the only runtime imports from @ds/tokens are its two self-contained modules (`ids`, `canonical`).
 */
import { colorModes } from '@brewflocktechnologies-ui/design-tokens/canonical';
import { assertValidSystemId, assertValidVersion } from '@brewflocktechnologies-ui/design-tokens/ids';
import type { DesignSystem, DesignSystemManifest } from '@brewflocktechnologies-ui/design-tokens';
import type { PlatformConfig, PlatformScope } from './config.ts';

export type CatalogKind = 'preset' | 'fixture' | 'tenant' | 'other';
export type CatalogStatus = 'ok' | 'disabled' | 'error';

/** One tenant system, ready for `DesignSystemProvider`'s `systems`. */
export interface PlatformSystem {
  id: string;
  label: string;
  version: string;
  kind: CatalogKind;
  tenant?: { id: string; name: string; host: string };
  /** True for a tenant's default system (the platform says so; absent when it did not, then the id decides). */
  default?: boolean;
  system: DesignSystem;
}

/** What `virtual:ds-platform-catalog` exports. JSON-serialisable. */
export interface PlatformCatalog {
  status: CatalogStatus;
  /** Why the catalogue is empty or stale (status `error`), or why it is off (status `disabled`). */
  error?: string;
  /** Systems skipped because their files failed validation. */
  warnings: string[];
  platformUrl: string;
  /** `tenant` when the run is limited to one tenant (the fixed theme and tenant pickers should be hidden). */
  scope: PlatformScope;
  /** Tenant systems, sorted by id. */
  systems: PlatformSystem[];
  /** Every system's `tokens.css`. Add web fonts and inject into a page with `@ds/platform-client/browser`. */
  css: string;
  /** Selected by default in `scope: tenant`: that tenant's default system. */
  defaultSystem?: string;
  fetchedAt: string;
  /** True when this is the last good catalogue, kept because the platform could not be reached just now. */
  stale?: boolean;
}

export interface FetchCatalogOptions {
  fetch?: typeof fetch;
  now?: () => Date;
}

const MAX_LIST_BYTES = 1024 * 1024;
const MAX_FILE_BYTES = 512 * 1024;
const CONCURRENCY = 6;
const KINDS: ReadonlySet<string> = new Set(['preset', 'fixture', 'tenant', 'other']);

export function emptyCatalog(
  status: CatalogStatus,
  platformUrl: string,
  error?: string,
  { scope = 'all', now = () => new Date() }: { scope?: PlatformScope; now?: () => Date } = {},
): PlatformCatalog {
  return { status, ...(error ? { error } : {}), warnings: [], platformUrl, scope, systems: [], css: '', fetchedAt: now().toISOString() };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

class LoadError extends Error {}

async function readText(url: string, init: RequestInit, timeoutMs: number, maxBytes: number, send: typeof fetch): Promise<string> {
  let response: Response;
  try {
    response = await send(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    const reason = error instanceof Error ? error.message : String(error);
    throw new LoadError(timedOut ? `timed out after ${timeoutMs} ms` : `could not connect (${reason})`);
  }
  if (!response.ok) throw new LoadError(`HTTP ${response.status}`);
  return readBounded(response, maxBytes);
}

/** The body as text, never holding more than `maxBytes` of it: a declared length is checked first, a stream is cut off at the cap. */
async function readBounded(response: Response, maxBytes: number): Promise<string> {
  const tooLarge = () => new LoadError(`response is larger than ${maxBytes} bytes`);
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw tooLarge();
  }
  if (!response.body) {
    const text = await response.text();
    if (text.length > maxBytes) throw tooLarge();
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new LoadError(`${what} is not valid JSON`);
  }
}

interface ListEntry {
  id: string;
  label: string;
  version: string;
  kind: CatalogKind;
  tenant?: { id: string; name: string; host: string };
  /** The platform's additive `default` flag; anything but a boolean is ignored. */
  default?: boolean;
}

/** The tenant's default system among its systems: the one flagged `default`, else the one whose id is the tenant's, else the first. */
export function pickDefaultSystem<T extends { id: string; default?: boolean; tenant?: { id: string } }>(systems: readonly T[], tenantId?: string): T | undefined {
  return systems.find((s) => s.default === true) ?? systems.find((s) => s.id === (tenantId ?? s.tenant?.id)) ?? systems[0];
}

function readList(text: string): ListEntry[] {
  const body = parseJson(text, 'the catalogue');
  if (!isRecord(body) || !Array.isArray(body.systems)) throw new LoadError('the catalogue has no "systems" list');
  const entries: ListEntry[] = [];
  for (const raw of body.systems) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.version !== 'string' || typeof raw.kind !== 'string' || !KINDS.has(raw.kind)) continue;
    try {
      assertValidSystemId(raw.id);
      assertValidVersion(raw.version);
    } catch {
      continue;
    }
    const tenant = isRecord(raw.tenant) && typeof raw.tenant.id === 'string' && typeof raw.tenant.name === 'string' && typeof raw.tenant.host === 'string' ? { id: raw.tenant.id, name: raw.tenant.name, host: raw.tenant.host } : undefined;
    entries.push({ id: raw.id, label: typeof raw.label === 'string' ? raw.label : raw.id, version: raw.version, kind: raw.kind as CatalogKind, ...(tenant ? { tenant } : {}), ...(typeof raw.default === 'boolean' ? { default: raw.default } : {}) });
  }
  return entries;
}

/**
 * The one at-rule a published tokens.css contains: its OS-following block (`[data-ds-system="x"]:not([data-ds-mode])`)
 * sits inside `@media (prefers-color-scheme: dark)`, so a system without a mode attribute follows the OS.
 */
const OS_DARK_WRAPPER = /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{/gi;

/** Why `css` is not a plain tokens.css of system `id`, or undefined when it is. */
export function cssProblem(css: string, id: string): string | undefined {
  if (css.trim().length === 0) return 'tokens.css is empty';
  // Take the wrapper out (counting it, since its closing brace stays), then nothing else may be an at-rule.
  const wrappers = css.match(OS_DARK_WRAPPER)?.length ?? 0;
  const plain = css.replace(OS_DARK_WRAPPER, '');
  if (/[<\\]|@|url\s*\(|expression\s*\(/i.test(plain)) return 'tokens.css contains something other than custom-property blocks';
  const selectorOf = (chunk: string) => chunk.slice(chunk.lastIndexOf('}') + 1);
  const chunks = plain.split('{');
  const closing = plain.split('}').length - 1;
  if (chunks.length - 1 + wrappers !== closing) return 'tokens.css has unbalanced braces';
  for (const chunk of chunks.slice(0, -1)) {
    const selector = selectorOf(chunk).trim();
    if (!selector) return 'tokens.css has an empty selector';
    for (const part of selector.split(',')) {
      if (!part.trim().startsWith(`[data-ds-system="${id}"]`)) return `tokens.css selector "${part.trim()}" is not scoped to ${id}`;
    }
  }
  return undefined;
}

/** The tokens every page needs to look right at all; a system without them is not a design system. */
const ESSENTIAL_TOKENS = ['color.brand.background', 'color.surface.canvas', 'color.foreground.1'];
const MAX_TOKEN_VALUE = 512;

/**
 * Why `tokens` is not a complete, consistent token map for both modes, or undefined. Complete means: the very tokens
 * the manifest lists for that mode (`manifest.origins`), no more and no fewer, each a string. It does not mean "every
 * token this checkout's canonical contract has": a system published before a canonical minor lacks the newer tokens
 * until it is recompiled, and the platform serves it fine, so the lab must show it too.
 */
function tokensProblem(tokens: unknown, manifest: DesignSystemManifest): string | undefined {
  if (!isRecord(tokens)) return 'tokens.json is not an object';
  const origins: Record<string, unknown> = isRecord(manifest.origins) ? manifest.origins : {};
  for (const mode of colorModes) {
    const map = tokens[mode];
    if (!isRecord(map)) return `tokens.json has no ${mode} tokens`;
    const listed = origins[mode];
    if (!isRecord(listed)) return `manifest.json lists no ${mode} tokens`;
    const bad = Object.entries(map).find(([, value]) => typeof value !== 'string' || value.length === 0 || value.length > MAX_TOKEN_VALUE);
    if (bad) return `tokens.json ${mode} has an unusable value for "${bad[0]}"`;
    const missing = Object.keys(listed).find((name) => !(name in map));
    if (missing) return `tokens.json ${mode} is missing "${missing}"`;
    const extra = Object.keys(map).find((name) => !(name in listed));
    if (extra) return `tokens.json ${mode} has "${extra}", which the manifest does not list`;
    const essential = ESSENTIAL_TOKENS.find((name) => !(name in map));
    if (essential) return `tokens.json ${mode} has no "${essential}"`;
  }
  return undefined;
}

async function loadSystem(entry: ListEntry, config: PlatformConfig, send: typeof fetch): Promise<{ system: PlatformSystem; css: string }> {
  const base = `${config.platformUrl}/ds/${entry.id}/${entry.version}`;
  const get = (file: string) => readText(`${base}/${file}`, { redirect: 'error' }, config.timeoutMs, MAX_FILE_BYTES, send);
  const [manifestText, tokensText, cssText] = await Promise.all([get('manifest.json'), get('tokens.json'), get('tokens.css')]);

  const manifest = parseJson(manifestText, 'manifest.json') as DesignSystemManifest;
  if (!isRecord(manifest) || manifest.id !== entry.id || manifest.version !== entry.version) {
    throw new LoadError(`manifest.json does not describe ${entry.id}@${entry.version}`);
  }
  const tokens = parseJson(tokensText, 'tokens.json');
  const problem = tokensProblem(tokens, manifest) ?? cssProblem(cssText, entry.id);
  if (problem) throw new LoadError(problem);

  // A tenant's default system is labelled with the tenant's name; a variant keeps its own "<Tenant> - <Variant>" label.
  let label = entry.label;
  if (entry.tenant && !entry.label.startsWith(`${entry.tenant.name} - `)) label = entry.tenant.name;
  return {
    system: { id: entry.id, label, version: entry.version, kind: entry.kind, ...(entry.tenant ? { tenant: entry.tenant } : {}), ...(entry.default !== undefined ? { default: entry.default } : {}), system: { manifest, tokens: tokens as DesignSystem['tokens'] } },
    css: cssText.trim(),
  };
}

async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += size) results.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return results;
}

/** Loads the tenant systems the config asks for. Never throws: failures are in `status` and `error`. */
export async function fetchCatalog(config: PlatformConfig, { fetch: send = fetch, now = () => new Date() }: FetchCatalogOptions = {}): Promise<PlatformCatalog> {
  if (!config.token) return emptyCatalog('disabled', config.platformUrl, 'DS_CATALOG_TOKEN is not set, so platform tenants are not loaded', { scope: config.scope, now });
  try {
    const listText = await readText(`${config.platformUrl}/api/design-systems`, { headers: { Authorization: `Bearer ${config.token}` }, redirect: 'error' }, config.timeoutMs, MAX_LIST_BYTES, send).catch((error: unknown) => {
      if (error instanceof LoadError && error.message === 'HTTP 404') throw new LoadError('the platform has no catalogue (is DS_CATALOG_TOKEN set on the dashboard too?)');
      if (error instanceof LoadError && error.message === 'HTTP 401') throw new LoadError('the platform rejected DS_CATALOG_TOKEN');
      throw error;
    });
    const wanted = readList(listText).filter((e) => e.kind === 'tenant' && (config.scope === 'all' || e.tenant?.id === config.tenant));
    if (config.scope === 'tenant' && wanted.length === 0) throw new LoadError(`tenant "${config.tenant}" has no published design system on the platform`);

    const warnings: string[] = [];
    const loaded = await inBatches(wanted, CONCURRENCY, (entry) =>
      loadSystem(entry, config, send).catch((error: unknown) => {
        warnings.push(`${entry.id}: ${error instanceof Error ? error.message : String(error)}`);
        return undefined;
      }),
    );
    const ok = loaded.filter((l): l is NonNullable<typeof l> => l !== undefined).sort((a, b) => a.system.id.localeCompare(b.system.id));
    warnings.sort((a, b) => Number(a > b) - Number(a < b));
    return {
      status: 'ok',
      warnings,
      platformUrl: config.platformUrl,
      scope: config.scope,
      systems: ok.map((l) => l.system),
      css: ok.map((l) => l.css).join('\n'),
      ...(config.scope === 'tenant' && ok[0] ? { defaultSystem: pickDefaultSystem(ok.map((l) => l.system), config.tenant)!.id } : {}),
      fetchedAt: now().toISOString(),
    };
  } catch (error) {
    return emptyCatalog('error', config.platformUrl, error instanceof Error ? error.message : String(error), { scope: config.scope, now });
  }
}
