# Canonical Design System Platform

One canonical semantic layer is compiled into complete **design systems**: one built-in system, **Default**, and tenant systems brought in through the token compiler and the Studio (DTCG, shadcn theme CSS, or brand basics), each extending Default for whatever it does not define. A tenant has a default design system and can add more (`<tenant>--<variant>`, for example high contrast). Each comes in light and dark, and any of them can be switched at runtime without a reload.

Two component runtimes render them, held to one contract by a parity matrix:
- **React** (shadcn on Base UI, Tailwind 4) for the Next dashboard and product teams, also available as a private shadcn registry;
- **Lit** web components for a chat embed that survives hostile host pages.

The dashboard is also the platform: tenants onboard their design system in the **Design System Studio** (templates, a seed wizard, DTCG and shadcn import, mapping, contrast fixes, publish, rollback, fonts), and embed the chat on their own sites with origin-bound, short-lived tokens. Published tenants reach the lab, both Storybooks and an admin gallery through the **platform catalogue**.

Spec: [BUILD-MVP.md](BUILD-MVP.md), [ARCHITECTURE.md](ARCHITECTURE.md), [ACCEPTANCE-TESTS.md](ACCEPTANCE-TESTS.md). Plan and decisions: [proposal 001](docs/proposals/001-lit-and-shadcn-component-libraries.md) (all phases implemented), [DECISIONS.md](DECISIONS.md), [ROADMAP.md](ROADMAP.md) (deferred items).

## Quick start

Windows PowerShell, Node 22 or later, pnpm 10:

```powershell
pnpm install
pnpm playwright:install                                             # once: Chromium (e2e + Vitest browser mode)
pnpm --filter embed-fixture exec playwright install firefox webkit   # once: for the embed e2e
pnpm test                 # unit, browser, contract and conformance tests + embed size-limit (counts: docs/regression/CHECKLIST.md)
                          # full regression (clean slate → e2e → smoke): docs/regression/CHECKLIST.md, or ask Claude Code to "run regression"
pnpm platform             # everything, in the right order: lab :5173, dashboard :3000, embed fixture :5174, Storybook :6006 (+ :6007 Lit); gives them one catalogue token, so published tenants appear after a refresh
pnpm smoke                # with the platform running: live HTTP checks
pnpm clean:slate          # stop every platform server started from this repo
pnpm dev                  # lab on http://localhost:5173
pnpm dashboard            # dashboard + Studio on http://localhost:3000 (starts with Platform only; `pnpm --filter dashboard onboard:samples` adds the GitHub, Google and Microsoft sample tenants on github.localhost:3000, google.localhost:3000 and microsoft.localhost:3000)
pnpm embed:fixture        # embed host pages on http://localhost:5174/clean.html, /hostile.html, /fonts.html, /strict-csp.html
pnpm storybook            # React Storybook on :6006 and, separately, the Lit Storybook on :6007 (pnpm storybook:react / storybook:lit run one)
pnpm playwright           # lab e2e (theming + AT-13 parity) + screenshots → apps/lab/screenshots/
pnpm dashboard:e2e        # dashboard e2e (production build on port 3100)
pnpm embed:e2e            # embed e2e in Chromium, Firefox and WebKit
```

Step-by-step local run, human verification and the production checklist: [localrunandverify.md](localrunandverify.md).

## Layers

