/**
 * Browser side of the platform catalogue: what a page (the lab, Storybook's preview) does with the
 * `virtual:ds-platform-catalog` module. Bundled by Vite for the browser; do not import the package root
 * from browser code (it reads files).
 */
import { fontFaceRule } from '@brewflocktechnologies-ui/design-tokens';
import { pickDefaultSystem, type PlatformCatalog, type PlatformSystem } from './catalog.ts';

const STYLE_ATTRIBUTE = 'data-ds-platform';

/**
 * Everything a page needs besides the data attributes: each system's tokens.css, then its web-font
 * `@font-face` rules with absolute sources on the platform's origin (the page is on another origin).
 * The rules come from the platform's own `fontFaceRule`, which validates each font; one that fails is
 * skipped with a warning, never fatal.
 */
export function platformCss(catalog: Pick<PlatformCatalog, 'systems' | 'css' | 'platformUrl'>): string {
  const fonts = catalog.systems.flatMap(({ id, system }) =>
    (system.manifest.fonts ?? []).flatMap((font) => {
      try {
        return [fontFaceRule(id, font, catalog.platformUrl)];
      } catch (error) {
        console.warn(`[platform-catalog] skipped a font of "${id}": ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    }),
  );
  return [catalog.css, ...fonts].filter(Boolean).join('\n');
}

/** The minimal slice of `Document` used here (so it can be tested without a DOM). */
interface StyleHost {
  querySelector(selector: string): { textContent: string | null } | null;
  createElement(tag: 'style'): { textContent: string | null; setAttribute(name: string, value: string): void };
  head: { append(node: never): void };
}

/**
 * Puts the catalogue's CSS on the page as one `<style data-ds-platform>`, set as text (never parsed as HTML).
 * Calling again replaces its content, so a refreshed catalogue is not added twice. Nothing is added for an
 * empty catalogue.
 */
export function injectPlatformStyle(catalog: Pick<PlatformCatalog, 'systems' | 'css' | 'platformUrl'>, doc: StyleHost = document as unknown as StyleHost): void {
  const css = platformCss(catalog);
  const existing = doc.querySelector(`style[${STYLE_ATTRIBUTE}]`);
  if (existing) {
    existing.textContent = css;
    return;
  }
  if (!css) return;
  const style = doc.createElement('style');
  style.setAttribute(STYLE_ATTRIBUTE, '');
  style.textContent = css;
  doc.head.append(style as never);
}

/**
 * Storybook's Tenant menu: `Platform` (the built-in Default system) plus the tenants published on the platform.
 * A menu value is the id of the tenant's default system (`default` for Platform), which is also what the preview
 * decorator selects. A tenant's default system is the one the platform flags `default`, else the one whose id is the
 * tenant's id, else its first system.
 */
export const PLATFORM_TENANT = { id: 'platform', name: 'Platform', system: 'default' } as const;

export interface TenantEntry {
  /** The tenant's id (`platform` for the built-in Default). */
  id: string;
  name: string;
  /** The system a pick of this tenant selects. */
  system: string;
}

/** The tenants a catalogue offers, in catalogue order (systems of one tenant fold into one entry, selecting its default system). */
export function catalogTenants(catalog: Pick<PlatformCatalog, 'systems'>): TenantEntry[] {
  const groups = new Map<string, PlatformSystem[]>();
  for (const s of catalog.systems) {
    const id = s.tenant?.id ?? s.id;
    groups.set(id, [...(groups.get(id) ?? []), s]);
  }
  return [...groups].map(([id, systems]) => {
    const preferred = pickDefaultSystem(systems, id)!;
    return { id, name: preferred.tenant?.name ?? preferred.label, system: preferred.id };
  });
}

/** Every system of one tenant (default first, then by id), empty for Platform and unknown tenants. */
export function tenantSystems(catalog: Pick<PlatformCatalog, 'systems'>, tenantId: string): PlatformSystem[] {
  const own = catalog.systems.filter((s) => (s.tenant?.id ?? s.id) === tenantId);
  const first = pickDefaultSystem(own, tenantId);
  return first ? [first, ...own.filter((s) => s !== first)] : [];
}

/** The Theme selector's label of a system: its label without the "<Tenant> - " prefix, or `Default` for the tenant's default system. */
export function variantLabel(system: PlatformSystem, isDefault: boolean): string {
  if (isDefault) return 'Default';
  const prefix = system.tenant ? `${system.tenant.name} - ` : '';
  return prefix && system.label.startsWith(prefix) ? system.label.slice(prefix.length) : system.label;
}

/** The tenant a system id belongs to: its catalogue entry, or Platform for the built-in Default and anything unknown. */
export function tenantOfCatalogSystem(catalog: Pick<PlatformCatalog, 'systems'>, systemId: unknown): TenantEntry {
  const owner = catalog.systems.find((s) => s.id === systemId);
  if (!owner) return { ...PLATFORM_TENANT };
  return catalogTenants(catalog).find((t) => t.id === (owner.tenant?.id ?? owner.id)) ?? { ...PLATFORM_TENANT };
}

export interface TenantToolbar {
  /** True in a tenant-scoped run: only the published tenant is offered. */
  scoped: boolean;
  /** The Tenant menu: Platform (unless scoped), then each published tenant by name. */
  items: { value: string; title: string }[];
  /** The value to start with: `default`, or the tenant's system in a scoped run. */
  initial: string;
}

/** What the Tenant menu offers (Storybook reads it when the preview loads, so a refresh shows tenants published since). */
export function tenantToolbar(catalog: Pick<PlatformCatalog, 'systems' | 'scope' | 'defaultSystem'>): TenantToolbar {
  const published = catalogTenants(catalog).map((t) => ({ value: t.system, title: t.name }));
  const scoped = catalog.scope === 'tenant' && published.length > 0;
  return {
    scoped,
    items: scoped ? published : [{ value: PLATFORM_TENANT.system, title: PLATFORM_TENANT.name }, ...published],
    initial: scoped ? (catalog.defaultSystem ?? published[0].value) : PLATFORM_TENANT.system,
  };
}

/**
 * Storybook's Theme menu for the selected Tenant: a "Default" entry (the tenant's own default system) and its other
 * systems, titled by their variant label. A tenant with one system, and Platform, have only "Default". The previews
 * rebuild it whenever the Tenant menu changes (`themeGlobalType`), so one tenant's themes never show under another's.
 */
export function themeToolbarItems(catalog: Pick<PlatformCatalog, 'systems'>, tenantValue: unknown): { value: string; title: string }[] {
  const owner = tenantOfCatalogSystem(catalog, selectedSystem(catalog, tenantValue));
  const variants =
    owner.id === PLATFORM_TENANT.id
      ? []
      : tenantSystems(catalog, owner.id)
          .filter((s) => s.id !== owner.system)
          .map((s) => ({ value: s.id, title: variantLabel(s, false) }));
  return [{ value: PLATFORM_TENANT.system, title: 'Default' }, ...variants];
}

/** True when "Default" is the only choice for the selected Tenant: the previews show the Theme menu but do not let it open. */
export function themeLocked(catalog: Pick<PlatformCatalog, 'systems'>, tenantValue: unknown): boolean {
  return themeToolbarItems(catalog, tenantValue).length <= 1;
}

/** The part of Storybook's channel the lock needs. */
export interface EmitChannel {
  emit: (event: string, ...args: any[]) => unknown;
}

/**
 * Keeps the Theme menu locked while `isLocked()`: the manager disables a menu whose global is in the story's globals, and
 * Storybook re-sends those (without `theme`) after every globals change. This wraps the channel's `emit` so that event
 * always carries `theme` in `storyGlobals` while the lock is on. Returns a function that undoes the wrapping.
 */
export function lockThemeMenu(channel: EmitChannel, globalsUpdatedEvent: string, isLocked: () => boolean): () => void {
  const original = channel.emit;
  channel.emit = function (this: unknown, event: string, ...args: any[]) {
    if (event === globalsUpdatedEvent && isLocked() && args[0] && typeof args[0] === 'object') {
      const payload = args[0] as { storyGlobals?: Record<string, unknown> };
      args = [{ ...payload, storyGlobals: { ...payload.storyGlobals, theme: PLATFORM_TENANT.system } }, ...args.slice(1)];
    }
    return original.call(this ?? channel, event, ...args);
  };
  return () => {
    channel.emit = original;
  };
}

/** Storybook's names for the events the Theme menu sync sends (`storybook/internal/core-events`). */
export interface ThemeMenuEvents {
  setGlobals: string;
  globalsUpdated: string;
  updateGlobals: string;
}

/** The globals Storybook's preview reports after every globals change (its globals-updated event). */
export interface ThemeMenuGlobals {
  globals: Record<string, unknown>;
  userGlobals?: Record<string, unknown>;
  storyGlobals?: Record<string, unknown>;
  initialGlobals?: Record<string, unknown>;
}

/** The part of Storybook's preview channel the Theme menu sync needs: it sends events and hears the preview's own. */
export interface ThemeMenuChannel extends EmitChannel {
  on: (event: string, listener: (payload?: ThemeMenuGlobals) => void) => unknown;
}

/**
 * Keeps Storybook's Theme menu in step with the Tenant menu. It listens to the preview's own globals-updated event,
 * which the preview sends once per globals change from its single store, before any story renders. On a tenant change
 * it sends the manager the matching menu (`globalTypes`) and the lock state, and puts a Theme value that belongs to
 * another tenant back on Default. While the tenant has only "Default" the menu is locked (see `lockThemeMenu`).
 *
 * The menu goes with Storybook's set-globals event, the only one that carries `globalTypes`. The manager answers that
 * event by re-applying its own user globals when they differ from the ones sent, and it applies the preview's
 * globals-updated event asynchronously (React state), so at that moment it may hold the globals from before the change
 * or the new ones. Sending the new globals with the menu made the manager restore the previous tenant while it still
 * held them, and each restore was a new tenant change to sync: an endless loop (on Docs pages, where several stories
 * render, it showed up at once). So the menu goes with the globals from BEFORE the change: if the manager still holds
 * them, nothing is restored; if it already has the new ones, it "restores" the new ones, which changes nothing. Then
 * the new globals are sent again (globals-updated), last, so the manager ends on them either way.
 */
export function createThemeMenuSync(options: {
  catalog: Pick<PlatformCatalog, 'systems'>;
  channel: ThemeMenuChannel;
  events: ThemeMenuEvents;
  initialTenant: unknown;
  globalTypesFor: (tenantValue: unknown) => unknown;
}) {
  const { catalog, channel, events, initialTenant, globalTypesFor } = options;
  let locked = themeLocked(catalog, initialTenant);
  // The `globalTypes` the preview starts with already describe the initial tenant.
  let syncedTenant = initialTenant;
  let sending = false;
  // The user globals of the last change the manager was told about: what it holds before the next change lands.
  let previousUserGlobals: Record<string, unknown> | undefined;
  lockThemeMenu(channel, events.globalsUpdated, () => locked);

  channel.on(events.globalsUpdated, (payload) => {
    // Our own globals-updated event below comes back here: it carries nothing new.
    if (sending || !payload?.globals) return;
    const { globals } = payload;
    const tenant = globals.tenant;
    // The lock this event was sent with (the wrapped `emit` added `theme` to its story globals while locked).
    const wasLocked = locked;
    locked = themeLocked(catalog, tenant);
    const userGlobals = payload.userGlobals ?? globals;
    const before = previousUserGlobals ?? userGlobals;
    previousUserGlobals = userGlobals;
    if (tenant !== syncedTenant) {
      syncedTenant = tenant;
      const storyGlobals = { ...payload.storyGlobals };
      if (wasLocked) delete storyGlobals.theme;
      sending = true;
      try {
        // With the globals from before the change, so the manager never restores those over the new ones (see above).
        channel.emit(events.setGlobals, { globals: before, globalTypes: globalTypesFor(tenant) });
        // The wrapped `emit` adds the lock to this event.
        channel.emit(events.globalsUpdated, {
          globals,
          userGlobals,
          storyGlobals,
          initialGlobals: payload.initialGlobals ?? {},
        });
      } finally {
        sending = false;
      }
    }
    if (isStaleTheme(catalog, tenant, globals.theme)) channel.emit(events.updateGlobals, { globals: { theme: PLATFORM_TENANT.system } });
  });

  return {
    /** Whether the menu is locked for the tenant of the last globals change. */
    isLocked: () => locked,
  };
}

/** One entry of Storybook's `globalTypes`: a toolbar menu. */
export interface ThemeGlobalType {
  description: string;
  toolbar: { title: string; icon: 'paintbrush'; items: { value: string; title: string }[]; dynamicTitle: boolean };
}

/** The `theme` entry of Storybook's `globalTypes` for the selected Tenant. It is always there, showing "Default" at least. */
export function themeGlobalType(catalog: Pick<PlatformCatalog, 'systems'>, tenantValue: unknown): { theme: ThemeGlobalType } {
  return {
    theme: {
      description: "A design system (theme) of the selected tenant: Default is the tenant's own",
      toolbar: { title: 'Theme', icon: 'paintbrush', items: themeToolbarItems(catalog, tenantValue), dynamicTitle: true },
    },
  };
}

/**
 * The system a preview renders for the Tenant and Theme menu values: the Theme value when it names a system of the
 * selected tenant, else the tenant's default (`selectedSystem`). A stale or foreign Theme value falls back.
 */
export function previewSystem(catalog: Pick<PlatformCatalog, 'systems'>, tenantValue: unknown, themeValue: unknown): string {
  const base = selectedSystem(catalog, tenantValue);
  const owner = tenantOfCatalogSystem(catalog, base);
  if (typeof themeValue === 'string' && owner.id !== PLATFORM_TENANT.id && tenantSystems(catalog, owner.id).some((s) => s.id === themeValue)) return themeValue;
  return base;
}

/**
 * True when the Theme menu still names a system of ANOTHER tenant (or one no longer published) after the Tenant menu
 * changed: the preview already falls back to the selected tenant's default, so the previews reset the menu to Default
 * to make its label say what is shown. A menu on Default or with no value is never stale.
 */
export function isStaleTheme(catalog: Pick<PlatformCatalog, 'systems'>, tenantValue: unknown, themeValue: unknown): boolean {
  if (themeValue === undefined || themeValue === null || themeValue === '' || themeValue === PLATFORM_TENANT.system) return false;
  return previewSystem(catalog, tenantValue, themeValue) !== themeValue;
}

/** The system id a Tenant menu value selects: a system in the catalogue, else `default` (also for stale values and non-strings). */
export function selectedSystem(catalog: Pick<PlatformCatalog, 'systems'>, value: unknown): string {
  return typeof value === 'string' && catalog.systems.some((s) => s.id === value) ? value : PLATFORM_TENANT.system;
}
