/**
 * A Vite config imports `@ds/platform-client/vite`, and Vite loads workspace packages in plain Node (no
 * bundler, TypeScript types stripped). This is the failure that is easy to introduce and invisible to
 * Vitest, which resolves extensionless imports: it must stay loadable as is.
 */
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertValidSystemId as fromRoot, assertValidVersion as versionFromRoot } from '@brewflocktechnologies-ui/design-tokens';
import { assertValidSystemId, assertValidVersion } from '@brewflocktechnologies-ui/design-tokens/ids';

const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('plain Node', () => {
  it('loads the Node entries of the package without a bundler, and they work', () => {
    const script = `
      const vite = await import('@ds/platform-client/vite');
      const root = await import('@ds/platform-client');
      const config = root.resolvePlatformConfig({ DS_CATALOG_TOKEN: 'x'.repeat(40) });
      const plugin = vite.platformCatalog({ env: {}, configFile: false });
      console.log(JSON.stringify({ plugin: plugin.name, url: config.platformUrl, css: root.cssProblem('body {}', 'x') }));
    `;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: packageDir, encoding: 'utf8' });
    expect(JSON.parse(out)).toEqual({ plugin: 'ds-platform-catalog', url: 'http://localhost:3000', css: 'tokens.css selector "body" is not scoped to x' });
  });

  it('validates ids and versions with the very functions the store and the Studio use', () => {
    expect(assertValidSystemId).toBe(fromRoot);
    expect(assertValidVersion).toBe(versionFromRoot);
    expect(() => assertValidSystemId('github')).not.toThrow();
    expect(() => assertValidSystemId('../etc')).toThrow(/Invalid design-system id/);
    expect(() => assertValidVersion('1.0.0')).not.toThrow();
    expect(() => assertValidVersion('../1')).toThrow(/Invalid design-system version/);
  });
});
