/**
 * The tenant design systems published on the platform, as Storybook's Vite config provides them (see
 * apps/storybook/.storybook/main.ts). Only the slice the stories use; the full type is `PlatformCatalog` in
 * a tool that reads the dashboard catalogue (`GET /api/design-systems`). Empty when the platform is not configured.
 */
declare module 'virtual:ds-platform-catalog' {
  import type { DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
  const catalog: { systems: { id: string; label: string; tenant?: { id: string; name: string }; system: DesignSystem }[] };
  export default catalog;
}
