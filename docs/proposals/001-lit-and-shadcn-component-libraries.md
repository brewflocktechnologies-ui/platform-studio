# Proposal 001 (v3): Bring-your-own design system on React (shadcn) and Lit

> **Note (2026-11-21):** the Material 3 and Fluent 2 presets, fixture tenants and the Fluent contrast exception described below were later removed; see the ADR "One default design system per tenant" in [DECISIONS.md](../../DECISIONS.md). This document is kept as written.

**Status:** v3, accepted and **fully implemented** (phases 0a–5, plus the dashboard as the embed platform and the production hardening; see §11, "Implementation log") · **Date:** 2026-11-20
**Inputs:** research on Lit, shadcn and the repo's constraints, plus a fact-check (v1–v2). For v3, an independent plan review against the repo and a primary-source verification of every external claim (§11).
**Convention:** *unverified* marks claims we could not confirm from a primary source.

## 0. Decisions so far

| Topic | Decision |
|---|---|
| Dashboard | **Next.js 16** with `@ds/react` (shadcn/ui on **Base UI**) |
| Chat widget and embeddables | **Lit** web components on third-party pages. **Hybrid isolation:** shadow-DOM launcher plus an iframe conversation panel on our origin |
| Tenants | **Bring their own design system (BYODS).** The platform maps it, generates whatever is missing (any mode, or everything from a seed), contrast-gates it, versions it and publishes it |
| Component rule | **One implementation per component per runtime** (spec amendment approved). `@ds/components` is retired |
| shadcn customisation | Keep shadcn's shape. Make its scales token-driven. Fork only core components where shadcn's vocabulary is too thin (§4) |
| Presets | Default / Material 3 / Fluent 2 are offered as **templates plus a seed wizard** |
| `apps/web` | Becomes the internal **lab** (`apps/lab`) |
| Upgrades | React 19 and Style Dictionary 5 in Phase 0 |
| Storage and CDN vendor | Deferred behind a `DesignSystemStore` interface |
| Embeds and dashboard (§10) | Browser floor: last 2 evergreen versions + Safari/iOS ≥ 16.4 + Firefox ESR, with the polyfill. Cache Components off. Radix banned. Origin-bound, backend-minted JWT |

## 1. Goal

A tenant brings its design system in any form: DTCG, Figma, Tokens Studio, a shadcn theme, Material/Fluent, or brand basics alone. The platform turns it into a **complete canonical design system for light and dark**, checks it, versions it and publishes it. From that point:
- **The Next.js dashboard** paints the tenant's design system on the first frame, in light, dark or system mode, and can switch mode without a reload.
- **The Lit chat widget and embeds** render identically on any host page, whatever that page's CSS.
- **React and Lit** are held to one component contract by contrast and parity gates.
- **The canonical layer** can grow without breaking tenants who published earlier.

## 2. Architecture

```
 tenant sources ─► @ds/token-compiler (pure TS)
   DTCG 2025.10      import → sanitize/normalize → map to canonical → generate missing modes
   Figma/TS          → fill gaps (derive rules / extends base) → validate (allow-list, types,
   shadcn CSS          completeness, WCAG gate) → emit
   M3 / Fluent       emit (frozen format, §2.3): tokens.css (all modes) · tokens.json · manifest.json
   seed basics                     │
                                   ▼
 DesignSystemStore (interface; fs impl first)   immutable  /ds/{system}/{version}/…
                                                pointer    /ds/{system}/current.json (short TTL)
                                   ▼
 @ds/engine   core (no React) · react (attribute toggling) · next (server helpers) · embed (shadow-root apply)
          ▼                              ▼
 @ds/react (shadcn + Base UI)     @ds/lit (Lit 3) ─► @ds/embed (loader + iframe panel bundles)
          ▼                              ▼
 apps/dashboard (Next 16)         third-party host pages
 apps/lab (internal)              apps/embed-fixture (hostile-host test page)
 apps/storybook (React host, composes the web-components Storybook from packages/lit)
```

### 2.1 Canonical contract as a versioned public API
- `canonical.ts` gains `canonicalVersion` (semver). **Every token has either a `derive` rule or an `extends`-base fallback.** Root tokens such as `brand.background` and `font.family.base` cannot be derived, so they fall back to the base.
  - Illustrative rules: `size.input-height ← size.control-height`, `surface.raised ← surface.card`.
- **Minor versions only add tokens.** Each new token needs a derive rule or a fallback. Every published tenant is then recompiled into a **new patch version**, so no tenant breaks.
- Deprecations are aliases, kept for one major. Moving to a new major is opt-in per tenant.
- **Tokens to add:**
  - `size.unit` (density base for Tailwind `--spacing`);
  - `font.family.*` roles;
  - motion: `duration.*` and `easing.*`;
  - status borders and hover for success/warning (missing today);
  - chat semantics such as `surface.message-own` and `surface.message-other`, added as the widget needs them.
