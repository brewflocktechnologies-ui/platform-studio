import { cssVarName, canonicalTokenNames, colorModes, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { resolvePlatformConfig, type PlatformConfig } from '../src/config';

export const TOKEN = 't'.repeat(40);
export const config = (over: Partial<PlatformConfig> = {}): PlatformConfig => ({ ...resolvePlatformConfig({ DS_CATALOG_TOKEN: TOKEN }), ...over });

/** A tenant system with a complete token map (the Default preset's values under the tenant's id). */
export function tenantFiles(id: string, version = '1.0.0', over: { fonts?: unknown[]; manifest?: Record<string, unknown>; css?: string; tokens?: unknown } = {}) {
  const base = findSystem('default') as DesignSystem;
  const manifest = { ...base.manifest, id, version, label: id, ...(over.fonts ? { fonts: over.fonts } : {}), ...over.manifest };
  const block = (mode: 'light' | 'dark') => `[data-ds-system="${id}"][data-ds-mode="${mode}"] {\n${canonicalTokenNames.map((n) => `  ${cssVarName(n)}: ${base.tokens[mode][n]};`).join('\n')}\n}`;
  // As the platform publishes it: both modes, the light block also for "no mode attribute", and the dark block again inside the OS-dark media query.
  const darkLines = canonicalTokenNames.map((n) => `  ${cssVarName(n)}: ${base.tokens.dark[n]};`).join('\n');
  const osDark = `@media (prefers-color-scheme: dark) {\n[data-ds-system="${id}"]:not([data-ds-mode]) {\n${darkLines}\n}\n}`;
  return {
    'manifest.json': JSON.stringify(manifest),
    'tokens.json': JSON.stringify(over.tokens ?? base.tokens),
    'tokens.css': over.css ?? `${colorModes.map(block).join('\n')}\n${osDark}\n`,
  };
}

export interface Stub {
  fetch: typeof fetch;
  calls: { url: string; auth: string | null; redirect: RequestRedirect | undefined }[];
}

/** A platform: the list answer, plus the files of each system by id. */
export function platform(list: unknown, files: Record<string, ReturnType<typeof tenantFiles>> = {}, opts: { status?: number } = {}): Stub {
  const calls: Stub['calls'] = [];
  const stub: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, auth: new Headers(init?.headers).get('authorization'), redirect: init?.redirect });
    if (url.endsWith('/api/design-systems')) {
      return opts.status ? new Response('x', { status: opts.status }) : new Response(typeof list === 'string' ? list : JSON.stringify(list));
    }
    const match = /\/ds\/([^/]+)\/([^/]+)\/(manifest\.json|tokens\.json|tokens\.css)$/.exec(url);
    const body = match && files[match[1]]?.[match[3] as 'manifest.json'];
    return body === undefined ? new Response('missing', { status: 404 }) : new Response(body);
  };
  return { fetch: stub, calls };
}

export const entry = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  label: id,
  version: '1.0.0',
  kind: 'tenant',
  tenant: { id, name: id.toUpperCase(), host: `${id}.localhost` },
  assets: {},
  ...over,
});
