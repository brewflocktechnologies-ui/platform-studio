# Roadmap

Phases from [proposal 001](docs/proposals/001-lit-and-shadcn-component-libraries.md) §7.2. **All phases are done.** Deferred items are listed below.

**Since then (2026-11-21):** the Material 3 and Fluent 2 presets and the fixture tenants were removed. `pnpm tokens` builds one built-in system, `default`; tenants are Studio data that extend it, and a tenant can add design-system variants `<tenant>--<variant>` in the Studio (see [DECISIONS.md](DECISIONS.md)). The phase entries below describe what was built at the time.

- **0a. Upgrades** (done): React 19.3, Style Dictionary 5.8.
- **0b. Foundations** (done): ADRs and spec amendments, engine split (`@ds/engine`, `/react`, `/next`, `/embed`), `data-ds-system` migration, canonical 1.1.0 with derive-or-root, frozen output format and filesystem `DesignSystemStore`, `packages/conformance`, the old web app renamed to `apps/lab`, `apps/storybook`.
- **1. Token compiler and BYODS** (done): `@ds/token-compiler` with importers (DTCG 2025.10 and resolver, shadcn theme CSS, presets, seed), sanitizer with input limits, HCT mode generator with provenance, WCAG publish gate with suggestions and a joint fix plan, `publish` to a `DesignSystemStore`; shared `@ds/tokens/compile` (presets byte-equal to the static build); reserved ids and `VendorTrust`.
- **2a. `@ds/react` and dashboard** (done): shadcn on Base UI with Tailwind 4 (`styles.css` token theme, `bridge.css`), `@ds/components` retired, Next 16 dashboard with SSR first paint, tenant from Host, mode cookie, `/ds` local CDN; conformance for Tailwind classes, logical properties and Radix.
- **2b. `@ds/lit` and `@ds/embed`** (done): Lit primitives and chat components with scoped registries (random-alias fallback, no polyfill), 1 kB loader, shadow-DOM launcher, iframe panel with a typed postMessage protocol, `apps/embed-fixture` with cross-browser e2e, size-limit budget; AT-14 and AT-15.
- **3a. Runtime parity** (done): the lab `/parity` page and the AT-13 matrix (9 systems × 2 modes × LTR/RTL, axe; since reduced to Default plus a published tenant and its variant). It found and fixed a hint-text contrast gap.
- **3b. Real embed auth** (done): `@ds/embed-auth` (hashed tenant secrets, origin-bound Ed25519 JWTs, JWKS and rotation, single-use session exchange, `tkid` revocation, rate limits), the panel session state machine, embed web fonts, strict-CSP host tests; AT-15 with real auth.
- **4. Design System Studio** (done): templates and seed wizard, DTCG and shadcn import, mapping UI, contrast fixes stored as pins, React and Lit previews in both modes, publish and rollback, licensed WOFF2 fonts, a data-driven tenant registry, the recompile CLI; AT-18.
- **5. Distribution and hardening** (done): private shadcn registry, `@ds/react` and `@ds/lit` publish-ready (`publishConfig`, `pnpm pack:check`), Storybook 10 for React plus a Lit Storybook (composed at the time; separate since 2026-11-23), integration docs (registry, versioning, embed CSP).
- **Platform** (done): the dashboard hosts the embed (loader, panel, token, session and JWKS endpoints), the Studio's Embed card manages allowed origins and secrets, and production validates its configuration at startup (AT-19).
- **Platform catalogue** (done, 2026-11-21): `GET /api/design-systems` and `@ds/platform-client` put published tenants in the lab's Tenant and Theme pickers, the React and Lit Storybook toolbars, and an admin gallery at `/studio/themes`. Tenants are Studio data only (no catalogue entries in code); the catalogue is refused in production until admin authentication exists.
- **Tenant onboarding** (done, 2026-11-21): the golden flow in `docs/onboarding/`, with GitHub (Primer), Google (Material 3) and Microsoft (Fluent 2) as worked examples, a progress registry for agent work, and `scripts/onboard/m3-to-canonical.mjs` and `scripts/onboard/fluent2-to-canonical.mjs` for the Material 3 and Fluent 2 exports. Onboarding needs no deploy.
- **Default-only systems** (done, 2026-11-21): Default is the only built-in system; each tenant can add `<tenant>--<variant>` systems, selected in the Studio, the Settings picker, the embed `data-system` and the Storybook Theme menu.

