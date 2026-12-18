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
import { runCli } from '../../packages/token-compiler/src/converters/cli.ts';

process.exit(runCli(process.argv.slice(2)));
