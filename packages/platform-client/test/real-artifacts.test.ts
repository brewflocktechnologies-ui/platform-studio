/**
 * The client's checks against what the platform really publishes: the compiled artifacts of the built-in Default
 * (`pnpm tokens` output) and of a tenant system compiled here with the emitter a Studio publish uses
 * (`@ds/tokens/compile`). A check that is stricter than the real format would reject real tenants; this fails
 * first, with the system and the reason.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { artifactsFor, assembleSystem, baseLayer, modeRecord } from '@brewflocktechnologies-ui/design-tokens/compile';
import { fetchCatalog } from '../src/catalog';
import { config, entry } from './helpers';

const dist = join(dirname(createRequire(import.meta.url).resolve('@brewflocktechnologies-ui/design-tokens/systems.json')), 'ds');
const ids = readdirSync(dist, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name);

const read = (id: string, file: string) => {
  const version = (JSON.parse(readFileSync(join(dist, id, 'current.json'), 'utf8')) as { version: string }).version;
  return { version, text: readFileSync(join(dist, id, version, file), 'utf8') };
};

/** A Studio-shaped tenant: `extends` Default, one authored brand colour per mode, compiled and emitted as a tenant publish does (no `:root`). */
async function compileTenant(id: string) {
  const base = findSystem('default') as DesignSystem;
  const brand = { light: '#1f883d', dark: '#2ea043' } as const;
  const layers = modeRecord((m) => ({ authored: { 'color.brand.background': brand[m] }, base: baseLayer(base, m) }));
  const system = assembleSystem({ id, label: 'GitHub', version: '1.0.0', extends: 'default' }, layers, { kind: 'extends', preset: 'default' });
  return { system, artifacts: await artifactsFor(system) };
}

describe('real compiled artifacts', () => {
  let tenant: Awaited<ReturnType<typeof compileTenant>>;
  beforeAll(async () => {
    tenant = await compileTenant('github');
  });

  it('there is exactly one built-in system to check: Default', () => {
    expect(existsSync(dist)).toBe(true);
    expect(ids).toEqual(['default']);
  });

  it('a compiled tenant has the real shape: its own blocks, the OS-dark @media wrapper, no :root', () => {
    const css = tenant.artifacts['tokens.css'];
    expect(css).toContain('[data-ds-system="github"][data-ds-mode="light"]');
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).not.toContain(':root');
  });

  it("a real compiled tenant loads through fetchCatalog with no warning (css, tokens and manifest pass the client's checks)", async () => {
    const list = { systems: [entry('github', { version: '1.0.0' })] };
    const send: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/api/design-systems')) return new Response(JSON.stringify(list));
      const match = /\/ds\/github\/[^/]+\/(manifest\.json|tokens\.json|tokens\.css)$/.exec(url);
      return match ? new Response(tenant.artifacts[match[1] as 'tokens.css']) : new Response('missing', { status: 404 });
    };
    const catalog = await fetchCatalog(config(), { fetch: send });
    expect(catalog.error).toBeUndefined();
    expect(catalog.warnings).toEqual([]);
    expect(catalog.systems.map((s) => s.id)).toEqual(['github']);
    expect(catalog.systems[0].system.manifest.extends).toBe('default');
  });

  it('refuses a tenant system that paints :root, as only the built-in Default does (it would restyle the whole page it is injected into)', async () => {
    const send: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/api/design-systems')) return new Response(JSON.stringify({ systems: [entry('default', { version: read('default', 'manifest.json').version })] }));
      const match = /\/ds\/default\/[^/]+\/(manifest\.json|tokens\.json|tokens\.css)$/.exec(url);
      return match ? new Response(read('default', match[1]).text) : new Response('missing', { status: 404 });
    };
    const catalog = await fetchCatalog(config(), { fetch: send });
    expect(catalog.systems).toEqual([]);
    expect(catalog.warnings).toEqual(['default: tokens.css selector ":root" is not scoped to default']);
  });
});
