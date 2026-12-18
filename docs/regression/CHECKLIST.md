# Regression checklist

The full regression for this repo, from a clean slate to live smoke checks. Every gate must be green before a release, and after any change that touches shared packages (`@ds/tokens`, `@ds/engine`, `@ds/react`, `@ds/lit`, `@ds/embed`, `@ds/embed-auth`, `@ds/token-compiler`) or app wiring.

When asked to **"run regression"**, AI agents follow the `run-regression` skill (`.claude/skills/run-regression/SKILL.md`), which executes this checklist with parallel agents and fills in the report at the end.

Commands are PowerShell on Windows; they work the same in bash. Expected counts are the baseline as of `main` at the time this file was last updated. A **lower** count is a regression, unless tests were deliberately removed. A higher count is fine; update the baseline here.

## Phase 0: Clean slate (sequential)

| # | Step | Command | Pass when |
|---|---|---|---|
| 0.1 | Record the starting point | `git status -sb` and `git log --oneline -1` | Note the commit and any uncommitted changes in the report. Don't discard user changes. |
| 0.2 | Stop every platform server and orphan, remove build outputs | `pnpm clean:slate --outputs` | Ends with `[clean-slate] clean`. `BLOCKED` means a foreign process holds a platform port: stop and report. |
| 0.3 | Reinstall exactly from the lockfile | `pnpm install --frozen-lockfile` | Exit 0, no lockfile changes. |
| 0.4 | Browsers present | `pnpm playwright:install` then `pnpm --filter embed-fixture exec playwright install firefox webkit` | Exit 0. |

## Phase 1: Build, types, unit tests (sequential; everything else depends on it)

| # | Step | Command | Pass when |
|---|---|---|---|
| 1.1 | Tokens from source | `pnpm tokens` | One line `system default`, then `css    all.css  1 design systems bundled`. |
| 1.2 | Typecheck (runs every `build`, incl. `next build`) | `pnpm typecheck` | `Tasks: 19 successful, 19 total`. |
| 1.3 | Unit, browser-mode, conformance and contract tests, plus embed size budgets | `pnpm test --force` | `Tasks: 17 successful`, and the per-package counts below. |

Baseline unit test counts (`pnpm test --force`):