- **Later:** an optional component tier (`button.radius`, `input.height`) that aliases semantic tokens by default.
- **Facts checked against the repo:**
  - All canonical dimensions are px, which the no-`rem` rule relies on.
  - Hover and pressed tokens already exist for brand, `background.1` and subtle.
  - Success and warning have foreground and background tokens, but no border or hover tokens.

### 2.2 Tenant design-system model and mode generation
```ts
DesignSystem {
  id: 'acme' | 'material3' | …, version: '2026.11.3', canonicalVersion: '1.4.0',
  extends: 'fluent2' | 'material3' | 'default',
  source: { format: 'dtcg' | 'figma' | 'tokens-studio' | 'shadcn-css' | 'seed', payload, mapping? },
  modes: { light: ModeSource, dark: ModeSource },     // every system always gets both
  status: 'draft' | 'published', contrastReport, publishedAt
}
ModeSource    = 'authored' | 'generated' | 'mixed'
ResolvedToken = { value, origin: 'authored' | 'generated' | 'derived' | 'base',
                  generator?: { rule, inputs, mcuSpecVersion } }   // regeneration is reproducible
```

**Tenants provide what they have; the platform generates the rest.** Any one of these tiers is enough:

| Tenant provides | Platform does |
|---|---|
| Full design system with light **and** dark | Map → fill gaps → gate → publish |
| Full design system, **light only** | The above, plus **generate dark** |
| shadcn theme or Material/Fluent setup | Adapter → then as above |
| **Brand basics only** (primary colour, optional secondary/neutral, font, corner style, density) | Generate everything: tonal ramps, light + dark, status, focus, surfaces, type scale, spacing |

- **Mode generator:**
  - Brand and neutral colours become perceptual tonal ramps (HCT via `@material/material-color-utilities` 0.4.0, where `SpecVersion` is `'2021'|'2025'|'2026'`). We pin the newest spec when Phase 1 starts and record it per version.
  - Each mode picks tones by role.
    - **Light:** a strong brand fill on near-white surfaces.
    - **Dark:** a lighter brand tone for text and strokes, a fill that still keeps white `on-brand` text readable, and dark surfaces. This automates what we hand-wrote for Acme and Globex dark.
  - "Dark from authored light" maps each authored colour to its dark-role tone on the same ramp.
  - Fluent offers no published package that turns one colour into a `BrandVariants` ramp. We **port the ramp algorithm** from Fluent's open-source Theme Designer, or use our HCT ramp.
  - Modes are a list in the pipeline, so a high-contrast or dimmed mode can be added later.
- **Precedence:** authored > generated > base > derived (derive rules only fill true gaps; refined in Phase 0b, see DECISIONS.md). Regeneration only rewrites tokens that were not authored. A tenant can pin any value, which makes it `authored`.
- **A compiled design system is a complete canonical set per mode.** The runtime no longer layers theme ⊕ tenant. Presets are design systems too (ids `default`, `material3`, `fluent2`).
- **Importers:**
  - DTCG **Format and Resolver 2025.10**: the report header says "Final Community Group Report, 28 October 2025", and the same report also defines a **Color** module. The Resolver's contexts map to our modes.
  - Figma: native export is partial (*unverified*), so we accept its DTCG export or a plugin's.
  - Tokens Studio: both its legacy format and DTCG.
  - shadcn theme CSS: parsed, never passed through.
  - The existing M3 and Fluent adapters.
- **Publish gate:**
  1. **Security allow-list** (§3.3).
  2. Type and unit checks: px only, no `rem`, because host-page `rem` leaks into embeds.
  3. Completeness.
  4. **WCAG AA** on `contrastPairs` in every mode. Failures block publishing, and the Studio suggests the nearest passing tone on the same ramp.
  - **Vendor exceptions** (e.g. Fluent dark danger text at 4.16:1) apply **only to tokens whose origin is `base` from an unmodified preset**. Elsewhere the generator substitutes the nearest passing tone, so Fluent-based tenants aren't blocked.
- **Contrast gate upgrades** (Phase 1):
  - `luminance()` accepts only 6-digit hex today (`contrast.ts:9-12`). All colours are normalised to sRGB hex at import, with OKLCH/HSL/RGB parsing, so shadcn v4 OKLCH themes work.
  - New pairs added to `contrastPairs`:
    - `on-brand` on brand hover and pressed;
    - success and warning text on card and on their own backgrounds;
    - danger text on the danger background;
    - `foreground.2` on canvas;
    - `stroke.accessible` against surfaces (3:1);
    - chat bubble text.
- **Compile when a version is saved, never per request.** Style Dictionary 5.8's in-memory API (`formatAllPlatforms`, a memfs `volume`) runs in a Node worker. The output is written once to the store.

