import type { StorybookConfig } from '@storybook/web-components-vite';

/**
 * The @ds/lit web-components Storybook (port 6007). It stands alone, separate
 * from the React Storybook (apps/storybook). Docs come from the Custom
 * Elements Manifest, so `cem analyze` runs before dev and build.
 */
const config: StorybookConfig = {
  stories: ['../src/**/*.stories.ts'],
  // addon-a11y: axe-core checks on every story, in the selected Tenant, Theme and Mode (see `a11y` in preview).
  // Chromatic: the Visual tests panel (screenshot comparisons; runs only after signing in to a Chromatic project).
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@chromatic-com/storybook'],
  framework: {
    name: '@storybook/web-components-vite',
    options: {},
  },
  core: {
    disableTelemetry: true,
  },
  // Lit's standard (TC39) decorators: no browser ships them natively yet, so
  // lower them as the tests do (vitest.config.ts). The platform's tenant design systems (Studio) come in as
  // `virtual:ds-platform-catalog`, loaded here in Node and refreshed on every page load, so a tenant published
  // since shows after a browser refresh (see docs/integration/platform-catalog.md).
  async viteFinal(viteConfig) {
    const { platformCatalog } = await import('@ds/platform-client/vite');
    return { ...viteConfig, esbuild: { ...viteConfig.esbuild, target: 'es2022' }, plugins: [...(viteConfig.plugins ?? []), platformCatalog()] };
  },
};

export default config;
