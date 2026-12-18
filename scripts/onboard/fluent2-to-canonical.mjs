#!/usr/bin/env node
/**
 * Fluent 2 export (Figma variables, DTCG, Token Press) to the platform's canonical light and dark files.
 *
 *   node scripts/onboard/fluent2-to-canonical.mjs --zip fluent2.zip \
 *     --out docs/onboarding/microsoft/inputs --mapping docs/onboarding/microsoft/mapping.md
 *
 * `--from <dir>` reads an extracted export (a folder holding the export's `*.json` files) instead of a zip.
 * `--check` compares the output with the files already in `--out` / `--mapping` and exits 1 on any difference
 * (the reproducibility test).
 *
 * The export is Fluent 2's semantic layer in LIGHT mode only: light colours come from its semantic tokens, dark
 * is built from its primitives using the steps of Fluent 2's published dark theme. Every value that is not plain
 * `zip` is listed for sign-off. This file is a thin wrapper: the mapping (the rules, as data) lives in
 * packages/token-compiler/src/converters/rulesets/fluent2.ts. Also reachable as `convert.mjs --vendor fluent2`.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
// The package exports the converters but not their CLI, so load `cli.js` from the installed package's dist (a gap to close in design-tokens).
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join as joinPath } from 'node:path';
const installed = createRequire(import.meta.url).resolve.paths('@brewflocktechnologies-ui/design-tokens').map((d) => joinPath(d, '@brewflocktechnologies-ui', 'design-tokens')).find(existsSync);
const { runCli } = await import(pathToFileURL(joinPath(installed, 'dist', 'compile', 'converters', 'cli.js')).href);

export { convertFluent2 as convert, mappingTableFluent2 as mappingTable, signOff } from '@brewflocktechnologies-ui/design-tokens/compile/converters';

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(runCli(process.argv.slice(2), 'fluent2', 'fluent2-to-canonical.mjs'));
