# Acceptance Tests

> **Amended by [proposal 001](docs/proposals/001-lit-and-shadcn-component-libraries.md)** (§6, §7.1). AT-1–3 are per runtime; AT-4–9 are restated for the lab; AT-13–17 are new. AT-18 (Studio onboarding, the Phase 4 exit criterion) and AT-19 (production startup) were added while building the Studio and the embed platform. All are implemented.

## Status

Test counts are kept in one place: the baselines in [docs/regression/CHECKLIST.md](docs/regression/CHECKLIST.md). The embed suite skips 3 tests in WebKit (no constructible scoped registry).

> **Update (2026-11-21):** the Material 3 and Fluent 2 presets and the fixture tenants were removed (see [DECISIONS.md](DECISIONS.md)). Statements below about three presets, `acme--material3`-style ids or a vendor contrast exception are history; the current rules are in the entries for AT-4–9, AT-13 and the contrast section.

| AT | Status | Evidence |
|---|---|---|
| 1–3 | **Implemented** for `react` (`@ds/react`) and `lit` (`@ds/lit`) | `packages/conformance/test/architecture.test.ts` ("single implementation"), registry in `packages/conformance/src/libraries.ts`; contract tokens in `test/contract.test.ts` |
| 4–9 | **Implemented** | `apps/lab/e2e/theming.spec.ts` (screenshots in `apps/lab/screenshots/`) |
| 10–12 | **Implemented** for both runtimes and the embed | `packages/conformance/test/architecture.test.ts`, `test/tailwind.test.ts` (React/Tailwind), `test/lit.test.ts` (Lit and embed styles) |
| 13 | **Implemented** | `apps/lab/e2e/parity.spec.ts` (Default, plus a published tenant and its variant on the stub platform, × 2 modes × LTR/RTL, plus axe); the `/parity` page in `apps/lab/src/pages/Parity.tsx` with `src/parity/specimen.ts`; `apps/lab/src/pages/Parity.test.tsx` |
| 14 | **Implemented** | `apps/embed-fixture/e2e/embed.spec.ts` ("AT-14": native and fallback registries × LTR and RTL, in Chromium, Firefox and WebKit; the native variant skips on WebKit); `packages/lit/test/scoped-native.browser.test.ts`, `scoped-fallback.browser.test.ts`; `packages/engine/test/embed.browser.test.ts` |
| 15 | **Implemented with real auth** | `apps/embed-fixture/e2e/embed.spec.ts` ("AT-15: iframe panel", "AT-15: embed auth (origin-bound JWT)"); `apps/dashboard/e2e/embed.spec.ts` (against the dashboard platform); `packages/embed-auth/test/*.test.ts`; `packages/embed/test/{protocol,origin,session,server}.test.ts` |
| 16 | **Implemented** | `apps/dashboard/e2e/dashboard.spec.ts` |
| 17 | **Implemented** | `packages/token-compiler/test/*.test.ts`; `packages/tokens/test/pipeline.test.ts` |
| 18 | **Implemented** | `apps/dashboard/e2e/studio.spec.ts`, `apps/dashboard/e2e/systems.spec.ts` (variants); `apps/dashboard/e2e/github-onboarding.spec.ts`, `google-onboarding.spec.ts` and `microsoft-onboarding.spec.ts` (the golden flow for the three worked examples, the last one also checking React and Lit in light and dark, see [docs/onboarding](docs/onboarding/GOLDEN-FLOW.md)); `apps/dashboard/test/{studio,actions,fs-repository,versions,fonts,recompile,tenants}.test.ts` |
| 19 | **Implemented** | `apps/dashboard/e2e/startup.spec.ts`; `apps/dashboard/test/config.test.ts` |
| Catalogue (after 19, not numbered) | **Implemented** | `apps/dashboard/e2e/catalog-and-themes.spec.ts` (`GET /api/design-systems` auth and shape, `/studio/themes`); `apps/lab/e2e/platform-tenants.spec.ts` (stub platform, tenant-scoped labs, Theme selector); `packages/platform-client/test/*.test.ts` (validation, Vite plugin, browser helpers); see [docs/integration/platform-catalog.md](docs/integration/platform-catalog.md) |

## Components (`packages/conformance`, registry-driven)

1. Single Button implementation exists **per runtime library** (one React, one Lit), and none in `apps/*/src`.
2. Single Input implementation exists **per runtime library**, and none in apps.
3. Single Card implementation exists **per runtime library**, and none in apps.

The React components are `packages/react/src/components/ui/{button,input,card}.tsx`. The Lit ones are `DsButton` (`atoms/button/ds-button.ts`), `DsInput` (`atoms/input/ds-input.ts`) and `DsCard` (`atoms/card/ds-card.ts`) under `packages/lit/src`.

## Lab switching (`apps/lab`)

