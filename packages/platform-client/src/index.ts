/**
 * @ds/platform-client: Node-side client of the platform's design-system catalogue. Not for browser code;
 * browsers get the result through the Vite plugin (`@ds/platform-client/vite`) as `virtual:ds-platform-catalog`.
 */
export {
  CONFIG_FILE_NAME,
  DEFAULT_PLATFORM_URL,
  findConfigFile,
  PlatformConfigError,
  readConfigFile,
  resolvePlatformConfig,
  type PlatformConfig,
  type PlatformFileConfig,
  type PlatformScope,
} from './config.ts';
export { cssProblem, emptyCatalog, fetchCatalog, pickDefaultSystem, type CatalogKind, type CatalogStatus, type FetchCatalogOptions, type PlatformCatalog, type PlatformSystem } from './catalog.ts';