### 2.3 Frozen output format and delivery (decided in Phase 0, so later phases can run in parallel)
- **Per version:**
  - `tokens.css`: **all modes in one file**, scoped `[data-ds-system="acme"][data-ds-mode="light|dark"] { --ds-…: … }`. It is never `:root`-only, so Storybook, the lab and the Studio's side-by-side previews can scope it to any element.
  - `tokens.json`: resolved maps per mode, for embeds and the engine.
  - `manifest.json`: id, version, `canonicalVersion`, provenance summary and contrast report.
- **One attribute** replaces the theme × tenant pair: `data-ds-system`. In the lab, today's theme and tenant switchers map to the compiled fixtures `acme--fluent2`, `material3` (platform = the bare preset) and so on (§7.1).
- **Caching:**
  - `/ds/{system}/{version}/*` is immutable (`Cache-Control: max-age=31536000, immutable`).
  - `/ds/{system}/current.json` points at the published version, with a short TTL (60 s) and `stale-while-revalidate`.
  - Rollback moves the pointer.
  - An automatic recompile on a canonical minor publishes a new patch version and then moves the pointer.
- **`DesignSystemStore`:** `saveDraft`, `publishVersion`, `getVersion`, `setCurrent`, `assetUrl`. The filesystem implementation comes in Phase 0. The vendor is chosen before Phase 4.

## 3. Runtimes

