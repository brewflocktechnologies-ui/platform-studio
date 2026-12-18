#!/usr/bin/env node
/**
 * Builds the private shadcn registry (`pnpm --filter @ds/react registry`):
 * `shadcn build` turns registry.json into public/r/<item>.json, then each
 * shipped file is adapted from the package layout to a consumer project:
 *
 *  - relative imports between registry files become shadcn aliases
 *    (`../../lib/utils.ts` → `@/lib/utils`), which `shadcn add` rewrites to the
 *    consumer's own `aliases` from components.json;
 *  - styles.css loses its package-only preamble (`@import "tailwindcss"
 *    source(none)` and `@source`): the consumer imports Tailwind itself, and
 *    Tailwind finds the copied components on its own.
 *
 * Sources stay the single source of truth; public/r is generated (gitignored).
 */
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const out = 'public/r';
execSync('shadcn registry validate registry.json', { stdio: 'inherit' });
execSync(`shadcn build registry.json --output ${out}`, { stdio: 'inherit' });

/** Package source directories and the shadcn alias each maps to in a consumer. */
const aliases = [
  ['src/components/ui/', '@/components/ui/'],
  ['src/lib/', '@/lib/'],
];

function aliasImports(file, content) {
  return content.replace(/(from\s+|import\s+)'(\.\.?\/[^']+)'/g, (_, lead, spec) => {
    const target = posix.join(posix.dirname(file), spec).replace(/\.tsx?$/, '');
    const alias = aliases.find(([dir]) => target.startsWith(dir));
    if (!alias) throw new Error(`${file}: import '${spec}' is outside the registry's aliased directories`);
    return `${lead}'${alias[1]}${target.slice(alias[0].length)}'`;
  });
}

// The package preamble; it is dropped together with anything before it.
const PREAMBLE = /^@import "tailwindcss" source\(none\);\s*^@source "[^"]+";\s*/m;
const THEME_HEADER = `/*
 * Design-system token theme for Tailwind 4, from the registry item @ds/base.
 *
 * Import after Tailwind, followed by the shadcn bridge:
 *   @import "tailwindcss";
 *   @import "./styles/ds-theme.css";
 *   @import "./styles/ds-bridge.css";
 * and load a design system's tokens.css on the page (it defines every --ds-* value).
 * Every theme value is var(--ds-…); \`--*: initial\` removes Tailwind's default
 * palette and scales, so only token-backed utilities exist.
 */

`;

function themeFromStyles(content) {
  const preamble = PREAMBLE.exec(content);
  if (!preamble) throw new Error('src/styles.css: package preamble (@import "tailwindcss" source(none); @source) not found');
  return THEME_HEADER + content.slice(preamble.index + preamble[0].length);
}

for (const name of readdirSync(out).filter((f) => f.endsWith('.json') && f !== 'registry.json')) {
  const path = `${out}/${name}`;
  const item = JSON.parse(readFileSync(path, 'utf8'));
  for (const file of item.files ?? []) {
    // LF everywhere, so the output does not depend on the checkout's line endings.
    file.content = file.content.replaceAll('\r\n', '\n');
    if (file.path === 'src/styles.css') file.content = themeFromStyles(file.content);
    else if (/\.tsx?$/.test(file.path)) file.content = aliasImports(file.path, file.content);
  }
  writeFileSync(path, `${JSON.stringify(item, null, 2)}\n`);
}
console.log(`registry adapted for consumers: ${out}`);
