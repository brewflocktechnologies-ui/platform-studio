# Architectural Decisions

> **Historical record.** These decisions were made in MVPDS. This repository kept the Studio, `@ds/react`, `@ds/embed`, `@ds/embed-auth` and the React and Next helpers of `@ds/engine`; the tokens, compiler, runtime and Lit components now come from the published `@brewflocktechnologies-ui/design-tokens` and `@brewflocktechnologies-ui/lit-components` packages. References below to `packages/tokens`, `packages/token-compiler`, `packages/lit`, `packages/platform-client`, the lab, the Storybooks, the embed fixture, the conformance suite and the proposal, roadmap and acceptance documents describe code and files that are not in this repository.

## Why Fluent 2 as Canonical Seed

Fluent 2 provides rich enterprise semantics for:
- Brand
- Foreground
- Background
- Navigation
- Status
- Focus
- Accessibility

This reduces invention of a custom vocabulary.

## Why DTCG

Industry standard token exchange format.

## Why Style Dictionary

Mature token transformation pipeline.

## Why Three Components Only

> **Superseded** by [ADR: One implementation per component per runtime](#adr-one-implementation-per-component-per-runtime) (2026-11-20).

Focus MVP on architecture validation, not component library development.

---

# Proposal 001 ADRs (accepted 2026-11-20)

Source: proposal 001 (MVPDS, not in this repository). Section refs (§) point there.

## ADR: Bring your own design system, with generated modes

> **Superseded in part** by [ADR: One default design system per tenant](#adr-one-default-design-system-per-tenant-vendor-presets-removed-variants-as-tenant--variant) (2026-11-21): Material 3 and Fluent 2 are no longer presets; Default is the only one. The rest stands.

**Context.** Tenants were partial overrides layered over three fixed themes. Real tenants arrive with their own systems, often incomplete or light-only.

**Decision.** A tenant brings its design system in any form (DTCG, Figma, Tokens Studio, shadcn theme, Material/Fluent, or brand basics). The platform maps it to canonical, generates what is missing (any mode, or everything from a seed), contrast-gates, versions and publishes it. Precedence: authored > generated > base > derived (refined in Phase 0b: derive rules only fill tokens that neither the system nor its `extends` base provides, so authoring one token never rewrites a value the base set deliberately). Default / Material 3 / Fluent 2 become presets: templates plus a seed wizard. (§0, §2.2)

**Consequences.** A compiled system is a complete canonical set per mode, so the runtime no longer layers theme ⊕ tenant. Needs a token compiler (Phase 1) and the Studio (Phase 4).

## ADR: One implementation per component per runtime

**Context.** The dashboard is React (Next.js); the chat widget and embeds must survive arbitrary host pages, which needs Lit web components. "Exactly one Button" cannot hold across two runtimes.

**Decision.** One implementation per component **per runtime library** (`@ds/react`, `@ds/lit`), none in apps. `@ds/components` is retired in Phase 2a. Supersedes "Why Three Components Only".

**Consequences.** Architecture tests move to `packages/conformance` and are registry-driven. React and Lit are held to one component contract by AT-13 (runtime parity).

## ADR: shadcn strategy

**Context.** shadcn gives a large ecosystem, but its vocabulary is thinner than canonical (no control heights, success/warning, explicit hover/pressed).

**Decision.** Keep shadcn's shape. A generated bridge maps shadcn variables (`--primary`, `--radius`, …) to `--ds-*`. Tailwind scales are token-driven via `@theme inline` (`--spacing: var(--ds-size-unit)`). Fork only core components where the vocabulary is too thin. Core is fully canonical (lint errors); adopted blocks are themed through the bridge (warnings). (§4)

**Consequences.** Any shadcn or registry component is themed immediately; `shadcn diff` stays usable. The `--spacing` compile is verified in Phase 2a.

**As built (Phase 2a).** `@ds/react` ships `styles.css` (Tailwind 4, `@theme inline` with `--*: initial`, every value a `var(--ds-…)`, plus Tailwind's layout breakpoints and containers, which are the only non-token values allowed) and `bridge.css` (shadcn variables and utility names mapped to canonical tokens). The rules are conformance tests (`packages/conformance/test/tailwind.test.ts`), not lint: every class must compile; arbitrary values, opacity modifiers and palette classes are rejected; physical left/right is rejected in favour of logical properties.

## ADR: Hybrid chat isolation

**Context.** Embeds run on untrusted host pages with arbitrary CSS, colliding element names and strict CSP.

**Decision.** The launcher and light embeds are shadow DOM in the page, with tokens and resets on an inner `.ds-root` (never `:host`) and scoped custom element registries. The conversation panel is an iframe on our origin, loading the same `tokens.css`, talking to the loader over a typed, origin-checked, versioned postMessage protocol. (§3.2)

**Consequences.** AT-14 (hostile host) and AT-15 (iframe panel). *As built:* the scoped-registry polyfill was dropped (see [ADR: Scoped registries](#adr-scoped-registries-native-first-random-aliases-otherwise)); `.ds-root` starts from `all: initial` and re-declares only what it needs.

## ADR: Frozen design-system format and `data-ds-system`

**Context.** Phases 1, 2a and 2b must run in parallel, so the compiler output and the runtime selector must be fixed first.

**Decision.** The runtime selects **one** compiled design system via `data-ds-system` plus `data-ds-mode`, replacing `data-ds-theme` + `data-ds-tenant`. Each design-system version emits:
- `tokens.css`: both modes, selectors `[data-ds-system="id"][data-ds-mode="light|dark"]`;
- `tokens.json`: resolved maps per mode;
- `manifest.json`: id, label, version, `canonicalVersion`, `extends`, modes, per-token origins (`authored|generated|derived|base`), and two optional fields added in Phase 1 (see [ADR: Manifest provenance and contrast summary](#adr-manifest-provenance-and-contrast-summary)): `generators` and `contrast`.

Versions are stored through a `DesignSystemStore` interface. The filesystem implementation is `@ds/tokens/store`, laid out as `/ds/<id>/<version>/…` plus `current.json`.

> **Superseded** by [ADR: One default design system per tenant](#adr-one-default-design-system-per-tenant-vendor-presets-removed-variants-as-tenant--variant) (2026-11-21): the next paragraph (three presets, fixture tenants and `<tenant>--<preset>` ids) no longer applies. `--` now marks a tenant's variant system `<tenant>--<variant>`.

Presets are `default`, `material3`, `fluent2`. Fixture tenants are compiled over every preset as `acme--material3`, `globex--fluent2`, and so on; `platform` is the preset itself. **Deviations from the proposal:** ids carry no `preset:` prefix, because colons are invalid in Windows paths; and `platform` over a preset is the bare preset id (`fluent2`, not `platform--fluent2`), because platform has no overrides. Ids are lowercase letters, digits and dashes (max 64, no Windows reserved names); versions are strict semver.

**Consequences.** The engine takes open ids and loaded maps. Engine entries: `@ds/engine` (framework-free core), `@ds/engine/react`, `@ds/engine/next` (server helpers), `@ds/engine/embed` (shadow-root theming on an inner `.ds-root`). The lab maps its theme and tenant switchers to the compiled id. *As built:* the store vendor is still open; the filesystem implementation serves the dashboard (see ROADMAP.md (MVPDS)).

## ADR: Canonical versioning with derive-or-fallback

**Context.** The canonical layer must grow without breaking tenants who published earlier.

**Decision.** `canonical.ts` carries `canonicalVersion` (now **1.2.0**). Minor versions only add tokens. Every token is either derivable (`deriveRules` in `packages/tokens/src/derive.ts`) or a root token that falls back to the base; tokens added after 1.0.0 must be derivable. 1.1.0 adds `size.unit`, `color.status.success.border` and `color.status.warning.border` (79 tokens). 1.2.0 adds 16 tokens for the chat components (95 tokens): see [ADR: Canonical 1.2.0](#adr-canonical-120-chat-motion-and-constant-derive-rules). Deprecations are aliases kept for one major.

**Consequences.** Enforced by a test. A canonical minor recompiles every published tenant into a new patch version.

## ADR: Canonical 1.2.0: chat, motion and constant derive rules

**Context.** The chat components ported from the chat widget need colours, a backdrop and motion that tenants can theme. The 79 tokens of 1.1.0 had no bubble colours, no informational status, no presence colour, no scrim and no duration or easing tokens, so components used literal timings (ROADMAP "Motion tokens").

**Decision.**
- **New tokens (16):**
  - `color.message.{own,other}.{background,foreground}`
  - `color.status.info.{foreground,background,border}` and `color.status.presence`
  - `color.brand.background-gradient-end`
  - `color.overlay.scrim` and `opacity.scrim` (colour tokens stay opaque, so the backdrop is painted at an opacity)
  - `motion.duration.{fast,normal,slow}` and `motion.easing.{standard,emphasized}`
- **New domains and types:** `Message` and `Motion`; DTCG types `duration` and `cubicBezier`. The sanitizer and the DTCG importer already accepted both types.
- **Derive rules:** a second rule kind, `constant`, fills a fixed value no other token can seed (motion, the scrim). Everything else is an `alias` of the token it specialises: own bubble ← brand, other bubble ← `background.2` / `foreground.1`, info ← brand foreground and stroke, presence ← success foreground, gradient end ← brand fill.
- **Base layer:** a system that `extends` a preset no longer inherits the values the preset itself **derived** (`baseLayer` in `@ds/tokens/compile`). They are re-derived from the extending system's own values. So a tenant that authors only its brand gets bubbles and gradients in its brand, not Default's. This also applies to the 1.1.0 aliases Default derives (`size.unit`, the success and warning borders). `ModeLayers.base` is a branded `BaseLayer` that only `baseLayer(preset, mode)` produces, so passing a raw preset token map (which would keep the preset's derived values) does not type-check; the embed fixture's tenants once did exactly that.
- **Gate and generator:** six contrast pairs cover the new colours. The HCT generator has a role for each, matching the role of its alias source.
- **Not tokenised:** glass/backdrop blur and neon glow (the gate cannot check text on a translucent blurred surface) and z-index (unitless layer numbers stay local to components).

**Consequences.** Every published tenant recompiles (`pnpm studio:recompile`). A tenant that authored success or warning text but no border now gets a border in its own colour. `button.styles.ts`, `field.styles.ts` and `ds-typing-indicator` use the motion tokens.

## ADR: Embed and dashboard platform decisions (§10)

**Context.** Four open questions blocked Phases 2a, 2b and 3.

**Decision.**
1. **Browser floor for embeds:** last 2 evergreen versions, plus Safari/iOS ≥ 16.4 and Firefox ESR. Older browsers get a "chat unavailable" fallback link. (*As built:* without native scoped registries the embed uses random tag aliases instead of the polyfill the proposal named.)
2. **Next Cache Components:** off for `apps/dashboard`; revisit for the static route group.
3. **Radix:** banned everywhere; Base UI only. Adopted blocks are pulled with `-b base` or converted.
4. **Embed auth:** the tenant backend mints a short-lived (15 min) JWT bound to tenant, end user and the allow-listed embed origin. Anonymous chat would be a separate, rate-limited mode.

**Consequences.** AT-14 runs with native scoped registries and with them hidden. Radix dependencies and imports fail a conformance test (`no Radix anywhere`). The dashboard root layout is dynamic. AT-15 checks origin-mismatched and expired JWTs (real auth since Phase 3b; see [ADR: Embed auth](#adr-embed-auth-origin-bound-ed25519-jwt-and-hashed-tenant-secrets)).

---

# Phase 1–2b ADRs (accepted 2026-11-20)

Decisions taken while building phases 1, 2a and 2b. They refine the proposal 001 ADRs above.

## ADR: Manifest provenance and contrast summary

**Context.** The Studio and reviewers need to see where a generated value came from and whether a version passed the gate, without recompiling.

**Decision.** `DesignSystemManifest` (`packages/tokens/src/system.ts`) gains two optional fields:
- `generators`: per mode, per `generated` token, its provenance (`rule`, `inputs`, `mcuSpecVersion`). Omitted when nothing was generated, so presets and fixture tenants are unchanged.
- `contrast`: per mode, a summary of the gate: `checked`, `failures` and `exceptions` (`fg`, `bg`, `min`, ratio rounded to 2 dp so output is byte-stable).

Both are written by `assembleSystem` in `@ds/tokens/compile`, which the static build and the token compiler share.

**Consequences.** The frozen format stays backward compatible (readers ignore unknown optional fields). Presets compiled by the compiler stay byte-equal to the static build (tested).

## ADR: Reserved design-system ids

> **Superseded in part** by [ADR: One default design system per tenant](#adr-one-default-design-system-per-tenant-vendor-presets-removed-variants-as-tenant--variant) (2026-11-21): only the preset ids (now just `default`) are reserved on the tenant path. An id containing `--` is an ordinary tenant system for the compiler, and the Studio validates that it is `<tenant>--<variant>` of the tenant that publishes it.

**Context.** Tenant input must not be able to impersonate a built-in, because built-ins get privileges (vendor exceptions, `:root`).

**Decision.** On the tenant path (`compileDesignSystem`, `publish`), preset ids (`default`, `material3`, `fluent2`, and any preset passed in `presets`) and any id containing `--` are reserved; they belong to the static build's catalog (`<tenant>--<preset>` fixture ids). Only `compileBuiltIn`, for repo-owned sources, may use them. Only the platform `default` system paints `:root`.

**Consequences.** Tenant ids are plain slugs such as `acme`. A reserved id is a compile error (`reserved: …`), so it can never be published.

## ADR: `VendorTrust` for vendor contrast exceptions

> **Superseded in part** by the 2026-11-21 ADR (link above): the Fluent 2 preset and its only exception were removed, so `vendorContrastExceptions` is empty. The `VendorTrust` mechanism stays for a future vendor source.

**Context.** Fluent 2's official dark danger text is 4.16:1 on the card surface. We keep vendor fidelity for the preset, but a tenant must not inherit a pass for values it changed, nor claim the exception by naming itself `fluent2` in a manifest.

**Decision.** Who may claim a vendor exception is a `VendorTrust` passed by trusted code, never read from a manifest or id (`packages/tokens/src/contrast.ts`):
- `{ kind: 'preset', preset }`: the system is that preset, compiled from the repo's vendor sources (static build, `compileBuiltIn`);
- `{ kind: 'extends', preset }`: the system extends that preset; an exception covers a pair only while both of its tokens still have origin `base`.

Tenant compiles get `extends` trust for their `extends` preset, or none. Built-ins get it from `builtInPrivileges(id, extends)`. A ratio that regresses below the documented one still fails.

**Consequences.** A tenant that edits either token of an excepted pair must pass 4.5:1 on its own. The only listed exception is Fluent 2 dark `color.status.danger.foreground` on `color.surface.card`.

## ADR: Tenant from the Host header only

**Context.** The first dashboard draft had a `proxy.ts` (Next 16 proxy, formerly middleware) that resolved the tenant from the host and forwarded it to the app in a request header. The proxy overwrote that header on the routes it matched, but its matcher skipped some routes (`/ds/`, static assets), where a client could send the header itself.

**Decision.** The tenant comes from the `Host` header only (`apps/dashboard/src/tenants.ts`); no request header ever selects a tenant. For rendering, unknown hosts get the default tenant, never another tenant; the Studio never falls back (see [ADR: Studio persistence and access](#adr-studio-persistence-and-access)). Deployments must make `Host` trustworthy: behind a proxy or CDN, forward only allow-listed host names, and never derive the tenant from `X-Forwarded-Host` unless the proxy overwrites it.

**As built.** The tenant-forwarding `proxy.ts` was removed in Phase 2a. Phase 4 added a **new** `proxy.ts` with a different job: it gates only `/studio` and Server Action POSTs (requests with a `next-action` header), answering 404 unless the Studio is enabled and `Host` is a registered tenant host. It reads `Host` only and forwards nothing.

**Consequences.** An e2e test sends spoofed headers to every route. Local tenants are `localhost`, `acme.localhost` and `globex.localhost`, plus any the Studio adds.

## ADR: Scoped registries: native first, random aliases otherwise

**Context.** Embeds share the page's global custom element registry with the host, which may define the same tag names (the hostile fixture defines its own `ds-button`). Native scoped registries are Baseline only since October 2026. The proposal planned the `@webcomponents/scoped-custom-element-registry` polyfill for older browsers, but a polyfill patches the host page's DOM globals, which is not ours to do.

**Decision.** `@ds/lit`'s `ScopedElementsMixin` gives each composite component class its own `CustomElementRegistry` when the browser can construct one (`hasNativeScopedRegistries()` constructs a registry, because WebKit exposes `initialize` but throws), attached with `attachShadow({ customElementRegistry })`. Otherwise each internal class is defined once in the global registry under an alias with an unpredictable per-page suffix (`ds-icon-button-k3x9q2`), so a page can't pre-define or target it. **No polyfill** is loaded. Templates get the tag from `this.scopedTag(name)` with `lit/static-html.js` and never hard-code internal tag names. The embed defines exactly one global tag, versioned: `ds-chat-widget-v1`.

**Consequences.** AT-14 runs with native registries and with them hidden (the fallback). WebKit can't run the native variant yet (3 skips). Internal tags differ between browsers and page loads, so tests and CSS select by role, class or part. The embed's request budget test checks that no polyfill is fetched.

## ADR: Lit `ds-card` uses `heading` / `subheading`

**Context.** The React `Card` takes `title` and `subtitle`. On a custom element, `title` is the global HTML attribute that shows a tooltip.

**Decision.** `<ds-card>` takes `heading` and `subheading` for the same contract slots.

**Consequences.** AT-13 parity maps React `title`/`subtitle` to Lit `heading`/`subheading`. Other attribute names match the React contract where no global attribute conflicts.

---

# Phase 3–5 and platform ADRs (accepted 2026-11-20)

Decisions taken while building real embed auth (3b), the Studio (4), distribution (5), the dashboard as the embed platform, and the final security hardening.

## ADR: Embed auth: origin-bound Ed25519 JWT and hashed tenant secrets

**Context.** §10.4 decided on a backend-minted, short-lived JWT bound to tenant, end user and an allow-listed origin. The details decide whether a leaked registry, a stolen token or a copied snippet is useful to an attacker.

**Decision.** `@ds/embed-auth` (server only):
- **Tenant secrets.** A tenant's backend authenticates to `POST /api/embed/token` with `Authorization: Bearer <secret>`, server to server. A secret is 32 random bytes, shown to the tenant once, and stored only as its SHA-256 (a fast hash is enough for high-entropy secrets). It is compared in constant time against every active key, so rotation needs no downtime, and an unknown tenant does the same work.
- **Tokens.** Ed25519 JWS (`alg` `Ed25519`, `typ` `ds-embed+jwt`, `kid` in the header). Claims `iss`, `aud` exactly `embed-panel`, `sub`, `tenant`, `tkid`, `origin`, optional `name`, `iat`, `exp` (15 min), `jti`. Verification checks all of them, plus that the origin is still allow-listed. Allowed origins are exact (https, plus `http://localhost` only behind a development flag, no wildcards).
- **Keys and rotation.** Every signing key has a `kid`. `/.well-known/embed-jwks.json` publishes public keys only (cacheable, CORS `*`). Rotation adds the old key as `EMBED_SIGNING_JWK_PREVIOUS` (verification only). Kids with the test-only prefix are refused in production.
- **Session exchange.** The panel sends the token to `POST /api/embed/session` (our origin only). Each `jti` opens **one** session (a bounded replay guard that answers 503 rather than forget an id when full). The response is an opaque random `sessionId` and `expiresIn` from the server clock, so the panel never compares `exp` with its own clock.
- **Revocation.** `tkid` names the tenant key that minted the token. Revoking a key in the Studio makes its tokens fail verification and ends its sessions.
- **Limits.** Failed authentications are limited per client address (checked before the secret; the address comes from `TRUSTED_PROXY_HOPS`), and successful mints per tenant key. Token and session responses are `no-store` and send no CORS headers.

**Origin binding is browser-enforced, not cryptographic.** The panel reports the parent origin the browser gave it (`ancestorOrigins`, or the referrer), and `frame-ancestors` keeps other origins from framing it. A client outside a browser can claim any origin, so a stolen token is a bearer credential until `exp`. Single-use `jti` limits it to one panel session, and never a second one after the real panel used it. Copying the snippet to an unlisted site gets no token from the tenant's backend (403) and no panel.

**Consequences.** AT-15 runs with real tokens in Chromium, Firefox and WebKit, in the fixture and against the dashboard. The panel has a session state machine (refresh from `expiresIn`, backoff, "Sign-in required").

## ADR: The dashboard is the panel and API origin

**Context.** The fixture's CDN server proved the embed. Production needs one origin that serves the loader and panel, holds the signing key and reads the tenants' embed settings, which the Studio manages.

**Decision.** The dashboard's origin (`PLATFORM_ORIGIN`) serves `/embed/v1/*` (loader short TTL, hashed assets immutable, `panel.html` `private, no-store` with the tenant's `frame-ancestors`), `/ds/*` and `/fonts/*` (CORS-readable), and the embed auth API, as thin route wrappers around one process-wide `createEmbedAuthApi` (on `globalThis`, so every route shares the key and stores). The registry combines the tenant registry with per-tenant embed settings from the Studio repository, revalidated by file stamp. A tenant can embed only its own design system (system id = tenant id). The canonical-path resolver, `panelCsp` and cache headers live in `@ds/embed/server`, shared with the fixture. The API routes are not behind the Studio gate.

**Consequences.** The Studio's Embed card (allowed origins, secrets shown once, revoke, snippet, backend example) writes what the token endpoint reads. The fixture remains the hostile-host and cross-browser test bed.

## ADR: Studio persistence and access

**Context.** The Studio writes tenant data and issues credentials, but there is no admin authentication yet.

**Decision.**
- **Persistence.** `StudioRepository` with a filesystem implementation (`FsStudioRepository`, `STUDIO_DATA_ROOT`, default `studio/` beside `DS_STORE_ROOT`): per tenant a draft, an immutable record per published version (compile input, mapping, pins, font), tenant records and embed settings. Publishing goes through the compiler's gated `publish()` into the existing `FsDesignSystemStore`, in the order version → font public → record → current → tenant (`beforeCurrent` hook), so a failing step never moves `current`. Per-tenant locks (in-process queue plus a `wx` lock file with stale takeover) serialise publish, rollback and recompile. Caches revalidate by file stamp (inode, mtime, size) on every read, so workers and processes stay coherent. Semver: first 1.0.0, minor or major on publish, patch for recompiles.
- **Access.** `STUDIO_ENABLED=1`, plus a `Host` that exactly matches a registered tenant host (never the render fallback, never a bare IP). Tenants are created only from `STUDIO_ADMIN_HOST` (`host:port`; unset means nobody). `proxy.ts` 404s `/studio` and every Server Action POST early for other hosts; pages, routes and actions check again. `serverActions.allowedOrigins` is empty. Dev and e2e servers bind 127.0.0.1.
- **Production.** The unauthenticated Studio is refused at startup (see [ADR: Production startup validation](#adr-production-startup-validation)). `TODO(auth)` marks where admin authentication goes.

**Consequences.** The Studio is a development and e2e tool until admin authentication exists. The store vendor choice is deferred behind the repository and store interfaces.

## ADR: The tenant registry is data

> **Extended** by the 2026-11-21 ADR: a tenant record now also lists `systems` (its default plus `<tenant>--<variant>` systems).

**Context.** Hard-coded hosts meant a deploy per tenant.

**Decision.** Seed tenants ship in code (`seedTenants`: platform, acme, globex). The Studio stores created tenants, and for seed tenants only the fields it changed, merged by id. A tenant renders a built-in system until its first publish, then its own id (`acme`) forever, so an embed snippet's `data-system` stays valid across publishes and rollbacks. The id `fonts` and the built-in ids are reserved.

**Consequences.** Onboarding a tenant needs no deploy. The embed snippet shown before the first publish says it will change once.

## ADR: Manifest fonts are the single source

**Context.** Fonts are needed in three places: the dashboard layout, the embed launcher (host document) and the panel. Three generators would drift, and font CSS is an injection risk.

**Decision.** A version's `manifest.json` lists its fonts (`fonts: [{ family, src, weight?, style?, display }]`, optional, additive; presets stay byte-identical). Each is validated against its system (family `ds-<system>-<name>`, file `/fonts/<system>/<sha256>.woff2`) and serialised only by `fontFaceRule` in `@ds/tokens`. Uploads are WOFF2 only (header checks, ≤ 2 MB, licence attestation), content-addressed, private until published, with a per-tenant quota (10 files, 10 MB) and garbage collection. Published files are served `immutable` with CORS `*`.

**Consequences.** The layout and the embed (`loadSystemFonts`, through `adoptStyles`) read the same list. `@font-face` goes into the document, because it doesn't apply inside shadow roots. Hosts need `font-src` for our origin. The files are not yet sanitised with OTS (deferred).

## ADR: Lit is pre-bundled for Next

**Context.** `@ds/lit` uses standard TC39 decorators on `accessor` fields. Next's compiler can't parse them yet, and the Studio previews Lit next to React.

**Decision.** `apps/dashboard/scripts/build-lit.mjs` bundles `@ds/lit/define` with esbuild (target `es2022`) into `public/vendor/ds-lit.js` (gitignored), before `next dev` and `next build`. The Studio loads it as a module. Everything else in Next stays on its own compiler.

**Consequences.** One extra build step; revisit when Next parses standard decorators.

## ADR: Production startup validation

**Context.** Next keeps serving with a broken configuration (500s on every request), or worse, serves an unsafe one.

**Decision.** `instrumentation.ts` runs `validateStartup` (`src/server/startup.ts`) in the Node runtime, which exits the process on any error. It requires `PLATFORM_ORIGIN` (exact https), `EMBED_SIGNING_JWK` (a private JWK, imported with `createEmbedKeySet` so a bad key fails now) and an explicit `TRUSTED_PROXY_HOPS`; it refuses `STUDIO_ENABLED=1`. The test-only flags (`EMBED_ALLOW_LOCALHOST`, `EMBED_EPHEMERAL_SIGNING_KEY`, `STUDIO_E2E_UNAUTHENTICATED`) apply in production only when `PLATFORM_ORIGIN` is loopback, which is how the e2e production build runs. Messages name variables and key ids, never key material.

**Consequences.** AT-19 (`apps/dashboard/e2e/startup.spec.ts`). Development (`next dev`) needs no flags: local origins and an ephemeral key are accepted outside production.

## ADR: Single instance until shared stores exist

**Context.** The replay guard, the panel sessions and the rate limiters are in process memory.

**Decision.** Run the dashboard as one instance. `createEmbedAuthApi` takes `replayGuard`, `sessions` and `limits` options; a multi-instance deployment must provide shared implementations (for example Redis with TTLs) first.

**Consequences.** A second instance would accept a replay of a token the first one already used, not know its sessions, and double every quota. Documented in `platform.ts`, `CLAUDE.md` and the production checklist.

## ADR: npm packages publish `dist` through `publishConfig`

**Context.** Workspace packages export TypeScript source, which consumers can't use, but switching the workspace to built output would slow every inner loop.

**Decision.** `@ds/react` and `@ds/lit` build with `tsc` to `dist/` (ES modules and `.d.ts`, one module per source). Sources import `./x.ts`, and `rewriteRelativeImportExtensions` emits `./x.js`. `exports` keep pointing at source for the workspace; `publishConfig.exports` point at `dist` and `pnpm pack` applies them. `@ds/lit` ships `custom-elements.json`. `pnpm pack:check` installs both tarballs in a scratch app and type-checks a consumer under `nodenext` and `bundler`.

**Consequences.** Publish-ready while still `private`. Versioning follows [docs/integration/versioning.md](docs/integration/versioning.md).

## ADR: Registry output is gitignored

**Context.** The shadcn registry (`registry.json` → `public/r/*.json`) embeds every component's source in JSON.

**Decision.** `packages/react/public/r/` is generated by `pnpm registry` and gitignored. The sources in git are the single source of truth; CI or the deploy job builds and publishes the JSON.

**Consequences.** No duplicated, drifting copies in review. See [docs/integration/shadcn-registry.md](docs/integration/shadcn-registry.md).

## ADR: One default design system per tenant; vendor presets removed; variants as `<tenant>--<variant>`

**Date:** 2026-11-21. **Status:** accepted and implemented.

**Context.** The platform shipped three built-in presets (Default, Material 3, Fluent 2) and compiled fixture tenants over each of them (`acme--material3`, `globex--fluent2`, …). That made the lab and Storybook offer a Theme × Tenant matrix of nine built-in systems, and it forced vendor-specific machinery into the core: two adapters, the `format: 'preset'` importer, a documented Fluent 2 contrast exception with `VendorTrust`, and `--` reserved for build output. Real tenants do not work like that: each brings one design language, and sometimes a few themes of it (high contrast, dimmed). The Studio and the catalogue already treat tenants as data.

**Decision.**
- `pnpm tokens` builds **one** built-in design system, `default` (light and dark). Material 3 and Fluent 2 sources, adapters, the `format: 'preset'` importer, the fixture tenants (`packages/tokens/tenants`) and the Fluent contrast exception are removed.
- Every tenant, including the sample tenants `acme` and `globex`, is Studio data whose system `extends: 'default'`. A tenant renders `default` until its first publish, then its own system (id equal to the tenant id) forever.
- A tenant has a **default design system** and may add more, named `<tenant>--<variant>` (`variantSystemId`, `tenantOfSystemId` in `@ds/tokens`), through **New design system** in the Studio. Each has its own draft, versions and pins (at most 20 per tenant). The Studio checks the id (`variantProblem`); the compiler reserves only preset ids, so a `--` id is an ordinary tenant system there.
- The lab and both Storybooks have **one Tenant picker** (Platform plus the tenants of the platform catalogue). A **Theme** selector appears only when the selected tenant has more than one system: the lab header and Settings (`theme-option-<id>`), the Storybook toolbar Theme menu, and the dashboard Settings (`system-option-<id>`, a `ds-system` cookie that can only select the tenant's own systems). The catalogue marks a tenant's default system with an optional `default` flag.
- The embed's `data-system` accepts any system of the tenant (embed-auth `systemIds`); origins and keys stay per tenant.

**Consequences.**
- The AT-13 parity matrix runs Default plus, in the lab e2e on a stub platform, a published tenant and its variant, instead of nine built-in systems.
- Vendor themes arrive as tenant imports (DTCG, shadcn CSS, seed), not as repo sources. A future vendor source can still be added through `themeSources` and an adapter.
- Old ADRs and proposal 001 stay as history; the entries directly contradicted carry a "superseded" note.
- The "variants" item is gone from the deferred list in `ROADMAP.md`.

## ADR: Separate React and Lit Storybooks

**Date:** 2026-11-23. **Status:** accepted and implemented.

**Context.** The React Storybook (`apps/storybook`, :6006) embedded the Lit Storybook (`packages/lit`, :6007) through `refs` and, for static builds, copied the Lit build into its own `lit/` folder. In dev it had to wait up to 60 s for :6007 at startup, and its Tenant, Theme and Mode toolbar drove only the React stories, so the Lit stories needed the toolbar on :6007 anyway.

**Decision.** The two Storybooks are independent. The `refs` link, the startup wait and `DS_LIT_STORYBOOK_URL` are removed. `pnpm storybook` still starts both; `pnpm storybook:react` and `pnpm storybook:lit` start one. `pnpm storybook:build` builds both into `apps/storybook/storybook-static` and `packages/lit/storybook-static`.

**Consequences.** Each can be built and deployed alone, and there is no startup race between them. There is no single combined sidebar: React stories are on :6006 and Lit stories on :6007. Both still read the tenant catalogue on their own.

## ADR: Platform is the only seed tenant; GitHub and Google are onboarded sample tenants

**Date:** 2026-11-23. **Status:** accepted and implemented.

**Context.** The registry seeded `platform`, `acme` and `globex` in code. The two sample tenants had no design system of their own and only showed Default under another name, while the real worked examples (GitHub and Google, `docs/onboarding`) existed only as inputs and e2e specs.

**Decision.** `seedTenants` holds only `platform`. `pnpm dashboard` runs `scripts/onboard-samples.ts` after seeding the store: it registers `github` and `google` and, from the committed inputs under `docs/onboarding/<id>/inputs`, imports, gates and publishes 1.0.0 through the Studio code path. It is idempotent: a tenant that already has its own published system is left alone. The dashboard e2e registers `acme` and `globex` as unpublished tenants (`scripts/register-e2e-tenants.ts`) because its specs need extra hosts, and unit tests keep them as fixtures in `test/helpers.ts`. The golden-flow e2e specs still onboard `github` and `google` from a clean store.

**Consequences.** A fresh dev checkout shows Platform, GitHub and Google in the lab, both Storybooks and the admin gallery. No sample tenant exists in code beyond Platform, and `acme` and `globex` appear only in tests.

**Addendum (2026-11-24): samples are manual.** `onboard:samples` no longer runs in `dev:prepare` (so not on `pnpm dashboard` or `pnpm platform`): it re-created a sample tenant after every delete. Run `pnpm --filter dashboard onboard:samples` to add them; the regression checklist does so before the visual check.

**Addendum (2026-11-23): Microsoft (Fluent 2).** `microsoft` joins the sample tenants (one more row in `scripts/onboard-samples.ts`, inputs under `docs/onboarding/microsoft/inputs`), so it reaches both runtimes, both Storybooks, the lab and the gallery through the catalogue like the others. Its export (`fluent2.zip`) has a light mode only, so `scripts/onboard/fluent2-to-canonical.mjs` takes every light colour from the export's semantic tokens and builds dark from the export's own primitives, using the steps of Fluent 2's published dark theme. That choice of steps is not the export's, so each dark row says so in its provenance (`dark-theme`) and goes on Microsoft's sign-off list; the alternative, the platform's own generator (dark from light), was not used because it would not give Fluent's dark. A dark value that fails the 4.5:1 gate (the export's own dark error text, 4.16:1) moves to the next step of the export's palette (`gate-adjusted`).

## ADR: Update and delete for tenants and design systems

**Date:** 2026-11-24. **Status:** accepted and implemented.

**Context.** The Studio could create and read tenants and design systems, but not edit or remove them. A tenant added with a wrong host, or a variant added by mistake, stayed forever (published versions are immutable, and nothing unlisted a system).

**Decision.**
- **Tenants** (admin host only): `updateTenant` changes the name and host, never the id (every design-system id, embed snippet and secret is bound to it). `deleteTenant` removes every system the tenant owns (drafts, version records, published versions through the new `DesignSystemStore.removeSystem`, fonts), its embed origins and secret hashes, and last its record, so a failure part-way leaves a tenant that can be deleted again.
- **Design systems** (the tenant's own Studio): `renameSystem` changes a variant's label (the published manifest follows at its next publish); `deleteSystem` removes a variant and takes it out of the tenant's `systems`. A tenant's own (default) system is named after the tenant and removed only with it.
- Every delete needs the id typed back (checked on the server, not only in the form). Refused: the seed tenants (Platform), the tenant that serves the admin page (renamed freely, but its host cannot change and it cannot be deleted from there), and the default system alone.
- The one rule that removes published files from the store is `removeSystem`: versions stay immutable while a system exists.

**Consequences.** A deleted variant's `data-system` stops working and visitors who chose it fall back to the tenant's default (the `ds-system` cookie only selects a system the tenant still lists). A deleted name can be created again and starts at 1.0.0. Deletion is permanent: there is no soft delete, undo or audit log yet (see `ROADMAP.md`).

## ADR: Canonical 1.3.0 launcher tokens, and contract components scoped to a library

**Date:** 2026-12-04. **Status:** accepted and implemented.

**Context.** The chat launcher (`ds-chat-launcher`, ported from the chat platform's `cw-bubble`) still hard-coded its gradient direction, hover and pulse scale and attention timing, drew its ring in the general brand stroke, and its public API was enforced nowhere. Conditions: no existing tenant may need a manual change, no radial gradients or arbitrary positioning, and the widget is verified in Storybook and in a real embedded page.

**Decision.**
- **Canonical 1.3.0** adds seven tokens, each derivable so every published system keeps compiling: `color.brand.background-gradient-mid` (alias of the brand fill), `gradient.brand.angle` (constant `180`), `color.brand.ring` (alias of `color.brand.stroke`), `motion.duration.attention` (`1500ms`), `motion.duration.loop` (`1200ms`), `motion.scale.hover` (`1.05`) and `motion.scale.pulse` (`1.15`). The defaults equal the values components used before, so nothing changes until a tenant authors them. The contrast gate adds `foreground.on-brand` on the middle stop (4.5) and `brand.ring` on the canvas (3); the HCT generator gives both new colours the role of the token they alias.
- **One brand gradient** (`base/brand-gradient.ts`): start, middle, end at `gradient.brand.angle`. The welcome card keeps it top to bottom, since its solid bands would show seams at another angle. Radial gradients stay out: a token cannot switch the gradient type, and a prop would bring back per-instance styling.
- **Attention under five seconds without a new gate**: components use `min(var(--ds-motion-duration-attention, 1500ms), 1600ms)` for a motion that plays three times, so a tenant can slow it but never past WCAG 2.2.2.
- **Launcher**: `ring` is `none | always | hover` (the bare attribute means `always`), drawn in `color.brand.ring` with a gap in the card colour; the keyboard focus outline moves outside it. The badge gains `badge-max`, `badge-dot`, a card-coloured ring and a `badge` slot. `hint-trigger="always"` keeps the hint on screen while closed, as the chat platform's bubble tooltip was (`hover` stays the default, so existing pages don't change); the host clears `hint` after the first message. The old tooltip's look is ported as token-backed choices, not raw values: `hint-tone` (inverse / surface / brand) for its colours, `hint-shape` (rounded / bubble / pill) for its corners, `hint-outline` for its border, `hint-size` (sm / md) for its font size and padding, `hint-elevation` (none / low / medium / high) for its shadow; `ds-tooltip` has the same as `tone`, `shape`, `outline`, `size`, `elevation`. The embed reads them from `data-hint` and `data-hint-*` on the loader (validated like `data-mode`), and the panel reports the first visitor message (`visitor-message`, protocol v1, additive) so the widget retires the hint as the old bubble did. The gradient has no launcher prop: the stories preview its tokens with story-only controls written through `adoptStyles`.
- **Greeting**: the chat platform's greet card options are ported as props, its colours and sizes stay tokens. `icon` (a registry name; the `media` slot still wins), `media-size` (sm / md / lg) for its icon or image size, `text-align`, `dismiss-placement="outside"` (a small round close button above the card, in the inverse colours), `input-placement="below"` (the field as its own pill under the card) and `input-delay` (seconds after each open before the field appears). `ds-greet-input` fires `ds-draft-change` on every edit, as the composer does, so an app can carry unsent text into the composer. Every default keeps the earlier greeting.
- **Chat bar**: the chat platform's chat bar and chat card options are ported as props on `ds-chatbar`, its colours and sizes stay tokens. `icon` (and an `icon` slot for an image or SVG), `size` (sm / md / lg), `shape="pill"` for a free-standing bar with the icon at the end, `tone="brand"` and `align="center"` for the card, `fill="gradient"`, `flat` and `hide-on-open`. The gradient is opt-in because the bar carries text: the contrast gate checks `color.foreground.on-brand` against every stop, but axe cannot measure text over a gradient, so the solid fill stays the default. It also takes the launcher's badge options (`badge-placement`, `badge-tone`, `badge-max`, `badge-dot`, `badge-pulse`), `truncate` (the bar text on one line with an ellipsis) and `hover-zoom` (`motion.scale.hover`). Every default keeps the earlier bar and card. One behaviour changes on purpose: the card is the first view only, and collapses to the bar once the chat it opened closes (built in, no option: the chat platform did the same, after the first visitor message). The greeting follows the trigger with no extra option: one switch for the launcher and the chat bar, and never with the chat card, which is the first view and already takes the greeting's place.
- **Welcome card**: the chat platform's welcome card options are ported as props on `ds-welcome-card` (and `ds-welcome-hero`), with colours and sizes from tokens. `layout` picks the start action: `card` (default, unchanged), `plain` (the platform's `normal` card: one large card-coloured start button with the reply time inside, on the brand fill) or `boxed` (the platform's `glassy` card on a solid card: the logo on the brand fill, then one card with the text and a brand start button). The glass itself (translucent fill, backdrop blur) is not ported: the contrast gate cannot check text on a blurred, see-through surface. Also `align` (start / center), `icon` (a registry icon in the logo's place while the `logo` slot is empty), `heading-size` (sm / md / lg), `clamp` (three heading lines, two description lines), `start-icon` and `fill="gradient"` (the platform's `bgGradient`: one brand gradient behind the whole card at `gradient.brand.angle`; opt-in like the chat bar's, since axe cannot measure text over a gradient, while the default `bands` keep text on solid fills). `clamp` is opt-in, unlike the platform, because cut text is lost when the visitor zooms in. The platform's smaller type below 580 px of height is not ported (no length literals in component styles). An empty `start-heading` no longer leaves an empty heading.
- **Fallbacks for versions published before 1.3.0**: a version published earlier has none of these tokens until it is recompiled, and an undefined `var()` makes the whole declaration invalid (the launcher lost its gradient and its hover and attention motion). Each reference to a 1.3.0 token therefore carries its derive rule as the `var()` fallback (`var(--ds-color-brand-ring, var(--ds-color-brand-stroke))`, `var(--ds-motion-duration-loop, 1200ms)`), so such a version renders as if recompiled. A conformance test allows a fallback only on a token added after 1.0.0 and only equal to its rule.
- **Contract components scoped to a library**: `ComponentContract.libraries` names the libraries that implement a component (every library when absent). `ChatLauncher` is Lit only. Its contract lists the tokens its styles must reference and, in `api`, the exact attributes, slots, parts and events; the conformance test reads them from the source (`@property` attributes and the `@slot`, `@csspart`, `@fires` tags the Custom Elements Manifest comes from), so an API change without a contract change fails.

**Consequences.** `pnpm studio:recompile` refreshes published tenants to 1.3.0 with derived values; nothing is authored for them. The embedded launcher picks the tokens up, but its props still cannot be set from a host page.

## ADR: The admin host edits any tenant's design system

**Date:** 2026-12-21. **Status:** accepted and implemented. Narrows the tenant rule of the Studio access decision: the `Host` alone no longer says which tenant a Studio change is for.

**Context.** A platform administrator had to open each tenant's own host to build or fix its design system. The admin host could only add, rename and delete tenants.

**Decision.** On `STUDIO_ADMIN_HOST`, a request may name another registered tenant (`?tenant=<id>` on the page and the Studio font route, a hidden `tenant` field in the Studio's forms). `editedTenant` honours it there and nowhere else: another host asking gets a 404 on the page and an error from a Server Action. It covers design systems only (draft, mapping, fixes, font, publish, rollback, variants). Embed origins and secrets and chat widget settings stay with the tenant's own host. The `Host` still decides who may ask.

**Consequences.** The admin host is now more powerful, and the Studio still has no sign-in: anyone who can reach that host can change and publish any tenant's design system. Production still refuses to start with the Studio enabled, and admin authentication has to come before it does. No audit log records who changed what.

