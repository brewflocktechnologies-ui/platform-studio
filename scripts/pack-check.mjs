#!/usr/bin/env node
/**
 * Publish-readiness check for @ds/lit and @ds/react (`pnpm pack:check`).
 *
 * 1. Builds and packs each package (`pnpm pack` applies `publishConfig`).
 * 2. Checks the tarball: only package.json + dist/, the expected entry points,
 *    exports rewritten to dist/, no `workspace:` ranges.
 * 3. Installs both tarballs into a scratch app outside the repo and
 *    - imports them in Node (Lit through its SSR DOM shim; React rendered to a string);
 *    - type-checks a consumer with `tsc` under `nodenext` and `bundler` resolution.
 *
 * Needs network access for the scratch install (lit, react, typescript from npm).
 */
import { execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const root = new URL('..', import.meta.url);
/** Runs through the shell (pnpm, npm and npx are .cmd shims on Windows); every argument is quoted. */
const run = (cmd, args, cwd) =>
  execSync([cmd, ...args.map((a) => `"${a}"`)].join(' '), { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const packages = {
  '@brewflocktechnologies-ui/lit-components': {
    dir: 'packages/lit',
    entries: ['dist/index.js', 'dist/index.d.ts', 'dist/define.js', 'dist/define.d.ts', 'dist/custom-elements.json'],
  },
  '@ds/react': {
    dir: 'packages/react',
    entries: ['dist/index.js', 'dist/index.d.ts', 'dist/styles.css', 'dist/bridge.css', 'dist/lib/utils.js', 'dist/components/ui/button.js'],
  },
};

const work = mkdtempSync(join(tmpdir(), 'ds-pack-check-'));
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};

const tarballs = {};
for (const [name, { dir, entries }] of Object.entries(packages)) {
  const cwd = new URL(`${dir}/`, root);
  run('pnpm', ['run', 'build'], cwd);
  const tgz = run('pnpm', ['pack', '--pack-destination', work], cwd).trim().split(/\r?\n/).pop().trim();
  tarballs[name] = tgz;

  // Bare file name, run from the scratch dir: no drive-letter colon, so both GNU tar and Windows'
  // bsdtar (first on PATH in PowerShell) read it without the GNU-only --force-local.
  const tgzName = basename(tgz);
  const files = run('tar', ['-tzf', tgzName], work)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((f) => f.replace(/^package\//, ''));
  check(files.every((f) => f === 'package.json' || f.startsWith('dist/')), `${name}: tarball holds only package.json and dist/ (${files.length} files)`);
  check(!files.some((f) => /\.(stories|test)\./.test(f)), `${name}: no stories or tests`);
  for (const entry of entries) check(files.includes(entry), `${name}: ships ${entry}`);

  const manifest = JSON.parse(run('tar', ['-xzOf', tgzName, 'package/package.json'], work));
  const exportsJson = JSON.stringify(manifest.exports);
  check(!exportsJson.includes('./src/') && exportsJson.includes('./dist/'), `${name}: exports point at dist/ (publishConfig applied)`);
  check(!JSON.stringify(manifest).includes('workspace:'), `${name}: no workspace: ranges`);
}

// Scratch consumer outside the repo.
const app = join(work, 'consumer');
mkdirSync(app);
writeFileSync(
  join(app, 'package.json'),
  JSON.stringify(
    {
      name: 'ds-pack-consumer',
      private: true,
      type: 'module',
      dependencies: {
        '@brewflocktechnologies-ui/lit-components': `file:${tarballs['@brewflocktechnologies-ui/lit-components']}`,
        '@ds/react': `file:${tarballs['@ds/react']}`,
        lit: '^3.3.3',
        react: '^19.3.1',
        'react-dom': '^19.3.1',
        tailwindcss: '^4.3.5',
      },
      devDependencies: { typescript: '~5.9.3', '@types/react': '^19.3.0', '@types/react-dom': '^19.3.0' },
    },
    null,
    2,
  ),
);
run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], app);

writeFileSync(
  join(app, 'smoke.mjs'),
  `import { DsButton, elements } from '@brewflocktechnologies-ui/lit-components';
import '@brewflocktechnologies-ui/lit-components/define';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { Button, cn } from '@ds/react';
const manifest = (await import('@ds/lit/custom-elements.json', { with: { type: 'json' } })).default;
const tags = manifest.modules.flatMap((m) => (m.declarations ?? []).map((d) => d.tagName).filter(Boolean));
const html = renderToString(createElement(Button, { variant: 'primary' }, 'Save'));
console.log(JSON.stringify({
  litClass: typeof DsButton === 'function',
  defined: Object.keys(elements).every((tag) => customElements.get(tag)),
  manifestTags: tags.length === Object.keys(elements).length,
  reactRender: html.includes('data-slot="button"') && html.includes('Save'),
  cn: cn('p-s', 'p-m') === 'p-m',
}));
`,
);
const smoke = JSON.parse(run('node', ['smoke.mjs'], app).trim().split(/\r?\n/).pop());
for (const [what, ok] of Object.entries(smoke)) check(ok, `node import: ${what}`);

writeFileSync(
  join(app, 'consumer.ts'),
  `import { DsButton, DsChatComposer, type SendDetail } from '@brewflocktechnologies-ui/lit-components';
import '@brewflocktechnologies-ui/lit-components/define';
import { Button, Card, Input, cn, type ButtonProps } from '@ds/react';
import { buttonVariants } from '@ds/react/components/ui/button';

const el: HTMLElementTagNameMap['ds-button'] = document.createElement('ds-button');
const variant: DsButton['variant'] = el.variant;
const onSend = (e: CustomEvent<SendDetail>) => e.detail.text;
const props: ButtonProps = { variant: 'primary', size: 'small' };
export const used = [variant, onSend, props, Button, Card, Input, cn('a'), buttonVariants({ variant: 'subtle' }), DsChatComposer];
`,
);
for (const moduleResolution of ['nodenext', 'bundler']) {
  const compilerOptions = {
    noEmit: true,
    strict: true,
    skipLibCheck: false,
    target: 'es2022',
    lib: ['es2022', 'dom', 'dom.iterable'],
    module: moduleResolution === 'nodenext' ? 'nodenext' : 'esnext',
    moduleResolution,
    jsx: 'react-jsx',
    types: [],
  };
  const tsconfig = `tsconfig.${moduleResolution}.json`;
  writeFileSync(join(app, tsconfig), JSON.stringify({ compilerOptions, files: ['consumer.ts'] }));
  try {
    run('npx', ['tsc', '-p', tsconfig], app);
    check(true, `tsc (${moduleResolution}): consumer types resolve`);
  } catch (error) {
    console.log(error.stdout);
    check(false, `tsc (${moduleResolution}): consumer types resolve`);
  }
}

console.log(`\nscratch: ${work}`);
if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exit(1);
}
rmSync(work, { recursive: true, force: true });
console.log('all pack checks passed (scratch removed)');