| Package | Tests | Covers |
|---|---|---|
| `@ds/tokens` | 46 | canonical contract, derive rules, identity adapter, frozen format, store (incl. `listSystems`, `removeSystem`), tenant over Default, WCAG for Default × mode |
| `@ds/platform-client` | 110 | tenant catalogue client: config, fetch and validation, Vite plugin, browser helpers, several systems per tenant, plain-Node loading, real compiled artifacts |
| `@ds/token-compiler` | 203 | importers, sanitizer and fuzz, mode generator, 200-seed WCAG corpus, publish gate, byte parity, the reusable vendor converters (rules engine, safe zip reader, registry, Material 3 and Fluent 2 rule tables and their errors, the converter CLI in process), DTCG value conversion, the stylesheet parser |
| `@ds/engine` | 33 | core, React provider, server helpers (incl. the `ds-system` cookie), embed theming (jsdom + real Chromium) |
| `@ds/react` | 36 | Button, Input, Card behaviour and accessibility |
| `@ds/lit` | 154 | web components in Chromium, by atomic tier: forms, labels, keyboard, scoped registries, RTL, tenant checks (`expectTokenDriven`: a part follows a token in Default and in a second system), an icon name the registry does not have drawn as the component's default |
| `@ds/embed` | 293 | protocol, config (incl. lenient reading: an invalid attribute is its default, named; an unused custom welcome colour ignored; the rules the Studio preview shares (launcher label, welcome heading, Escape); the trigger, corner, launcher, chat bar and card (`data-trigger`, `data-corner`, `data-launcher-*`, `data-chatbar-*`), the unread badge (`data-badge-*`), image URLs, the welcome team and quick-reply lists, the chat backend's feature switches, the composer limit and welcome clamp, the Studio's snippet attributes and the shared choices and defaults), origin, session, server helpers, the loader, the launcher widget (panel frame, origin checks, tokens, greeting, the phone-sized layout) and the panel (session exchange, views, overlays, transcript, image crop) in jsdom; then **size-limit** |
| `@ds/embed-auth` | 129 | mint and verify, several systems per tenant, secrets, keys and rotation, rate limits, replay, handlers |
| `@ds/conformance` | 68 | one implementation per runtime, no hardcoded colours, tokens only, Tailwind (incl. an app's own token-only `@utility` classes), logical properties, Lit rules, the component contract (incl. the Lit-only chat launcher API), `var()` fallbacks equal to derive rules |
| `dashboard` | 345 | the chat widget preview's window kept equal to the embed's frame and shell (and its phone layout), route handlers (`/ds`, `/fonts`, `/studio/fonts`, `/embed/v1`), the proxy, robots, request tenant and cookies, storage and embed platform setup, Studio repository (an unreadable embed settings file set aside and read as empty, failing closed), actions, zip import of a design tool export, update and delete of tenants and design systems (a deleted variant's widget settings go with it), design-system variants, publish order, locks (a token and a heartbeat: a slow holder keeps its lock), fonts, embed registry, startup validation (the production server listens on loopback by default; a release build refuses every test-only flag), GitHub, Google (Material 3) and Microsoft (Fluent 2) onboarding inputs, the reusable Material 3 and Fluent 2 converters and the progress-registry contract, the tenant catalogue and its token rules, the themes gallery data, the Chat widget tab (the old form's catalogue: every old config path once, every setting editable once, canonical tokens only; validation by the loader's readers plus https-only image and link addresses on save, what an empty field reads as, the escaped snippet, save and reset (confirmed) under the lock, a lock timeout's own message, per-tenant actions) |
| `lab` | 35 | app shell, Tenant picker and conditional Theme selector, Settings, Token Inspector, Parity page, platform tenants (tenant scope, notice) |
| **Total** | **1282** | |

Size budgets (printed by `@ds/embed` test; gzip):

| Bundle | Budget | Baseline |
|---|---|---|
| `loader.js` | ≤ 15 kB | 3.8 kB |
| Launcher chunk (incl. Lit) | ≤ 35 kB | 32.66 kB |
| Panel | informational | 64.4 kB |

## Phase 2: Packaging (independent of each other; may run in parallel after Phase 1)

| # | Step | Command | Pass when |
|---|---|---|---|
| 2.1 | npm tarballs install, import and type-check | `pnpm pack:check` | Exit 0 (needs network). |
| 2.2 | Private shadcn registry builds | `pnpm registry` | Exit 0, `packages/react/public/r/*.json` written. |
| 2.3 | Both Storybooks build (React and Lit, separate outputs) | `pnpm storybook:build` | Exit 0; two `Output directory` lines. "use client" directive warnings are noise. |

## Phase 3: End-to-end suites (parallel-safe: distinct ports; run after Phase 1)

| # | Suite | Command | Ports | Baseline |
|---|---|---|---|---|
| 3.1 | Lab: theming + AT-13 parity matrix (Default, a published tenant and its variant × 2 modes × 2 directions) + axe, and platform tenants (stub platform, all-tenants and tenant-scoped labs, Theme selector) | `pnpm playwright` (with `LAB_E2E_PORT=5275` when `pnpm platform` holds 5173) | 5173 (or `LAB_E2E_PORT`), 5273, 5274, 5280 | **72 passed** |
| 3.2 | Dashboard: SSR first paint, tenants, Studio, embed platform, startup refusals (incl. a release build, built in the run, refusing every test-only flag), GitHub, Google and Microsoft onboarding golden flows, progress registry viewer, tenant catalogue and themes gallery, design-system variants (Studio, Settings picker, embed, gallery), update and delete of a tenant and a design system, zip import of a design tool export, the Studio's Chat widget tab (the old form's tabs, accordions and every old control except the looks the tokens control, the docked live preview in light/dark, desktop/mobile and zoom, save, reset, escaping, per-tenant, no JavaScript, axe) and its snippet driving the real widget (the launcher, and the chat card in the start corner; the preview and the real widget draw the same launcher, hint, greeting and welcome card for the same saved settings, and in dark mode paint the same colours, the welcome card in its custom dark colours), snippets copied with their copy button, the Customisation page pinned with only its form scrolling and its preview fitted (served hidden until fitted) | `pnpm dashboard:e2e` | 3100–3102 | **93 passed** |
| 3.3 | Embed fixture: AT-14 hostile host, AT-15 auth, fonts, strict CSP, launcher hint, greeting, chat window settings, phone-sized screens; Chromium + Firefox + WebKit | `pnpm embed:e2e` (a fixture server already on 5174/5175, e.g. from `pnpm platform`, is reused and runs ITS code: stop it or set `EMBED_HOST_PORT`/`EMBED_CDN_PORT`) | 5174–5175 | **159 passed, 3 skipped** (WebKit native scoped registries ×2, WebKit Tab) |

