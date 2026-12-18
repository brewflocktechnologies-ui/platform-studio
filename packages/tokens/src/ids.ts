/**
 * Design-system id and version rules. Self-contained on purpose (no imports): plain Node can load this file
 * as is, so Vite configs and dev servers (`@ds/platform-client`) validate with the very same rules as the
 * store and the Studio (`system.ts` re-exports these).
 */

// Lowercase only, ends alphanumeric. `--` is allowed: fixture ids are `<tenant>--<preset>`.
const ID_PATTERN = /^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$/;
// Strict semver with an optional lowercase prerelease; never ends in a dot.
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9a-z]+(?:\.[0-9a-z]+)*)?$/;
// Windows reserves these names in every directory.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;

export function assertValidSystemId(id: string): void {
  if (!ID_PATTERN.test(id) || RESERVED.test(id) || id.length > 64) {
    throw new Error(`Invalid design-system id "${id}" (lowercase letters, digits and dashes, max 64)`);
  }
}

export function assertValidVersion(version: string): void {
  if (!VERSION_PATTERN.test(version)) throw new Error(`Invalid design-system version "${version}" (use semver, e.g. 2026.11.3)`);
}