## Deferred (known, not done)

- **Real admin authentication for the Studio.** The Studio has none: it is gated by `STUDIO_ENABLED`, exact tenant hosts and `STUDIO_ADMIN_HOST`, and production refuses to start with it on. Until then, production serves tenant data prepared in a trusted environment. See `TODO(auth)` in `apps/dashboard/src/server/studio-access.ts` and `src/server/embed/config.ts`.
- **Authentication for the tenant catalogue.** `GET /api/design-systems` (the all-tenants list the lab and Storybook read, see `docs/integration/platform-catalog.md`) uses a shared `DS_CATALOG_TOKEN` and is refused in production, like the Studio. It moves to real admin authentication together with the item above.
- **Undo and audit trail for deletes.** Deleting a tenant or a design system is permanent (files are removed; the id typed back is the only guard). There is no soft delete, trash, undo or log of who deleted what; both belong with real admin authentication.
- **Live push of new tenants.** The lab and Storybooks show tenants published since after a browser refresh; an open page does not update by itself (no event stream or polling).
- **Onboarding progress viewer on the platform.** `docs/onboarding/progress/index.html` is served with `npx serve` and is not part of the dashboard. The registry is append-only and local.
- **Onboarding converters beyond Material 3 and Fluent 2.** Only the Material 3 Theme Builder and Fluent 2 exports have converters (`scripts/onboard`), each specific to its format. GitHub's Primer export was converted once without a script in the repo, and any other vendor export goes through the same golden flow, with its own conversion.
- **Login-driven tenant selection.** The tenant comes from the `Host` header only. Choosing it from a signed-in user needs authentication first, then a tenant-resolver interface in place of `requestTenant()`.
- **Store vendor choice.** Design systems, fonts and Studio data use the filesystem implementations behind `DesignSystemStore` and `StudioRepository`. No object store or CDN vendor is chosen.
- **Shared stores for multiple instances.** The replay guard, panel sessions and rate limiters are in process memory, so the dashboard must run as a single instance until shared implementations (for example Redis) are passed to `createEmbedAuthApi`.
- **OTS font sanitising.** Uploaded WOFF2 files get header, length and size checks, but are not run through a font sanitiser (OTS) before they are served.
- **Importers for Tokens Studio's legacy format and native Figma.** Figma and Tokens Studio come in as DTCG exports. There is no importer for Tokens Studio's legacy JSON or for Figma variables through the Figma API.
- **WebKit native scoped registries.** WebKit can't construct a `CustomElementRegistry` yet, so the 3 AT-14 native-registry variants skip there. The random-alias fallback is tested in WebKit instead.
- **WebKit cross-origin iframe focus.** WebKit ignores programmatic focus inside a cross-origin frame without user activation. When the panel opens from the keyboard, focus lands on the panel frame, not the message field, and Tab continues inside it.

## Pulled forward from the old Phase 2 roadmap

- Tenant Theme Upload → Phases 1 and 4 (BYODS, Studio)
- Figma Integration → Phase 1 (DTCG export importer) and Phase 4 (Studio import); a native importer is deferred
- Tailwind Adapter → Phase 1 (shadcn theme CSS importer) and Phase 2a (bridge)

## Later

- Carbon Adapter
- Primer Adapter (not needed for GitHub, which was onboarded as tenant data; revisit only if a vendor source should be built in)
- Polaris Adapter
- AI Assisted Token Mapping
- Design System Marketplace