| Layer | Where | What |
|---|---|---|
| Built-in source | `packages/tokens/sources/default/*.tokens.json` | DTCG in canonical names: the one built-in system |
| Adapter | `packages/tokens/src/adapters/` | `identity.ts`: the **only** code that knows a source's vocabulary (a future vendor source adds its own adapter here) |
| Canonical contract | `packages/tokens/src/canonical.ts`, `derive.ts` | 95 tokens across 13 domains (`canonicalVersion` 1.2.0); each token is derivable or a root token |
| Design systems | `packages/tokens/src/{system,compile,contrast}.ts`, `scripts/build.ts` | Complete token set per mode with origins, generator provenance, a contrast summary and web fonts, published as `tokens.css` / `tokens.json` / `manifest.json` per immutable version through a `DesignSystemStore` |
| Token compiler | `packages/token-compiler` | Bring your own design system: importers (DTCG, DTCG Resolver, shadcn CSS, seed), sanitizer, HCT mode generator, WCAG publish gate with suggestions, `publish` to a store |
| Token engine | `packages/engine` | `core` (framework-free), `/react` providers, `/next` server helpers, `/embed` shadow-root theming, `/init-script` |
| React runtime | `packages/react` | `Button`, `Input`, `Card` in shadcn's shape on Base UI; token-only Tailwind theme and shadcn bridge; shadcn registry |
| Lit runtime | `packages/lit` | `ds-button`, `ds-input`, `ds-card` and chat components; native scoped registries, with random per-page tag aliases where they are missing |
| Embed | `packages/embed` | ~1 kB classic loader, shadow-DOM launcher, iframe conversation panel on our origin, typed postMessage protocol, panel session, Node serving helpers |
| Embed auth | `packages/embed-auth` | Server only: tenant secrets (hashed), Ed25519 JWTs bound to an allow-listed origin, JWKS and rotation, single-use session exchange, rate limits |
| Platform catalogue | `packages/platform-client` | Node-side client of the dashboard's tenant catalogue (`GET /api/design-systems`), validation, and a Vite plugin (`virtual:ds-platform-catalog`) for the lab and both Storybooks |
| Conformance | `packages/conformance` | Registry-driven architecture, Tailwind and Lit rules and the component contract, per runtime library |
| Onboarding | `docs/onboarding`, `scripts/onboard` | The tenant golden flow, worked examples for GitHub (Primer), Google (Material 3) and Microsoft (Fluent 2), the progress registry, and the Material 3 and Fluent 2 converters |
| Apps | `apps/lab`, `apps/dashboard`, `apps/embed-fixture`, `apps/storybook` | Internal lab with the AT-13 parity page and the tenant picker; Next 16 tenant dashboard, Studio, embed platform and tenant catalogue; hostile, clean, font and strict-CSP embed host pages; Storybook |

## Packages

| Package | Entry points |
|---|---|
| `@ds/tokens` | `.`, `/ids`, `/canonical`, `/catalog`, `/adapters`, `/compile`, `/store`, `/sources/*`, `/systems.json`, `/css/*` (e.g. `all.css`), `/ds/*` |
| `@ds/token-compiler` | `.`: `compileDesignSystem`, `publish`, `compileBuiltIn`, `importSource` and the importers, `contrastGate`, `planFixes` |
| `@ds/engine` | `.`, `/react`, `/next`, `/embed`, `/init-script` |
| `@ds/react` | `.`, `/styles.css`, `/bridge.css`, `/lib/*`, `/components/ui/*`; publishes `dist/` via `publishConfig` |
| `@ds/lit` | `.`, `/define`, `/custom-elements.json`; publishes `dist/` via `publishConfig` |
| `@ds/embed` | `/protocol`, `/origin`, `/session`, `/server` (Node: canonical-path resolver, `panelCsp`, cache headers); the build emits `dist/embed/v1/{loader.js,panel.html,assets/*}` |
| `@ds/embed-auth` | `.`: `createEmbedAuthApi`, `mintEmbedToken`, `verifyEmbedToken`, `createEmbedKeySet`, `generateEmbedSigningKey`, `generateTenantSecret`, `hashTenantSecret`, `forwardedForAddress`, in-memory registry, replay guard, session store and rate limiter |
| `@ds/platform-client` | `.` (Node: `platformCatalog()`, config, fetch and validation), `/vite` (Vite plugin), `/browser` (CSS, fonts and the picker helpers for the browser), `/virtual` (types for the virtual module) |
| `@ds/conformance` | `.`, `/contract`, `/libraries` |

All packages are private. `@ds/react` and `@ds/lit` are publish-ready (`pnpm pack:check`).

