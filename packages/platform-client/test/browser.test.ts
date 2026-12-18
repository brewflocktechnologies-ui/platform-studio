import { describe, expect, it, vi } from 'vitest';
import type { DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { catalogTenants, injectPlatformStyle, platformCss, selectedSystem, tenantOfCatalogSystem, tenantToolbar } from '../src/browser';
import type { PlatformSystem } from '../src/catalog';

const SHA = 'a'.repeat(64);
const base = findSystem('default') as DesignSystem;
const system = (id: string, fonts?: unknown[]): PlatformSystem => ({
  id,
  label: id,
  version: '1.0.0',
  kind: 'tenant',
  system: { ...base, manifest: { ...base.manifest, id, ...(fonts ? { fonts: fonts as never } : {}) } },
});
const font = (id: string, over: Record<string, unknown> = {}) => ({ family: `ds-${id}-mona-sans`, src: `/fonts/${id}/${SHA}.woff2`, weight: '400', display: 'swap', ...over });
const catalog = (systems: PlatformSystem[], css = '[data-ds-system="github"] { --ds-a: 1; }') => ({ systems, css, platformUrl: 'https://app.example.com' });

describe('platformCss', () => {
  it('is the tokens css alone for systems without fonts', () => {
    expect(platformCss(catalog([system('github')]))).toBe('[data-ds-system="github"] { --ds-a: 1; }');
  });

  it("adds each system's web fonts as @font-face rules with sources on the platform origin", () => {
    const css = platformCss(catalog([system('github', [font('github')]), system('brewflock', [font('brewflock', { weight: '100 900', style: 'italic' })])]));
    expect(css).toContain(`@font-face{font-family:"ds-github-mona-sans";src:url("https://app.example.com/fonts/github/${SHA}.woff2") format("woff2");font-weight:400;font-display:swap}`);
    expect(css).toContain('font-weight:100 900;font-style:italic');
    expect(css.startsWith('[data-ds-system="github"]')).toBe(true);
  });

  it('skips an invalid or foreign font with a warning and keeps the valid ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const css = platformCss(
        catalog([system('github', [font('github'), { ...font('github'), src: 'https://evil.example/x.woff2' }, font('someoneelse'), { family: 'x', src: 'y', display: 'swap' }])]),
      );
      expect(css.match(/@font-face/g)).toHaveLength(1);
      expect(css).not.toContain('evil.example');
      expect(warn).toHaveBeenCalledTimes(3);
      expect(String(warn.mock.calls[0][0])).toMatch(/skipped a font of "github": Invalid font/);
    } finally {
      warn.mockRestore();
    }
  });

  it('refuses a platform URL that could inject css', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(platformCss({ ...catalog([system('github', [font('github')])]), platformUrl: 'https://x.example");}body{display:none' })).not.toContain('display:none');
    } finally {
      warn.mockRestore();
    }
  });
});

/** The slice of a document that injectPlatformStyle uses. */
function fakeDocument() {
  const styles: { textContent: string | null; attrs: Record<string, string> }[] = [];
  return {
    styles,
    doc: {
      querySelector: (selector: string) => (selector === 'style[data-ds-platform]' ? (styles[0] ?? null) : null),
      createElement: () => {
        const el = {
          textContent: null as string | null,
          attrs: {} as Record<string, string>,
          setAttribute(name: string, value: string) {
            this.attrs[name] = value;
          },
        };
        return el;
      },
      head: { append: (node: never) => styles.push(node) },
    },
  };
}