### 3.1 Next.js dashboard (`apps/dashboard`, `@ds/react`)
- **Stack:** Next **16.4**, React **19.3**, Tailwind **4.3** (`@tailwindcss/postcss`), `shadcn` 4.23 (`init -t next -b base`), `@base-ui/react` 1.9. Sources live under `src/app`, so the architecture scans cover them.
- **Tenant resolution:** `proxy.ts` (Next 16's name for middleware; it runs on Node) resolves the tenant from the host and reads `current.json`. The pointer is cached in memory with the same TTL.
- **First paint:**
  - The root layout renders `<html data-ds-system data-ds-mode>` plus `<link rel=stylesheet href=".../{version}/tokens.css">`, which carries both modes.
  - The mode preference is stored in a cookie.
  - `mode=system` keeps a tiny inline script, adapted from `colorModeInitScript`, that resolves `prefers-color-scheme` before first paint.
  - Toggling mode only flips `data-ds-mode`, with no reload and no new request.
- **Rendering:**
  - Reading headers and cookies in the root layout makes routes dynamic (**without** Cache Components; with `cacheComponents` on, it must sit inside `<Suspense>` or it errors). This is acceptable for an authenticated app (§10.2).
  - Static and marketing routes live in a separate route group on a preset.
- **`@ds/engine/react` in document scope only toggles attributes.** It never writes inline token values to `<html>`, which would fight the server CSS during hydration.
  - Studio drafts are previewed by injecting the draft's `tokens.css` into a scoped preview container, never via the CDN.
- **No `next-themes`:** latest 0.4.6 (2025-03-11), localStorage only, no server awareness.

### 3.2 Lit embeds (`@ds/lit`, `@ds/embed`)
- **Isolation from the host page:**
  - Host rules beat `:host` rules for normal declarations. For example, `ds-chat-widget { --ds-color-brand-background: red }` on the host page wins over the component's `:host` styles.
  - So **tokens and resets are written on an inner `.ds-root` inside the shadow root**, never on `:host`.
  - `.ds-root` sets the full resolved token set from `tokens.json` and explicitly resets `font`, `color`, `line-height`, `letter-spacing`, `text-align`, `text-transform`, `white-space` and `word-spacing`. It does **not** use `all: initial`: that doesn't reset custom properties anyway, and it would reset `display` to `inline`. *(As built: `.ds-root` does start from `all: initial` and re-declares tokens, font, colour, `display`, `color-scheme`, cursor and visibility; see §11.)*
  - It does **not** reset `direction` (§3.4).
  - Styles go in through constructable stylesheets, with a `<style>` fallback for strict-CSP hosts (§3.3).
  - The mode comes from widget config or `prefers-color-scheme`, never from host attributes.
- **Scoped custom element registries:**
  - Supported in Chrome/Edge 146, Safari 26.0 and Firefox 159 (released 2026-10-27). They became **Baseline in Oct 2026**, which is very recent.
  - Internal elements are registered in a scoped registry, so two embeds, two versions, or a host's own `ds-button` can't collide.
  - Lit 3.3.3 has no built-in support, and `@lit-labs/scoped-registry-mixin` (2025) is stale. We write a ~30-line `ScopedElementsMixin`.
  - The polyfill (`@webcomponents/scoped-custom-element-registry`, pre-1.0) is **load-bearing** for pre-2026 browsers (Firefox ESR, iOS < 26, frozen enterprise Chrome). It is loaded only when the feature is missing and tested in AT-14 (§10.1). *(As built: no polyfill. Without native scoped registries, internal tags get random per-page global aliases, and nothing on the host page is patched; see §11.)*
  - Only the public entry tags are defined globally. They carry the major version: `ds-chat-widget-v1`, `ds-embed-*-v1`.
- **Packaging and versioning:**
  - `@ds/embed` builds the loader (`/embed/v1/loader.js`, short TTL, small) and immutable hashed chunks for the launcher and panel.
  - `@ds/lit` is an unbundled npm library with `lit` as a peer and `custom-elements.json` produced by the CEM analyzer.
- **Hybrid chat:**
  - The launcher and light embeds are shadow DOM in the page.
  - The **conversation panel is an iframe on our origin**, rendering the same Lit components.
  - The iframe gets `system`, `version` and `mode` through its URL, loads the same `tokens.css` and applies it to its own document. Its tokens therefore match the launcher's by construction, and AT-15 checks this.
  - Loader ⇄ panel use a typed postMessage protocol. Every message is checked for exact origin and source window, and each carries a schema version.
- **Components:** `ds-button`, `ds-input`, `ds-textarea`, `ds-card`, `ds-avatar` and `ds-icon-button`, plus the chat components: launcher, header, message list and bubble, composer, typing indicator, quick replies and attachment chip.
  - `ds-input` and `ds-textarea` are form-associated (`ElementInternals`) and render their own label. Labels can't reference across shadow roots until **Reference Target** ships everywhere: Chrome has an Intent to Ship, Safari has it behind a flag, Firefox has it off, and web-features rates it "limited availability".
  - Tests run in Vitest browser mode (Playwright).

### 3.3 Security
- **Tenant input is untrusted.** Importers parse into typed values and **our own serializer** emits the CSS. Raw tenant CSS is never passed through.
  - Allow-list: colours (hex, rgb, hsl, oklch → normalised hex), px dimensions, unitless numbers, durations, cubic-bezier, and font family names from a safe character set.
  - Rejected: `url()`, `@import`, `expression`, `var()` pointing outside `--ds-*`, escapes, and `;`, `{`, `}`, `<`.
  - Font files are uploaded, scanned and served only from our CDN.
- **Embed auth** (decided, §10.4):
  - The tenant's **backend** calls our token endpoint, signed with its tenant secret, and receives a short-lived JWT (15 min). The JWT is bound to the tenant, the end user and the **allow-listed embed origin**.
  - The host page passes it to the loader, and the loader passes it to the panel via postMessage.
  - The panel refreshes the JWT by asking the loader, which calls a host-supplied `getToken()` callback.
  - The panel rejects JWTs whose `origin` claim doesn't match the parent origin.
  - Fallbacks: CHIPS partitioned cookies (Baseline Dec 2025) or `requestStorageAccess()`. Safari blocks third-party cookies and Firefox partitions them; Chrome keeps them, but we can't depend on that.
  - Copying the snippet to an unlisted site gets no session.
- **CSP:**
  - The panel sends `frame-ancestors`, built from the tenant's origin allow-list.
  - We publish a host CSP snippet: `script-src`, `frame-src`, `font-src` and `connect-src` for our CDN and API, plus `style-src` guidance for the `<style>` fallback.

### 3.4 Fonts, i18n/RTL, performance
- **Fonts:**
  - Tenants attest a web-embedding licence when uploading.
  - Fonts are served from our CDN with CORS.
  - Families are namespaced (`ds-{system}-{family}`) to avoid collisions with host `@font-face`.
  - `font-display: swap`, with metric-compatible fallbacks.
  - In embeds, `@font-face` is injected once into the light DOM, because it doesn't work inside shadow roots.
- **i18n/RTL:**
  - Components use logical properties only (`margin-inline-start`, `inset-inline-end`). The architecture scan rejects physical `left` and `right` in component CSS.
  - `dir` comes from widget config, or the `<html dir>` in the dashboard.
  - AT-13 and AT-14 also run in RTL.
- **Embed budget:**
  - Loader ≤ 15 KB gz before the panel opens.
  - Launcher chunk ≤ 35 KB gz, including Lit (~6 KB gz).
  - The panel loads on demand.
  - Enforced by `size-limit` in CI.

### 3.5 Versioning
- **`@ds/react` and `@ds/lit`** follow semver tied to the component contract. A breaking prop or attribute change is a major. Tag names are versioned only in embeds (`-v1`).
- **`canonicalVersion`** follows the rules in §2.1.
- **Design-system versions** are immutable, with patch versions for automatic recompiles.

## 4. Decision on Q3: how far we customise shadcn

**Keep shadcn's shape. Make its scales token-driven. Fork only where its vocabulary is too thin.**
1. **Bridge.** A generated `shadcn-bridge.css` sets `--primary: var(--ds-color-brand-background)`, `--card`, `--ring`, `--radius` and the rest, plus `@custom-variant dark (&:where([data-ds-mode=dark], [data-ds-mode=dark] *))`, the documented data-attribute pattern.
   - Any shadcn, registry or AI-generated component that uses these names is themed straight away.
   - The same names are also an import format.
2. **Token-driven scales** (`@theme inline`): `--spacing: var(--ds-size-unit)`, plus `--radius-*` and `--font-*`.
   - `h-9` should compile to `calc(var(--ds-size-unit) * 9)` and resolve per element. We infer this from the documented behaviour of `@theme inline`; Phase 2a **verifies it by compiling once**.
   - `inline` is mandatory.
   - `--color-*: initial` removes the default palette.
3. **Fork only core components**, for:
   - control heights (`h-control`, `h-input`: Material's 56px ≠ Fluent's 32px);
   - explicit hover and pressed states instead of `bg-primary/90`;
   - success and warning;
   - focus ring.
4. **Two quality levels:**
   - **Core:** fully canonical. Arbitrary values, `/opacity` colours, raw palette classes and **Radix imports** are lint **errors**.
   - **Adopted** blocks: themed through the bridge. The same rules are warnings, except Radix (§10.3).
   - A block is promoted to Core when it matters.
5. **React 19 lands before any shadcn component is added.** v4 components dropped `forwardRef`, so under React 18 refs never reach Base UI.

## 5. Packages and apps

| Package/app | Role |
|---|---|
| `@ds/tokens` | Canonical contract (versioned, derive rules or fallbacks), presets, static build (SD 5) emitting the frozen format |
| `@ds/token-compiler` | Importers, sanitizer, mapping, mode generator, gate, emitters. Pure TS, Node |
| `@ds/engine` | `core` (no React), `react`, `next` and `embed` entries. The root entry no longer re-exports React. Ids are open strings and tokens are loaded maps (not closed `ThemeId`/`TenantId` unions or static JSON imports) |
| `@ds/react` | shadcn + Base UI core components, bridge, `cn`. Replaces `@ds/components` |
| `@ds/lit` | Lit primitives and chat components, `ScopedElementsMixin`, its own web-components Storybook |
| `@ds/embed` | Loader and panel bundles, postMessage protocol |
| `packages/conformance` | Registry-driven architecture tests (moved from `@ds/components`), contract fixtures |
| `apps/dashboard` | Next 16 product dashboard and **Design System Studio** |
| `apps/lab` | Today's `apps/web`: token inspector, parity matrix (AT-13), preset and fixture switcher |
| `apps/embed-fixture` | Static hostile host page for AT-14 and AT-15 |
| `apps/storybook` | React Storybook host. Composes `@ds/lit`'s Storybook via `refs` |

## 6. Tests and gates

- **Architecture** (`packages/conformance`, registry-driven): one Button/Input/Card per runtime and none in apps. It scans all libraries and `apps/*/src` (Next code lives in `src/app`), including Lit `css` templates and Tailwind class strings. It also checks: canonical vars only, no px/rem in component CSS, logical properties only, the bridge targets only canonical names, and no Radix in core.
- **Contract evolution:** every token has a derive rule or fallback. All fixture tenants recompile against a new `canonicalVersion`. Aliases resolve.
- **Compiler:**
  - round-trip tests per importer;
  - sanitizer fuzz tests (malicious payloads rejected);
  - the gate rejects incomplete, mistyped, `rem` or low-contrast input;
  - authored values survive regeneration.
- **WCAG matrix:** presets × modes, plus a corpus of ≥ 200 random seeds × modes. Every result either passes or yields a passing suggestion.
- **AT-13 runtime parity:** the lab renders the contract specimen in React and Lit for every fixture system × mode × LTR/RTL. Computed colours, radius, height and focus ring must be equal. axe runs on both.
- **AT-14 hostile host** (`apps/embed-fixture`):
  - The fixture page uses aggressive body typography and colour, colliding `--ds-*` on `:root`, **a rule targeting the widget tag directly**, a host `ds-button`, a same-named `@font-face`, `html { font-size: 10px }`, and RTL.
  - Pass criteria: the element-clipped screenshot matches the clean page within `maxDiffPixelRatio` 0.001, **and** computed styles are equal.
  - It runs with native scoped registries and again with the polyfill.
- **AT-15 iframe panel:** launcher and panel tokens are equal, messages from foreign origins and with wrong schemas are ignored, and an expired or mismatched JWT is rejected.
- **SSR first paint:**
  - The first HTML response contains `data-ds-system`, `data-ds-mode` and the `tokens.css` link.
  - With emulated `prefers-color-scheme: dark` and mode=system, `data-ds-mode` is `dark` before the first `requestAnimationFrame`.
  - With JavaScript disabled and an explicit mode cookie, the page renders in the correct mode.
- **Embed size:** `size-limit` budgets (§3.4).

## 7. Migration and phases

### 7.1 Migrating today's theme × tenant model
- **Today:** Acme and Globex are partial overrides layered over all 3 themes. `ThemeId` and `TenantId` are closed unions. `@ds/tokens/src/index.ts` statically imports 12 JSON files. AT-4 and AT-7–9 and the e2e tests (`theming.spec.ts`) rely on `data-ds-theme`.
- **Phase 0b:**
  - The static build compiles every preset, and every `tenant × extends-preset` combination, into the frozen format as fixture systems (`fluent2`, `acme--material3`, …).
  - The engine takes open ids and loaded maps.
  - `colorModeInitScript` drops `theme` and stores `{ system, mode }`.
  - The lab keeps both switchers and the same `data-testid`s, and maps them to the compiled fixture id.
  - AT-4–9 are restated as "preset / tenant switch in the lab". Their assertions (computed brand colour, radius, persistence) stay the same.

### 7.2 Phases

| Phase | Scope | Parallel? | Exit |
|---|---|---|---|
| **0a. Upgrades** | React 18 → 19 (one commit), Style Dictionary 4.4 → 5.8 (one commit) | sequential | All 98 unit and 13 e2e tests pass after each commit |
| **0b. Foundations** | ADRs and spec amendments (§9). Engine split. `data-ds-system` migration (§7.1). Canonical versioning with derive-or-fallback, `size.unit` and the missing status tokens. Component contract. **Frozen output format and `DesignSystemStore` (filesystem implementation).** `packages/conformance` (same rules, registry-driven). `apps/web` → `apps/lab`. `apps/storybook`. Vitest browser mode | sequential | All 98 unit and 13 e2e tests pass. The architecture tests are replaced by registry-driven equivalents that assert the same rules. The only visible changes are the new tokens in the inspector and the renamed attribute |
| **1. Token compiler and BYODS** | `@ds/token-compiler`: importers, sanitizer, colour parsing, mode generator with provenance, the extended contrast pairs, vendor-exception rule, the gate, and emitters using the frozen format | ✔ with 2a/2b | Corpus tests pass. Fixture systems emitted by the compiler are byte-equal to Phase 0b's static build for presets |
| **2a. `@ds/react` and dashboard** | Tailwind 4 and bridge (verify the `--spacing` compile). Base UI core components. Next 16 shell: `proxy.ts` (as built: the tenant comes from `Host` only; today's `proxy.ts` only gates the Studio), server-rendered attributes, `tokens.css` link, mode cookie and system script. The lab moves onto `@ds/react`. `@ds/components` deleted | ✔ with 1/2b | SSR first-paint test passes. The lab's e2e suite passes on the shadcn components |
| **2b. `@ds/lit` and `@ds/embed`** | Primitives, chat components, `ScopedElementsMixin` and polyfill path, `.ds-root` application, loader and versioned CDN layout, iframe panel and postMessage protocol (stub auth), `apps/embed-fixture`, web-components Storybook | ✔ with 1/2a | AT-14 and AT-15 pass (stub auth). Size budgets met. Keyboard and screen-reader check on `ds-input` and the composer |
| **3. Integration** | AT-13 parity matrix in the lab, including RTL. Compiler output used by the lab, dashboard and embeds. Real JWT auth and origin allow-lists | after 1, 2a, 2b | AT-13 passes. AT-15 passes with real auth |
| **4. Design System Studio and delivery** | Store vendor chosen. Templates and seed wizard, import, mapping UI, side-by-side light/dark preview in React and Lit, contrast fixes, publish and rollback, automatic recompile on a canonical minor, font upload with licence attestation | after 3 | A tenant onboards end to end from a Figma DTCG export and, separately, from brand basics |
| **5. Distribution and hardening** | Private shadcn registry (`registry:base` with the bridge). `@ds/lit` on npm with CEM. Storybook 10. Host CSP docs | partly parallel | All gates in CI |

**Why 1, 2a and 2b can run in parallel:** Phase 0b freezes the output format, the store interface and the engine API, and moves the lab. Each phase then owns separate paths:
- Phase 1 owns `packages/token-compiler`.
- Phase 2a owns `packages/react`, `apps/dashboard` and `apps/lab`.
- Phase 2b owns `packages/lit`, `packages/embed` and `apps/embed-fixture`.

`@ds/tokens` is read-only for all three. Any canonical change goes through a small, separate PR.

## 8. Risks

| Risk | Mitigation |
|---|---|
| A tenant's design system doesn't fit the canonical slots | Derive rules or fallbacks, the mapping UI, and later a component tier |
| An inaccessible palette | The WCAG gate plus nearest-passing suggestions. Vendor exceptions only for unmodified preset tokens |
| Malicious tenant input (CSS injection, exfiltration through `url()`) | Typed parse, allow-list, our own serializer, fonts only from our CDN, fuzz tests |
| Canonical growth breaks tenants | Derive-or-fallback enforced by a test, automatic recompile into patch versions, aliases |
| Host pages break embeds | `.ds-root` tokens and resets, scoped registries (with the polyfill tested), AT-14, and the iframe panel |
| Older browsers on host pages | Polyfill path tested. Support floor in §10.1 |
| Snippet copied to an unauthorised site | Origin-bound JWT and the `frame-ancestors` allow-list |
| React and Lit drift | Component contract and AT-13 |
| shadcn churn, or Radix entering via adopted blocks | Shape preserved, mechanical forks, `shadcn diff`, Radix lint error |
| Next dynamic rendering cost | Only the authenticated app is dynamic. Token CSS is a CDN file and the pointer is cached |

## 9. Spec and doc amendments (Phase 0b ADRs)
- **`BUILD-MVP.md`:** stack becomes Vite (lab/embeds) plus Next (dashboard), Tailwind and Lit. "One component implementation" becomes "one per runtime".
- **`ACCEPTANCE-TESTS.md`:**
  - AT-1–3 become per-runtime.
  - AT-4–9 are restated for the lab (§7.1).
  - New: AT-13 parity, AT-14 hostile host, AT-15 iframe panel, SSR first paint, compiler gate.
- **`DECISIONS.md`:**
  - New ADRs: BYODS and generated modes, one implementation per runtime, the shadcn strategy (§4), hybrid chat, the frozen format and `data-ds-system`.
  - "Why Three Components Only" is superseded.
- **`ROADMAP.md`:** Tenant Theme Upload, Figma and the Tailwind adapter are pulled forward into Phases 1 and 4.
- **`HUMAN-VALIDATION.md`:** the lab replaces the 5173 Settings flow. Add steps for the Studio, the embed on the fixture page, and RTL.
- **`README.md`, `CLAUDE.md`, `.claude/launch.json`, root scripts:** `--filter=web` becomes `lab`. Add `dashboard`, `storybook` and `embed-fixture`.

## 10. Final decisions (accepted 2026-11-20)
1. **Browser floor for embeds.** Decided: the last 2 versions of evergreen browsers, plus Safari/iOS ≥ 16.4 and Firefox ESR, with the scoped-registry polyfill. Older browsers get a "chat unavailable" fallback link.
2. **Next Cache Components.** Decided: **off** for `apps/dashboard` for now. It's dynamic per tenant anyway, so we'd gain little and would add Suspense constraints to the root layout. Revisit for the static route group.
3. **Radix.** Decided: **banned everywhere**, Base UI only. Adopted blocks are pulled with `-b base` or converted. One primitive library keeps accessibility behaviour and bundles consistent.
4. **Embed auth model.** Decided: the backend-minted, origin-bound, short-lived JWT in §3.3. Anonymous chat would be a separate, rate-limited mode.

## 11. Verification log (2026-11-20)
- **Confirmed against npm `latest`:**

  | Package | Version |
  |---|---|
  | lit | 3.3.3 |
  | @lit/react | 1.0.8 |
  | react | 19.3.1 |
  | next | 16.4.6 |
  | tailwindcss | 4.3.5 |
  | shadcn | 4.23.0 |
  | @base-ui/react | 1.9.0 |
  | style-dictionary | 5.8.0 |
  | @material/material-color-utilities | 0.4.0 |
  | next-themes | 0.4.6 (2025-03-11) |

- **Confirmed from primary sources:**
  - Next 16 `proxy.ts` (runs on Node).
  - shadcn: Base UI default (Jul 2026); `-t next`, `-b base|radix|aria`; `forwardRef` removed.
  - Tailwind: data-attribute dark variant; `--color-*: initial`.
  - Scoped registries: Chrome 146, Safari 26, Firefox 159; MDN rates them Baseline Oct 2026.
  - CSS `all` excludes custom properties.
  - CHIPS: Baseline Dec 2025.
  - Lit moved to OpenJS (2025-10-14).
  - Material Web is in maintenance mode.
  - Fluent web components 3.x run on FAST.
  - DTCG 2025.10 Final CG Report.
  - Style Dictionary 5: in-memory API.
- **Corrected since v2:**
  - MCU has `SpecVersion '2026'` too.
  - Cookies make routes dynamic only without Cache Components.
  - The Tailwind `--spacing` compile output is inferred, not documented, so 2a verifies it.
  - Reference Target is not cross-browser.
  - The Fluent ramp: no published package, but the algorithm can be ported.
  - DTCG 2025.10 includes a Color module.
- **Corrected from the repo review:**
  - Tokens move from `:host` to `.ds-root`.
  - Tenant CSS carries both modes in one file.
  - Migration plan added.
  - The parallelism claim was fixed by freezing the format and store interface in 0b.
  - Phase 0 split into 0a and 0b, with realistic exit criteria.
  - Contrast gate gaps filled (colour parsing, missing pairs).
  - Vendor-exception rule fixed.
  - "Derive rule for every token" became "derive or fallback".
  - Caching and pointer design added.
  - Storybook and conformance get new homes.
  - Next `src/app` scan added.
  - New sections: security, auth, CSP, fonts, RTL, budgets, semver.
  - Spec amendments listed.
  - Testable gate criteria.
- **Still unverified:** the iframe usage of specific chat vendors; the completeness of Figma's native DTCG export; the exact Chrome version for Reference Target.
- **Reviewer claim rejected:** "Firefox 159 not yet shipped". Mozilla's release notes show 159 released on 2026-10-27.

### Implementation log (2026-11-20)

All phases are merged on main. Gates measured at the end (746 Vitest tests in 10 packages; e2e lab 139, dashboard 33, embed 114 passed and 3 skipped in Chromium, Firefox and WebKit; both Storybooks build; `pnpm pack:check` passes):

| Phase | As built | Acceptance |
|---|---|---|
| 0a | React 19.3, Style Dictionary 5.8 | existing tests |
| 0b | engine split, `data-ds-system`, canonical 1.1.0, frozen format, filesystem store, `packages/conformance`, `apps/lab`, `apps/storybook` | AT-1–12 |
| 1 | `@ds/token-compiler`; security review fixes (input limits, `VendorTrust`, reserved ids, self-gating `publish`) | AT-17 |
| 2a | `@ds/react` (shadcn on Base UI, Tailwind 4), Next 16 dashboard | AT-16 |
| 2b | `@ds/lit`, `@ds/embed`, `apps/embed-fixture`; cross-browser e2e | AT-14, AT-15 (stub auth) |
| 3a | lab `/parity` and the AT-13 matrix | AT-13 |
| 3b | `@ds/embed-auth`: origin-bound Ed25519 JWTs, hashed tenant secrets, JWKS, single-use session exchange; embed web fonts; strict-CSP host tests | AT-15 (real auth) |
| 4 | Design System Studio in the dashboard | AT-18 (Studio onboarding) |
| 5 | private shadcn registry, npm packaging via `publishConfig`, Storybook 10 with a composed Lit Storybook, `docs/integration/` | |
| Platform | the dashboard serves the embed and the auth API; Studio Embed card; `tkid` revocation; production startup validation | AT-19 (production startup) |

**Deviations from this plan:**
- **No scoped-registry polyfill** (§3.2, §8). A polyfill patches the host page's globals. Without native scoped registries, internal tags are defined globally under random per-page aliases. AT-14 runs native and fallback. WebKit can't construct a registry yet, so its native variant skips.
- **`.ds-root` uses `all: initial`** (§3.2), then re-declares what it needs. Custom properties are unaffected, and `display` is set explicitly.
- **No tenant `proxy.ts`** (§7.2, 2a). The tenant comes from the `Host` header only, because a forwarded header could be spoofed on routes the proxy skipped. A later `proxy.ts` only 404s `/studio` and Server Action POSTs for unregistered hosts.
- **Embed auth details** (§3.3). The origin binding is browser-enforced (`ancestorOrigins` or the referrer, plus `frame-ancestors`), not cryptographic. Each token's `jti` opens one panel session, and `tkid` lets a key revocation revoke its tokens. The CHIPS / `requestStorageAccess()` fallbacks were not needed: the panel keeps its session in memory.
- **The dashboard is the panel and API origin** (§3.2 "our origin"), sharing `@ds/embed/server` with the fixture.
- **Fonts** (§3.4). The version manifest's `fonts` is the single source for the dashboard and the embed, serialised by `fontFaceRule`. Fonts are not yet scanned (OTS deferred).
- **Store vendor** (§0, Phase 4) is still deferred. The filesystem store and `FsStudioRepository` serve the dashboard. Shared stores are needed before running more than one instance.
- **Studio access.** There is no admin authentication yet. The Studio needs `STUDIO_ENABLED=1` and an exact registered tenant host, tenants are managed only from `STUDIO_ADMIN_HOST`, and production refuses to start with it on.
- **Lit in Next.** Next can't parse standard decorators, so the Studio previews use an esbuild pre-bundle of `@ds/lit`.
- **Not built:** dedicated importers for Tokens Studio's legacy format and native Figma (both come in as DTCG), motion tokens, the attachment chip, and the "chat unavailable" fallback link for browsers below the floor.

Deferred items are tracked in `ROADMAP.md`.