The lab has one **Tenant** picker (Platform plus the tenants of the platform catalogue) and the mode switcher, and a **Theme** selector that appears only when the selected tenant has more than one design system. The choice maps to one compiled system id (`default`, a tenant's id, or `<tenant>--<variant>`), applied as `data-ds-system` plus `data-ds-mode`.

The original AT-4–9 were written for three presets. With one built-in system they are restated as follows (as built in `apps/lab/e2e/theming.spec.ts` and `platform-tenants.spec.ts`):

4. System switch without reload: `data-ds-system` changes (Platform to a published tenant, and between a tenant's systems through the Theme selector), and the computed brand colour changes. The choice persists across a reload.
5. Tenant switch without reload: same assertions as AT-4.
6. Default screenshot generated.
7. Dark screenshot generated.
8. A screenshot per published tenant system generated.
9. Screenshots are visually different.

(The "Material" and "Fluent" screenshots no longer exist.)

## Static rules (per runtime)

10. No hardcoded colors.
11. No Material tokens in components.
12. No Fluent tokens in components.

Conformance also enforces, for both runtimes, the embed and the apps: canonical `--ds-*` names only, no length literals in component styles, logical properties only, every Tailwind class compiles, no arbitrary/opacity/palette classes, a token-only Tailwind theme (plus allow-listed breakpoints and containers), token-only `@theme`/`@utility`/`@apply` in app CSS, no length literals in app inline styles, no inline styles, `styleMap`, `unsafeCSS` or style writes in Lit and embed code, and no Radix.

## New

13. **Runtime parity.** The lab renders the contract specimen in React and Lit for every system in the matrix (Default, and on the lab that reads the stub platform, a published tenant and its variant) × mode × LTR/RTL. Computed colours, radius, height and focus ring are equal; axe passes on both.
    - *Done:* `/parity` renders every Button variant × size plus disabled, the Input (label, hint, required, error, disabled) and the Card (title, subtitle, actions, footer) from one specimen description. The matrix compares computed paint, logical borders, radii, height, logical padding, typography and direction on the element that paints (Lit through its shadow root), plus the keyboard focus ring, and runs axe (WCAG 2.2 A/AA) per system × mode in both directions. No runtime differences. The axe runs found `color.foreground.3` hint text below AA in light themes (then Default and Material 3); that was fixed in the tokens, and `contrastPairs` now gates `foreground.3`.
14. **Hostile host.** `apps/embed-fixture` has aggressive body typography and colour, colliding `--ds-*` on `:root`, a rule targeting the widget tag directly, a host `ds-button`, a same-named `@font-face`, `html { font-size: 10px }`, and RTL. The element-clipped screenshot matches the clean page within `maxDiffPixelRatio` 0.001, and computed styles are equal. Runs with native scoped registries and again with them hidden.
    - *As built:* there is no polyfill. Without native scoped registries, internal tags are defined globally under random per-page aliases, and nothing on the host page is patched. The suite also covers sabotaged hosts (overridden `fetch`, `define` and `attachShadow`, a polluted `Object.prototype`) and checks that no polyfill is requested.
15. **Iframe panel.** Launcher and panel tokens are equal. Messages from foreign origins or with wrong schemas are ignored. An expired or origin-mismatched JWT is rejected.
    - *Done:* equal tokens and mode propagation (also before the panel is ready); foreign-origin, same-page, invalid-schema and non-parent messages ignored; a valid JWT from the host backend authenticates and never appears in a URL, console or storage; an expired JWT is rejected and a refresh succeeds; a replayed token is refused (single-use `jti`) and the refresh recovers; JWTs for another allowed origin, with a tampered signature, the wrong audience or the wrong tenant are rejected; no token shows "Sign-in required" accessibly; a non-allow-listed origin gets no panel (`frame-ancestors`) and no session; strict CORS, bounded bodies and public-only JWKS; `panel.html` only under its canonical path, uncached, always with its CSP; secrets and signing keys never served. Against the dashboard: a Studio-issued secret authenticates, a wrong secret is 401, a foreign origin 403, a revoked key mints nothing and its earlier tokens are refused. Keyboard, axe, web fonts and strict-CSP hosts (zero violations) are tested alongside.
16. **SSR first paint.** The first HTML response contains `data-ds-system`, `data-ds-mode` and the `tokens.css` link. With emulated `prefers-color-scheme: dark` and mode=system, `data-ds-mode` is `dark` before the first `requestAnimationFrame`. With JavaScript disabled and an explicit mode cookie, the page renders in the correct mode.
    - *Done:* each host (`localhost`, and the e2e-registered `acme.localhost`, `globex.localhost`) is server-rendered with its system and versioned `tokens.css` link. With no cookie, `data-ds-mode` is omitted and the inline `systemModeScript` resolves it before the first frame. An explicit `ds-mode` cookie is rendered on `<html>` by the server and works with JavaScript disabled. Without JavaScript, `system` mode follows `prefers-color-scheme` through `tokens.css` alone. Spoofed tenant headers are ignored on every route. `/ds` serves immutable versions and a 60 s `current.json`.
17. **Compiler publish gate.** The gate rejects incomplete, mistyped, `rem` or low-contrast input and malicious payloads (sanitizer fuzz tests). Authored values survive regeneration. Default × mode and ≥ 200 random seeds × mode either pass WCAG AA or yield a passing suggestion.
    - *Done:* `compile.test.ts` (sanitizer, type and completeness errors; `rem`, invalid and reserved ids, unknown presets; authored and pinned values survive regeneration; suggestions and the joint fix plan pass; `publish` compiles and gates itself, so a forged result cannot publish; `compileBuiltIn` is byte-equal to the static build for the built-in system); `sanitize.test.ts` (3,000 random payloads per type); `security.test.ts` (alias and `var()` expansion caps, input limits, prototype keys, surrogates); `generator.test.ts` (200 random seeds × both modes); `pipeline.test.ts` (Default × mode).
18. **Studio onboarding** (Phase 4 exit). A tenant onboards end to end from a Figma DTCG export and, separately, from brand basics, and the Studio is reachable only where it should be.
    - *Done:* brand basics with a live React and Lit preview in both modes, then publish, and the host renders the new brand; a Figma-style DTCG export (light and dark with aliases), mapping of unmapped tokens, publish; a shadcn import that fails the gate is blocked until "Apply all fixes"; rollback moves the pointer and the pages render the previous version; a font upload requires the licence attestation, stays private until publish, and the pages use the namespaced family; axe (WCAG 2.1 A/AA) on the Studio pages in error and success states; unregistered hosts, bare IPs and spoofed `Host` get a 404 on `/studio` and on Server Action POSTs; tenant management only on the admin host; forms work without JavaScript and never put input in the URL; the embed snippet uses the tenant's stable own system id after its first publish. `systems.spec.ts` adds a variant: **New design system**, publish, the Theme selector and Settings picker, the embed panel and catalogue, and a 404 for a system the tenant does not own.
19. **Production startup.** A production server with an unsafe configuration exits at start instead of serving, and never prints key material.
    - *Done:* `startup.spec.ts` runs `next start` with `NODE_ENV=production` on a real origin with the unauthenticated Studio, with a test-only flag, and without `TRUSTED_PROXY_HOPS`; each exits non-zero with its `[startup]` message, and the output never contains the private key. A release build (built in the test without `DS_E2E_BUILD=1`) exits at start with every test-only flag, a loopback origin and the switch set at run time. `config.test.ts` covers the rules themselves (required `PLATFORM_ORIGIN`, `EMBED_SIGNING_JWK` and `TRUSTED_PROXY_HOPS`, test-only flags only on a loopback `PLATFORM_ORIGIN`).

## Contrast pairs (WCAG AA)

`contrastPairs` in `packages/tokens/src/contrast.ts`, checked for Default × mode and by the publish gate:

| Foreground | Background | Min |
|---|---|---|
| `color.foreground.1` | `color.surface.canvas` | 4.5 |
| `color.foreground.1` | `color.surface.card` | 4.5 |
| `color.foreground.2` | `color.surface.card` | 4.5 |
| `color.foreground.2` | `color.surface.canvas` | 4.5 |
| `color.foreground.1` | `color.background.1` | 4.5 |
| `color.foreground.3` | `color.surface.canvas` | 4.5 |
| `color.foreground.3` | `color.surface.card` | 4.5 |
| `color.foreground.3` | `color.background.1` | 4.5 |
| `color.foreground.on-brand` | `color.brand.background` | 4.5 |
| `color.foreground.on-brand` | `color.brand.background-hover` | 4.5 |
| `color.foreground.on-brand` | `color.brand.background-pressed` | 4.5 |
| `color.brand.foreground` | `color.surface.card` | 4.5 |
| `color.status.danger.foreground` | `color.surface.card` | 4.5 |
| `color.status.danger.foreground` | `color.status.danger.background` | 4.5 |
| `color.status.success.foreground` | `color.surface.card` | 4.5 |
| `color.status.warning.foreground` | `color.surface.card` | 4.5 |
| `color.brand.stroke` | `color.background.1` | 3 |
| `color.stroke.accessible` | `color.surface.card` | 3 |
| `color.focus.stroke-outer` | `color.surface.canvas` | 3 |

There are no exceptions: `vendorContrastExceptions` is empty. The only one (Fluent 2 dark danger text on card, 4.16:1) went with the Fluent 2 preset; the `VendorTrust` mechanism remains for a future vendor source. See [DECISIONS.md](DECISIONS.md).