## Integration guides

- [docs/integration/embed-csp.md](docs/integration/embed-csp.md): the host Content Security Policy for the chat embed, including fonts, and what our origin sends.
- [docs/integration/shadcn-registry.md](docs/integration/shadcn-registry.md): the private shadcn registry for `@ds/react`.
- [docs/integration/versioning.md](docs/integration/versioning.md): versioning of the libraries, the embed, the protocol, the canonical contract and design systems.
- [docs/integration/platform-catalog.md](docs/integration/platform-catalog.md): how published tenants reach the lab, both Storybooks and the admin gallery, and the catalogue's configuration and security.
- [docs/integration/chat-components.md](docs/integration/chat-components.md): the chat widget's components in `@ds/lit` (by atomic tier), the event and config-to-token mapping from the chatwidget, and how a chat product composes them.

## Onboarding a tenant

[docs/onboarding/GOLDEN-FLOW.md](docs/onboarding/GOLDEN-FLOW.md) is the repeatable path from a tenant's token export to a live, embeddable design system. It changes no platform code. GitHub (Primer) ([docs/onboarding/github](docs/onboarding/github/README.md)) Google (Material 3) ([docs/onboarding/google](docs/onboarding/google/README.md)) and Microsoft (Fluent 2) ([docs/onboarding/microsoft](docs/onboarding/microsoft/README.md)) are the worked examples; progress is logged in [docs/onboarding/progress](docs/onboarding/progress/README.md).

## Design systems, tenants and modes

- **Default** is the only built-in design system, compiled by `pnpm tokens` from `packages/tokens/sources/default`. There are no vendor presets and no fixture tenants. GitHub, Google and Microsoft were onboarded as Studio data with no new adapter; the Material 3 and Fluent 2 exports are converted to canonical files by `scripts/onboard/m3-to-canonical.mjs` and `scripts/onboard/fluent2-to-canonical.mjs`.
- **Tenant systems** come from `@ds/token-compiler`, through the Studio. Every tenant (including the sample tenants `github`, `google` and `microsoft`, which `pnpm --filter dashboard onboard:samples` onboards from `docs/onboarding`, only when you run it) is Studio data that `extends: 'default'`; a tenant renders Default until it publishes, then its own system (id equal to the tenant id, kept forever). Missing values are generated (a whole system from a seed, dark from light or light from dark) or taken from Default. Precedence is authored > generated > base > derived. The compiler reserves only the built-in id (`default`).
- **Variants.** A tenant adds more design systems in its Studio (**New design system**), each named `<tenant>--<variant>` (`variantSystemId` and `tenantOfSystemId` in `@ds/tokens`) with its own draft and versions. A **Theme** selector appears only when a tenant has more than one system: the lab header and Settings (`theme-option-<id>`), the Storybook toolbar **Theme** menu, and the dashboard Settings (`system-option-<id>`, stored in a `ds-system` cookie that can only pick the tenant's own systems). The embed's `data-system` accepts any system of the tenant.
- **Runtime selection** is one attribute pair on `<html>` (or any element): `data-ds-system` + `data-ds-mode`. Mode is `light`, `dark` or `system` (tracks `prefers-color-scheme` live).
- **No flash:** the lab inlines `colorModeInitScript()` in `<head>`. The dashboard renders the attributes and the `tokens.css` link on the server, plus a tiny inline script for `system` mode, and keeps the mode in a `ds-mode` cookie.
- **Contrast gate:** 19 text and UI pairs must meet WCAG AA in Default (both modes) and in every tenant system before it can be published. There are no exceptions.

## Adding a built-in source

The platform ships one built-in system. To add another source (for example a vendor's), add `sources/<name>/{base,light,dark}.tokens.json`, write `src/adapters/<name>.ts` mapping it to every root canonical token (derivable tokens are filled automatically), and register it in `themeSources` in `src/adapters/index.ts` and in `presetList` in `src/index.ts`. Components don't change. Tenants do not need this: they are Studio data.
