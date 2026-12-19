# Private shadcn registry for `@ds/react`

Product teams that build with shadcn can install the design system's core components with the shadcn CLI, the same way they add any shadcn component. The registry serves the `@ds/react` sources: the files a team installs are the files the platform tests.

- **Registry definition:** `packages/react/registry.json` (shadcn registry schema).
- **Build:** `pnpm registry` (or `pnpm --filter @ds/react registry`) writes `packages/react/public/r/*.json`.
- **Verified with:** shadcn CLI 4.23.0, Vite 8, React 19.3, Tailwind 4.3, TypeScript 7 (see [Verification](#verification)).

## Items

| Item | Type | Installs | npm dependencies |
|---|---|---|---|
| `@ds/base` | `registry:base` | `src/styles/ds-theme.css` (token-driven Tailwind theme), `src/styles/ds-bridge.css` (shadcn variable bridge), `cn()` in the `lib` alias (`lib/utils.ts`) | `clsx`, `tailwind-merge` |
| `@ds/button` | `registry:ui` | `button.tsx` in the `ui` alias | `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| `@ds/input` | `registry:ui` | `input.tsx` | `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| `@ds/card` | `registry:ui` | `card.tsx` | `class-variance-authority`, `clsx`, `tailwind-merge` |

Each `registry:ui` item has `registryDependencies: ["@ds/base"]`, so `shadcn add @ds/button` also installs the base the first time.

shadcn 4.23 accepts `registry:lib`, `registry:block`, `registry:component`, `registry:ui`, `registry:hook`, `registry:page`, `registry:file`, `registry:theme`, `registry:style`, `registry:item`, `registry:base`, `registry:font`, `registry:example` and `registry:internal` (from the CLI's own schema, `@shadcn/registry`). `registry:base` is the type for "what every other item builds on"; it may also carry a `config` block for `shadcn init`, which we don't use yet.

## How the build adapts the sources

`shadcn build` copies the files listed in `registry.json` into the item JSON. `packages/react/scripts/build-registry.mjs` runs `shadcn registry validate` and `shadcn build`, then adapts each file from the package layout to a consumer project:

- **Imports.** Relative imports between registry files become shadcn aliases (`../../lib/utils.ts` → `@/lib/utils`). `shadcn add` rewrites those to the consumer's own `aliases` from `components.json`. An import outside `components/ui` or `lib` fails the build.
- **Theme.** `src/styles.css` starts with two package-only statements: `@import "tailwindcss" source(none)` and `@source "./components"`. The build drops them. The consumer imports Tailwind itself, and Tailwind finds the copied components on its own. Everything else (`@custom-variant dark`, `@theme inline` with `--*: initial`, the token utilities, the base layer) ships unchanged as `ds-theme.css`.
- **Line endings.** The output is LF, whatever the checkout uses.

`public/r/` is **generated and gitignored**. It is derived from sources that are already in git, and committing it would duplicate every component in JSON, which can drift from the source. CI or the deploy job runs `pnpm registry` and publishes `public/r/` as static files.

## Hosting

The registry is static JSON. Serve `packages/react/public/r/` from any private static host (the platform CDN, an internal bucket, or an authenticated route). The CLI fetches `<url>/<name>.json`.

For a private host, the CLI sends headers from `components.json`, with environment variables expanded:

```json
"registries": {
  "@ds": {
    "url": "https://design.example.com/r/{name}.json",
    "headers": { "Authorization": "Bearer ${DS_REGISTRY_TOKEN}" }
  }
}
```

## Consuming it (product team)

Prerequisites: React 19, Tailwind 4 and a shadcn-style `components.json` with the `@/…` aliases. A Vite app needs the `@` alias in `vite.config.ts` and in `tsconfig.json` / `tsconfig.app.json` (shadcn's Vite guide).

1. **Point the `@ds` namespace at the registry.** Add `registries` to `components.json`:

   ```json
   "registries": { "@ds": "https://design.example.com/r/{name}.json" }
   ```

   Or run `npx shadcn@latest registry add @ds=https://design.example.com/r/{name}.json`. The namespace must be `@ds`, because the items' `registryDependencies` say `@ds/base`.

2. **Add components:**

   ```sh
   npx shadcn@latest add @ds/button @ds/input @ds/card --yes
   ```

3. **Wire the CSS once.** In the Tailwind entry named in `components.json` (`tailwind.css`), import the theme and the bridge after Tailwind:

   ```css
   @import "tailwindcss";
   @import "./styles/ds-theme.css";
   @import "./styles/ds-bridge.css";
   ```

   `--*: initial` in the theme removes Tailwind's default palette and scales. Only token-backed utilities exist (`bg-brand`, `p-m`, `h-control`, and `h-9` as `calc(var(--ds-size-unit) * 9)`). The bridge adds shadcn's names (`bg-primary`, `rounded-lg`, `--primary`, …), so adopted shadcn blocks are themed too.

4. **Load a design system.** The theme only references `--ds-*` variables. Their values come from the tenant's published `tokens.css`, selected on an ancestor element:

   ```html
   <html data-ds-system="acme" data-ds-mode="light">
     <head>
       <link rel="stylesheet" href="https://cdn.example.com/ds/acme/0.1.0/tokens.css" />
   ```

   Read the current version from `/ds/<system>/current.json`. `@ds/engine/react` (`DesignSystemProvider`) toggles `data-ds-mode` at runtime, `colorModeInitScript` resolves `system` mode before first paint, and `@ds/engine/next` covers Next.js server rendering.

5. **TypeScript in a Vite app.** `button.tsx` has a development-only warning guarded by `process.env.NODE_ENV`, which bundlers replace at build time. Vite's template lists only `vite/client` in `compilerOptions.types`, so add `"node"` there (`@types/node` is already a dev dependency of the template). Next.js projects need nothing.

**Updating.** `npx shadcn@latest add @ds/button --overwrite` takes the latest version. `npx shadcn@latest add @ds/button --diff` shows what changed first. Because core components are owned by the platform, prefer updating over editing them locally (see below).

## Quality levels: Core and Adopted

From the shadcn strategy ADR in `DECISIONS.md`.

| | **Core** (`@ds/*` items) | **Adopted** (any other shadcn / registry block) |
|---|---|---|
| Source | Forked and owned by the platform; one implementation per runtime (`@ds/react`, mirrored by `@brewflocktechnologies-ui/lit-components`) | Pulled from shadcn or another registry (`-b base` for Base UI variants), kept close to upstream |
| Styling | Canonical utilities only (`bg-brand`, `text-foreground-1`, `h-control`) | Through the bridge (`bg-primary`, `border-border`, `rounded-lg`) |
| Arbitrary values, `/opacity` colours, palette classes | **Errors** (conformance tests, not in this repository) | Warnings |
| Radix imports | Errors | **Errors** too (§10.3: Base UI only) |
| Behaviour | Explicit hover / pressed tokens, control heights, success / warning, two-tone focus ring | Upstream behaviour |
| Updates | `shadcn add @ds/<item> --overwrite`; diffs stay small because teams don't edit core | `shadcn diff` against upstream |

A block is **promoted to Core** when it matters to the product: it is ported to canonical utilities and the missing vocabulary, added to `@ds/react` (and `@brewflocktechnologies-ui/lit-components` when the embed needs it), registered in `packages/conformance`, and published as a new `@ds/<item>`.

## Verification

Run on Windows on 2026-11-20 (Node 24.20), in a scratch app outside the repo (`%TEMP%\ds-registry-e2e\app`):

1. `npx create-vite@9.3.4 app --template react-ts --no-interactive`, then `npm install` and `npm install tailwindcss @tailwindcss/vite` (Vite 8.3, React 19.3, TypeScript 7.0, Tailwind 4.3).
2. `@tailwindcss/vite` plugin and the `@` alias in `vite.config.ts`, `paths` in `tsconfig.json` and `tsconfig.app.json`, and `src/index.css` reduced to `@import "tailwindcss";`.
3. A hand-written `components.json` (style `new-york`, the default `@/…` aliases) with `"registries": { "@ds": "http://localhost:4319/r/{name}.json" }`, and `python -m http.server 4319` serving `packages/react/public`.
4. `npx shadcn@4.23.0 add @ds/button --yes` resolved `@ds/base`, installed `@base-ui/react`, `class-variance-authority`, `clsx` and `tailwind-merge`, and created `src/styles/ds-theme.css`, `src/styles/ds-bridge.css`, `src/lib/utils.ts` and `src/components/ui/button.tsx`, whose import was `import { cn } from '@/lib/utils'`.
5. `npx shadcn@4.23.0 add @ds/input @ds/card --yes` created `input.tsx` and `card.tsx`, and skipped the three base files because they were identical.
6. With the CSS imports from step 3 of the consumer guide, `public/tokens.css` (`acme`) and `data-ds-system` / `data-ds-mode` on `<html>`, `npm run build` (`tsc -b && vite build`) passed once `"node"` was added to `types`. Without it, `tsc` reported `TS2591: Cannot find name 'process'` in `button.tsx`. The built CSS contained `.bg-brand,.bg-primary{background-color:var(--ds-color-brand-background)}`, `.min-h-control{min-height:var(--ds-size-control-height)}` and no default palette (`oklch`: 0 matches).
7. In the browser, the primary button's computed background was `rgb(194, 65, 12)` (Acme brand `#C2410C`), with `min-height: 40px` (the `--ds-size-control-height` of the Default base).