describe('injectPlatformStyle', () => {
  it('adds one style element with the css as text', () => {
    const { doc, styles } = fakeDocument();
    injectPlatformStyle(catalog([system('github')]), doc as never);
    expect(styles).toHaveLength(1);
    expect(styles[0].attrs).toEqual({ 'data-ds-platform': '' });
    expect(styles[0].textContent).toBe('[data-ds-system="github"] { --ds-a: 1; }');
  });

  it('replaces the content instead of adding another element when called again', () => {
    const { doc, styles } = fakeDocument();
    injectPlatformStyle(catalog([system('github')]), doc as never);
    injectPlatformStyle(catalog([system('github'), system('brewflock')], '[data-ds-system="brewflock"] { --ds-a: 2; }'), doc as never);
    expect(styles).toHaveLength(1);
    expect(styles[0].textContent).toBe('[data-ds-system="brewflock"] { --ds-a: 2; }');
  });

  it('adds nothing for an empty catalogue', () => {
    const { doc, styles } = fakeDocument();
    injectPlatformStyle(catalog([], ''), doc as never);
    expect(styles).toHaveLength(0);
  });
});

describe('the Tenant menu: catalogTenants, tenantOfCatalogSystem, tenantToolbar and selectedSystem', () => {
  const brewflock = { ...system('brewflock'), tenant: { id: 'brewflock', name: 'Brewflock Tech', host: 'brewflock.localhost' } };
  const tenants = [brewflock, system('github')];
  const withTenant = (id: string, tenantId: string, name: string) => ({ ...system(id), tenant: { id: tenantId, name, host: `${tenantId}.localhost` } });

  it("is one menu: Platform first, then each published tenant by name (or label); a value is the tenant's system id, `default` for Platform", () => {
    expect(tenantToolbar({ systems: tenants, scope: 'all' })).toEqual({
      scoped: false,
      items: [
        { value: 'default', title: 'Platform' },
        { value: 'brewflock', title: 'Brewflock Tech' },
        { value: 'github', title: 'github' },
      ],
      initial: 'default',
    });
  });

  it('is just Platform when nothing is published', () => {
    expect(tenantToolbar({ systems: [], scope: 'all' }).items).toEqual([{ value: 'default', title: 'Platform' }]);
  });

  it('lists a published tenant once, however many systems it has; its default system is the one with the tenant id', () => {
    const systems = [withTenant('github--high-contrast', 'github', 'GitHub'), withTenant('github', 'github', 'GitHub')];
    expect(catalogTenants({ systems })).toEqual([{ id: 'github', name: 'GitHub', system: 'github' }]);
    // Without a system of that id, the first one is the tenant's default.
    expect(catalogTenants({ systems: [systems[0]] })).toEqual([{ id: 'github', name: 'GitHub', system: 'github--high-contrast' }]);
    expect(tenantToolbar({ systems, scope: 'all' }).items.map((i) => i.value)).toEqual(['default', 'github']);
  });

  it('offers only the published tenant in a tenant-scoped run, selected', () => {
    expect(tenantToolbar({ systems: [system('github')], scope: 'tenant', defaultSystem: 'github' })).toEqual({
      scoped: true,
      items: [{ value: 'github', title: 'github' }],
      initial: 'github',
    });
  });

  it('is not scoped when the scoped run found no tenant (Platform stays usable)', () => {
    expect(tenantToolbar({ systems: [], scope: 'tenant' })).toMatchObject({ scoped: false, initial: 'default' });
  });

  it("finds a system's tenant in the catalogue: Platform for the default, for unknown ids and for non-strings", () => {
    const systems = [brewflock, withTenant('github--high-contrast', 'github', 'GitHub')];
    expect(tenantOfCatalogSystem({ systems }, 'github--high-contrast')).toEqual({ id: 'github', name: 'GitHub', system: 'github--high-contrast' });
    expect(tenantOfCatalogSystem({ systems }, 'brewflock')).toMatchObject({ id: 'brewflock', name: 'Brewflock Tech' });
    for (const value of ['default', 'ghost', '', undefined, null, 3]) expect(tenantOfCatalogSystem({ systems }, value), String(value)).toMatchObject({ id: 'platform', name: 'Platform', system: 'default' });
  });

  it('selects a catalogue system, else the default: unknown ids, stale values and non-strings select Platform', () => {
    expect(selectedSystem({ systems: tenants }, 'github')).toBe('github');
    for (const value of ['default', 'acme', 'material3', 'published-github', '', undefined, null, 3, {}]) {
      expect(selectedSystem({ systems: tenants }, value), String(value)).toBe('default');
    }
  });
});