Rules:
- A failure is first re-run **alone** (the single test, with `--retries=0`) to separate a load-related flake from a regression. Report both runs. A test that fails twice is a regression.
- After 3.1, `git status apps/lab/screenshots`. Changed PNGs with no visible difference are anti-aliasing noise: revert with `git checkout -- apps/lab/screenshots`. A visible change is a finding.
- Never edit tests or code to make a regression run pass. Report instead.

## Phase 4: Live platform smoke (sequential, after Phase 3)

| # | Step | Command | Pass when |
|---|---|---|---|
| 4.1 | Start everything in the right order | `pnpm platform` (keep running; in the background for agents) | Prints `ready` for lab, dashboard, fixture, storybook. |
| 4.2 | HTTP smoke | `pnpm smoke` (export `DS_CATALOG_TOKEN`, the one `pnpm platform` was started with, to also check the catalogue in the lab and both Storybooks) | `smoke: 11/11 passed` (`14/14` with the token). |
| 4.3 | Visual spot checks (browser) | Lab `/` and `/parity` in Default + Dark and in a published tenant (Tenant picker; the Theme selector appears only for a tenant with two systems); dashboard `http://github.localhost:3000/` (run `pnpm --filter dashboard onboard:samples` first; GitHub, its own brand); `http://localhost:5174/hostile.html` (launcher looks like on `clean.html`, panel opens signed in); Storybook `:6006` and `:6007` (the toolbar **Tenant** menu lists the Studio tenants after a refresh); the lab **Tenant** picker; `http://localhost:3000/studio/themes` | Each renders with its design system; no console errors. |
| 4.4 | Stop everything | `pnpm clean:slate` | Ends with `[clean-slate] clean`, ports free. |

## Phase 5: Report

Fill this in (in chat, and in `test-results/regression-report.md`, which is gitignored):

```markdown
# Regression report — <date> — <commit>

Overall: GREEN | RED

| Phase | Gate | Result | Evidence |
|---|---|---|---|
| 0 | clean slate / install / browsers | ✅ | clean; frozen lockfile |
| 1 | tokens / typecheck / unit | ✅ | 19/19 typecheck; 904 tests; budgets 1.27 / 16.89 kB |
| 2 | pack:check / registry / storybook:build | ✅ | |
| 3 | lab e2e / dashboard e2e / embed e2e | ✅ | 70 / 57 / 114 (+3 skipped) |
| 4 | platform / smoke / visual | ✅ | 11/11 (14/14 with the token) |

Findings (regressions, flakes with re-run evidence, baseline changes):
- …
```

GREEN means every gate passed, with counts at or above the baseline and any flake shown to pass when re-run alone. Anything else is RED, with the failing command, its output and the likely cause.
