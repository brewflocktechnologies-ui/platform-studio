import { setCustomElementsManifest, type Preview } from '@storybook/web-components-vite';
import { getSystemMode, resolveMode } from '@ds/engine';
import { colorModeList, type ColorModePreference } from '@ds/tokens';
import { html } from 'lit';
// Tenant design systems published on the platform, loaded by the dev server when this preview loads (see main.ts):
// a browser refresh shows tenants published since. Empty when the platform is not configured.
import platformCatalog from 'virtual:ds-platform-catalog';
import { createThemeMenuSync, injectPlatformStyle, previewSystem, tenantToolbar, themeGlobalType } from '@ds/platform-client/browser';
import { GLOBALS_UPDATED, SET_GLOBALS, UPDATE_GLOBALS } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';
import '@ds/tokens/css/all.css';
import '../src/define.ts';
import manifest from '../dist/custom-elements.json';
import './preview.css';
import { defaultArgs, enhanceArgTypes } from './controls.ts';

// Autodocs: attributes, properties, slots, events and parts from the manifest.
setCustomElementsManifest(manifest);

// The platform tenants' web fonts and tokens.css, on the page like any built-in system's: the decorator below
// only sets `data-ds-system`, so a tenant's values must be there to match it.
injectPlatformStyle(platformCatalog);
// One Tenant menu: Platform (the built-in Default), then the tenants published on the platform.
const tenantMenu = tenantToolbar(platformCatalog);

const modeIcons = { light: 'sun', dark: 'moon', system: 'browser' } as const satisfies Record<ColorModePreference, string>;

/**
 * Same toolbar as the React Storybook: Tenant, Theme (only the selected tenant's systems, and only when it has several)
 * and Mode. The Theme menu depends on the Tenant global, which a static `globalTypes` cannot express:
 * `createThemeMenuSync` below sends the matching `globalTypes` to the manager whenever the Tenant changes.
 */
const globalTypesFor = (tenant: unknown): NonNullable<Preview['globalTypes']> => ({
  tenant: {
    description: 'Platform (the built-in default) or a tenant published on the platform (Studio)',
    toolbar: { title: 'Tenant', icon: 'users', items: tenantMenu.items, dynamicTitle: true },
  },
  ...themeGlobalType(platformCatalog, tenant),
  mode: {
    description: 'Colour mode (each design system defines light and dark values)',
    toolbar: {
      title: 'Mode',
      icon: 'mirror',
      items: colorModeList.map((m) => ({ value: m.id, title: m.label, icon: modeIcons[m.id] })),
      dynamicTitle: true,
    },
  },
});

// The Theme menu follows the Tenant menu on every globals change, before any story renders (see `createThemeMenuSync`).
createThemeMenuSync({
  catalog: platformCatalog,
  channel: addons.getChannel(),
  events: { setGlobals: SET_GLOBALS, globalsUpdated: GLOBALS_UPDATED, updateGlobals: UPDATE_GLOBALS },
  initialTenant: tenantMenu.initial,
  globalTypesFor,
});

const preview: Preview = {
  tags: ['autodocs'],
  globalTypes: globalTypesFor(tenantMenu.initial),
  // `theme` must be declared here: Storybook only accepts updates to globals it knows at start, and the Theme menu
  // itself (`globalTypes`) comes and goes with the selected tenant.
  initialGlobals: {
    tenant: tenantMenu.initial,
    theme: 'default',
    mode: 'light',
  },
  // Controls from the manifest: one typed control per public property, starting at its default (see controls.ts).
  argTypesEnhancers: [enhanceArgTypes],
  argsEnhancers: [defaultArgs],
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
    // Accessibility panel (addon-a11y, axe-core): the WCAG 2.2 A/AA rules the embed e2e checks with AxeBuilder.
    // `test: 'error'` makes a violation fail the story when stories run as tests.
    a11y: {
      options: { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } },
      test: 'error',
    },
    // Atomic design order (sources live in src/{atoms,molecules,organisms,templates}).
    options: { storySort: { order: ['Atoms', 'Molecules', 'Organisms', 'Templates'] } },
  },
  decorators: [
    // The compiled design system's tokens.css applies to `[data-ds-system][data-ds-mode]`.
    (story, context) => {
      const { globals } = context;
      // The Theme when it names a system of the selected tenant, else the tenant's default system (`default` for Platform,
      // and for a tenant no longer published): a stale Theme value falls back.
      const system = previewSystem(platformCatalog, globals.tenant, globals.theme);
      const mode = resolveMode((globals.mode ?? 'light') as ColorModePreference, getSystemMode());
      return html`${platformCatalog.status === 'error' ? html`<p role="status" class="ds-story-notice">Platform tenants are unavailable: ${platformCatalog.error}</p>` : ''}
        <div class="ds-story" data-ds-system=${system} data-ds-mode=${mode}>${story()}</div>`;
    },
  ],
};

export default preview;
