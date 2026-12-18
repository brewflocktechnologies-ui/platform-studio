/**
 * Bundles @ds/lit (all public tags, defined on load) into public/vendor/ds-lit.js
 * for the Studio's previews. A separate esbuild step because @ds/lit uses standard
 * (TC39) decorators on `accessor` fields, which Next's compiler cannot parse yet;
 * esbuild lowers them for target es2022 (as the lab and embed builds do).
 */
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');

await build({
  // The package exports `./define` for `import` only, so resolve it as ESM (createRequire would refuse it).
  entryPoints: [fileURLToPath(import.meta.resolve('@brewflocktechnologies-ui/lit-components/define'))],
  outfile: join(app, 'public', 'vendor', 'ds-lit.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
