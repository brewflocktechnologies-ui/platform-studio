#!/usr/bin/env node
/**
 * Any supported vendor export (zip or extracted folder) to the platform's canonical light and dark files.
 *
 *   node scripts/onboard/convert.mjs --zip export.zip --out docs/onboarding/<tenant>/inputs \
 *     [--vendor m3|fluent2] [--light <scheme>] [--dark <scheme>] [--label Name] [--mapping <file>] [--check]
 *
 * The vendor is detected from the export's files when `--vendor` is not given. See
 * packages/token-compiler/src/converters/index.ts for the registry and docs/onboarding/GOLDEN-FLOW.md for the flow.
 */
import { pathToFileURL } from 'node:url';
// The package exports the converters but not their CLI, so load `cli.js` from the installed package's dist (a gap to close in design-tokens).
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join as joinPath } from 'node:path';
const installed = createRequire(import.meta.url).resolve.paths('@brewflocktechnologies-ui/design-tokens').map((d) => joinPath(d, '@brewflocktechnologies-ui', 'design-tokens')).find(existsSync);
const { runCli } = await import(pathToFileURL(joinPath(installed, 'dist', 'compile', 'converters', 'cli.js')).href);

process.exit(runCli(process.argv.slice(2)));
