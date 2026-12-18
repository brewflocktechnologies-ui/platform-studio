#!/usr/bin/env node
/**
 * Material Theme Builder export (Token Press, DTCG) to the platform's canonical light and dark files.
 *
 *   node scripts/onboard/m3-to-canonical.mjs --zip material.zip --light light --dark dark \
 *     --out docs/onboarding/google/inputs --label Google
 *
 * `--light` / `--dark` name the scheme folders inside the zip. A different pair of folders is a different
 * theme (`light-high-contrast` + `dark-high-contrast`, `blue-lt` + `blue-dt`, ...): that is how a tenant
 * that already has its default system gets a new one (golden flow, "Adding a theme variant").
 * `--from <dir>` reads an extracted export instead of a zip. `--check` compares the output with the files
 * already in `--out` and exits 1 on any difference (the reproducibility test). `--mapping <file>` writes
 * the token-by-token mapping table.
 *
 * This file is a thin wrapper. The mapping (the rules, as data) lives in
 * packages/token-compiler/src/converters/rulesets/m3.ts; the engine in .../rules.ts. The same converter is
 * reachable as `scripts/onboard/convert.mjs --vendor m3`. Plain Node, no dependencies; deterministic.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
// The package exports the converters but not their CLI, so load `cli.js` from the installed package's dist (a gap to close in design-tokens).
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join as joinPath } from 'node:path';
const installed = createRequire(import.meta.url).resolve.paths('@brewflocktechnologies-ui/design-tokens').map((d) => joinPath(d, '@brewflocktechnologies-ui', 'design-tokens')).find(existsSync);
const { runCli } = await import(pathToFileURL(joinPath(installed, 'dist', 'compile', 'converters', 'cli.js')).href);

export { convertM3 as convert, mappingTableM3 as mappingTable, exportReader, readZip, contrast, listSchemes } from '@brewflocktechnologies-ui/design-tokens/compile/converters';

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(runCli(process.argv.slice(2), 'm3', 'm3-to-canonical.mjs'));
