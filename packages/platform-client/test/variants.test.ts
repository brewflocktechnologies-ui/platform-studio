import { describe, expect, it } from 'vitest';
import type { DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { catalogTenants, isStaleTheme, previewSystem, tenantSystems, tenantToolbar, createThemeMenuSync, lockThemeMenu, themeGlobalType, themeLocked, themeToolbarItems, variantLabel } from '../src/browser';
import { fetchCatalog, type PlatformSystem } from '../src/catalog';
import { config, entry, platform, tenantFiles } from './helpers';

describe('fetchCatalog: several systems per tenant and the `default` flag', () => {
  const variant = (tenant: string, name: string, over: Record<string, unknown> = {}) =>
    entry(`${tenant}--high-contrast`, { label: `${name} - High contrast`, default: false, tenant: { id: tenant, name, host: `${tenant}.localhost` }, ...over });
  const files = { github: tenantFiles('github'), 'github--high-contrast': tenantFiles('github--high-contrast'), brewflock: tenantFiles('brewflock') };
  const scoped = (systems: unknown[]) => fetchCatalog(config({ scope: 'tenant', tenant: 'github' }), { fetch: platform({ systems }, files).fetch });

  it('accepts `default` (boolean, optional) on systems, ignores any other type, and keeps variant labels', async () => {
    const stub = platform({ systems: [entry('github', { default: true, label: 'GitHub' }), variant('github', 'GitHub'), entry('brewflock', { default: 'yes' })] }, files);
    const catalog = await fetchCatalog(config(), { fetch: stub.fetch });
    const byId = Object.fromEntries(catalog.systems.map((s) => [s.id, s]));
    expect(byId.github.default).toBe(true);
    expect(byId['github--high-contrast'].default).toBe(false);
    expect(byId['github--high-contrast'].label).toBe('GitHub - High contrast');
    expect(byId['github--high-contrast'].tenant?.id).toBe('github');
    expect('default' in byId.brewflock).toBe(false);
    expect(byId.github.label).toBe('GITHUB');
  });

  it('works without the flag anywhere (older platforms)', async () => {
    const catalog = await fetchCatalog(config(), { fetch: platform({ systems: [entry('github')] }, files).fetch });
    expect(catalog.status).toBe('ok');
    expect('default' in catalog.systems[0]).toBe(false);
  });

  it("scope tenant includes ALL of the tenant's systems and selects its default one", async () => {
    const own = await scoped([variant('github', 'GITHUB'), entry('github', { default: true }), entry('brewflock', { default: true })]);
    expect(own.systems.map((s) => s.id)).toEqual(['github', 'github--high-contrast']);
    expect(own.defaultSystem).toBe('github');
    expect(own.css).not.toContain('brewflock');
  });

  it('prefers the flagged default over the id, falls back to the id, then to the first', async () => {
    expect((await scoped([entry('github', { default: false }), variant('github', 'GITHUB', { default: true })])).defaultSystem).toBe('github--high-contrast');
    expect((await scoped([variant('github', 'GITHUB', { default: undefined }), entry('github')])).defaultSystem).toBe('github');
    expect((await scoped([variant('github', 'GITHUB', { default: undefined })])).defaultSystem).toBe('github--high-contrast');
  });
});

describe('the Theme selector and menu helpers', () => {
  const base = findSystem('default') as DesignSystem;
  const make = (id: string, tenantId: string, name: string, over: Partial<PlatformSystem> = {}): PlatformSystem => ({
    id,
    label: id,
    version: '1.0.0',
    kind: 'tenant',
    tenant: { id: tenantId, name, host: `${tenantId}.localhost` },
    system: { ...base, manifest: { ...base.manifest, id } },
    ...over,
  });
  const github = make('github', 'github', 'GitHub');
  const highContrast = make('github--high-contrast', 'github', 'GitHub', { label: 'GitHub - High contrast', default: false });
  const brewflock = make('brewflock', 'brewflock', 'Brewflock Tech');
  const systems = [brewflock, github, highContrast];

  it("prefers the platform's `default` flag for a tenant's default system, over the id", () => {
    expect(catalogTenants({ systems: [{ ...github, default: false }, { ...highContrast, default: true }] })).toEqual([{ id: 'github', name: 'GitHub', system: 'github--high-contrast' }]);
    expect(catalogTenants({ systems })).toEqual([
      { id: 'brewflock', name: 'Brewflock Tech', system: 'brewflock' },
      { id: 'github', name: 'GitHub', system: 'github' },
    ]);
  });

  it("lists a tenant's systems, default first, and nothing for Platform or an unknown tenant", () => {
    expect(tenantSystems({ systems: [highContrast, github] }, 'github').map((s) => s.id)).toEqual(['github', 'github--high-contrast']);
    expect(tenantSystems({ systems }, 'brewflock').map((s) => s.id)).toEqual(['brewflock']);
    expect(tenantSystems({ systems }, 'platform')).toEqual([]);
  });

  it('labels a system without the tenant prefix, and the default one "Default"', () => {
    expect(variantLabel(highContrast, false)).toBe('High contrast');
    expect(variantLabel(github, true)).toBe('Default');
    expect(variantLabel({ ...highContrast, label: 'Something else' }, false)).toBe('Something else');
  });

  it("the Theme menu is the selected tenant's own: 'Default' and its other systems by variant label; only 'Default' for a tenant with one system, Platform and an unknown tenant", () => {
    expect(themeToolbarItems({ systems }, 'github')).toEqual([
      { value: 'default', title: 'Default' },
      { value: 'github--high-contrast', title: 'High contrast' },
    ]);
    // Another tenant's systems never appear under this one.
    for (const tenant of ['brewflock', 'default', 'ghost', undefined, 3]) expect(themeToolbarItems({ systems }, tenant), String(tenant)).toEqual([{ value: 'default', title: 'Default' }]);
    expect(themeToolbarItems({ systems: [brewflock, github] }, 'github')).toEqual([{ value: 'default', title: 'Default' }]);
    expect(tenantToolbar({ systems, scope: 'all' }).items.map((i) => i.value)).toEqual(['default', 'brewflock', 'github']);
  });

  it('the theme global type is always there (the trigger shows Default); the menu is locked when Default is the only choice', () => {
    expect(themeGlobalType({ systems }, 'github').theme.toolbar.items.map((i) => i.value)).toEqual(['default', 'github--high-contrast']);
    for (const tenant of ['brewflock', 'default', 'ghost']) expect(themeGlobalType({ systems }, tenant).theme.toolbar.items, tenant).toEqual([{ value: 'default', title: 'Default' }]);
    expect(themeLocked({ systems }, 'github')).toBe(false);
    for (const tenant of ['brewflock', 'default', 'ghost', undefined]) expect(themeLocked({ systems }, tenant), String(tenant)).toBe(true);
  });

  it('lockThemeMenu adds the theme to the story globals of every globals-updated event while locked, and only then', () => {
    const sent: unknown[][] = [];
    const channel = { emit: (...args: unknown[]) => void sent.push(args) };
    let locked = true;
    const undo = lockThemeMenu(channel, 'globalsUpdated', () => locked);

    channel.emit('globalsUpdated', { globals: { tenant: 'github' }, storyGlobals: {} }, 'extra');
    channel.emit('globalsUpdated', { globals: { tenant: 'github' } });
    channel.emit('otherEvent', { storyGlobals: {} });
    channel.emit('globalsUpdated');
    expect(sent).toEqual([
      ['globalsUpdated', { globals: { tenant: 'github' }, storyGlobals: { theme: 'default' } }, 'extra'],
      ['globalsUpdated', { globals: { tenant: 'github' }, storyGlobals: { theme: 'default' } }],
      ['otherEvent', { storyGlobals: {} }],
      ['globalsUpdated'],
    ]);

    // A story's own globals are kept; unlocking sends the event as it is.
    sent.length = 0;
    channel.emit('globalsUpdated', { storyGlobals: { viewport: 'phone' } });
    locked = false;
    channel.emit('globalsUpdated', { storyGlobals: {} });
    expect(sent).toEqual([
      ['globalsUpdated', { storyGlobals: { viewport: 'phone', theme: 'default' } }],
      ['globalsUpdated', { storyGlobals: {} }],
    ]);

    undo();
    locked = true;
    sent.length = 0;
    channel.emit('globalsUpdated', { storyGlobals: {} });
    expect(sent).toEqual([['globalsUpdated', { storyGlobals: {} }]]);
  });

  describe('createThemeMenuSync', () => {
    const events = { setGlobals: 'setGlobals', globalsUpdated: 'globalsUpdated', updateGlobals: 'updateGlobals' };
    /** Like Storybook's channel: an event goes to the manager (`sent`) first, then to the preview's own listeners. */
    function setup(initialTenant: unknown) {
      const sent: [string, any][] = [];
      const listeners = new Map<string, ((payload?: any) => void)[]>();
      const channel = {
        emit: (event: string, payload?: any) => {
          sent.push([event, payload]);
          for (const listener of listeners.get(event) ?? []) listener(payload);
        },
        on: (event: string, listener: (payload?: any) => void) => void listeners.set(event, [...(listeners.get(event) ?? []), listener]),
      };
      const sync = createThemeMenuSync({ catalog: { systems }, channel, events, initialTenant, globalTypesFor: (tenant) => ({ for: tenant }) });
      // What the preview sends after each globals change.
      const globalsChanged = (globals: Record<string, unknown>) => channel.emit('globalsUpdated', { globals, userGlobals: globals, storyGlobals: {} });
      const of = (name: string) => sent.filter(([e]) => e === name).map(([, p]) => p);
      return { sync, sent, of, channel, globalsChanged };
    }

    it('on a tenant change sends the matching menu (with the globals from before it) and the lock, once per change', () => {
      const { sync, sent, of, globalsChanged } = setup('default');
      globalsChanged({ tenant: 'default', theme: 'default' });
      sent.length = 0;
      globalsChanged({ tenant: 'github', theme: 'default' });
      // After the preview's own event; the menu goes with the previous globals, the new ones are sent again last.
      expect(sent.map(([e]) => e)).toEqual(['globalsUpdated', 'setGlobals', 'globalsUpdated']);
      expect(of('setGlobals')).toEqual([{ globals: { tenant: 'default', theme: 'default' }, globalTypes: { for: 'github' } }]);
      expect(of('globalsUpdated')[1].globals).toEqual({ tenant: 'github', theme: 'default' });
      // GitHub has a variant: the menu is open (not locked).
      expect(sync.isLocked()).toBe(false);
      expect(of('globalsUpdated')[1].storyGlobals).toEqual({});

      sent.length = 0;
      globalsChanged({ tenant: 'github', theme: 'github--high-contrast' });
      expect(of('setGlobals')).toEqual([]);
      expect(of('updateGlobals')).toEqual([]);

      sent.length = 0;
      globalsChanged({ tenant: 'brewflock', theme: 'github--high-contrast' });
      expect(sync.isLocked()).toBe(true);
      expect(of('setGlobals')).toHaveLength(1);
      // Locked: the theme is in the story globals; the stale Theme value is put back on Default, once.
      expect(of('globalsUpdated')[1].storyGlobals).toEqual({ theme: 'default' });
      expect(of('updateGlobals')).toEqual([{ globals: { theme: 'default' } }]);
    });

    it('sends nothing for the initial tenant: the starting menu already describes it', () => {
      const { of, globalsChanged } = setup('github');
      globalsChanged({ tenant: 'github', theme: 'default' });
      expect(of('setGlobals')).toEqual([]);
    });

    it('settles: the same globals reported again send nothing more (no loop with the manager)', () => {
      const { sent, of, globalsChanged } = setup('default');
      globalsChanged({ tenant: 'github', theme: 'default' });
      sent.length = 0;
      for (let i = 0; i < 3; i++) globalsChanged({ tenant: 'github', theme: 'default' });
      expect(of('setGlobals')).toEqual([]);
      expect(sent).toHaveLength(3);
    });

    it("settles on the chosen tenant with Storybook's manager, whether or not it has applied the change yet", () => {
      const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
      for (const applied of [false, true]) {
        const { channel, globalsChanged } = setup('default');
        // The manager: its user globals, and the updates it has received but not applied yet (React state).
        let manager: Record<string, unknown> = { tenant: 'default', theme: 'default' };
        let pending: Record<string, unknown>[] = [];
        const toPreview: Record<string, unknown>[] = [];
        const receive = (globals: Record<string, unknown>) => (applied ? (manager = globals) : pending.push(globals));
        const emit = channel.emit;
        channel.emit = (event: string, payload?: any) => {
          emit(event, payload);
          if (event === 'globalsUpdated' && payload?.userGlobals) receive(payload.userGlobals);
          if (event === 'setGlobals') {
            // Storybook's handler: take the globals sent, and re-apply its own user globals when they differ.
            const current = manager;
            receive(payload.globals);
            if (!same(payload.globals, current)) toPreview.push(current);
          }
        };
        globalsChanged({ tenant: 'default', theme: 'default' });
        // The visitor picks GitHub.
        globalsChanged({ tenant: 'github', theme: 'default' });
        let rounds = 0;
        for (; rounds < 10; rounds++) {
          if (pending.length) (manager = pending[pending.length - 1]), (pending = []);
          const next = toPreview.shift();
          if (!next) break;
          globalsChanged(next);
        }
        expect(rounds, `applied: ${applied}`).toBeLessThan(10);
        expect(manager.tenant, `applied: ${applied}`).toBe('github');
      }
    });

    it('is locked from the start for a tenant with only Default, and Platform', () => {
      expect(setup('brewflock').sync.isLocked()).toBe(true);
      expect(setup('default').sync.isLocked()).toBe(true);
      expect(setup('github').sync.isLocked()).toBe(false);
    });

    it("keeps locking the globals-updated events Storybook sends itself, while locked and only then", () => {
      const { channel, sent, globalsChanged } = setup('default');
      globalsChanged({ tenant: 'brewflock' });
      sent.length = 0;
      channel.emit('globalsUpdated', { storyGlobals: {} });
      expect(sent).toEqual([['globalsUpdated', { storyGlobals: { theme: 'default' } }]]);
      globalsChanged({ tenant: 'github' });
      sent.length = 0;
      channel.emit('globalsUpdated', { storyGlobals: {} });
      expect(sent).toEqual([['globalsUpdated', { storyGlobals: {} }]]);
    });
  });

  it('a Theme value is stale when it names a system the selected tenant does not have; Default and no value never are', () => {
    expect(isStaleTheme({ systems }, 'github', 'github--high-contrast')).toBe(false);
    expect(isStaleTheme({ systems }, 'brewflock', 'github--high-contrast')).toBe(true);
    expect(isStaleTheme({ systems }, 'default', 'github--high-contrast')).toBe(true);
    expect(isStaleTheme({ systems }, 'github', 'ghost')).toBe(true);
    for (const theme of [undefined, null, '', 'default']) expect(isStaleTheme({ systems }, 'brewflock', theme), String(theme)).toBe(false);
  });

  it("a preview uses the Theme value when it names a system of the selected tenant, else the tenant's default", () => {
    expect(previewSystem({ systems }, 'github', 'github--high-contrast')).toBe('github--high-contrast');
    expect(previewSystem({ systems }, 'github', undefined)).toBe('github');
    for (const theme of ['ghost', 'brewflock', 'default', '', 3, null]) expect(previewSystem({ systems }, 'github', theme), String(theme)).toBe('github');
    expect(previewSystem({ systems }, 'brewflock', 'github--high-contrast')).toBe('brewflock');
    expect(previewSystem({ systems }, 'default', 'github--high-contrast')).toBe('default');
    expect(previewSystem({ systems }, 'ghost', 'github--high-contrast')).toBe('default');
  });
});
