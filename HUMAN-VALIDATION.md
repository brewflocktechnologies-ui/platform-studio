# Human Validation

All phases of [proposal 001](docs/proposals/001-lit-and-shadcn-component-libraries.md) are done. This is the short checklist. Detailed steps, expected values, PowerShell commands and troubleshooting are in [localrunandverify.md](localrunandverify.md) (section numbers below point there).

## Start

```powershell
pnpm install
pnpm playwright:install
pnpm --filter embed-fixture exec playwright install firefox webkit
```

## Automated gates (§3)

```powershell
pnpm tokens
pnpm typecheck
pnpm test              # unit/browser/conformance tests + embed size-limit
pnpm playwright        # lab e2e
pnpm dashboard:e2e     # dashboard e2e
pnpm embed:e2e         # embed e2e (3 skipped in WebKit: native registries)
# expected counts: docs/regression/CHECKLIST.md
pnpm pack:check
pnpm storybook:build
pnpm registry
```

## Lab (§4): `pnpm dev`, http://localhost:5173

1. Switching tenant and mode restyles Button, Input and Card without a reload. With `pnpm dashboard` running (or `pnpm platform`, which shares the catalogue token), the **Tenant** picker lists Platform plus the published Studio tenants. `<html>` shows `data-ds-system` (`default`, a tenant id, or `<tenant>--<variant>`) and `data-ds-mode`. A **Theme** selector appears only for a tenant with more than one design system.
2. System mode follows the emulated `prefers-color-scheme` live. A reload restores the choice with no flash.
3. Token Inspector shows 95 tokens with their origins and the contrast checks. All pass in every system and mode; there are no exceptions.
4. **Parity:** React and Lit specimens look identical for every system the page offers and both modes, and the focus rings match. The **RTL** toggle mirrors both.

## Dashboard (§5): `pnpm dashboard`, http://localhost:3000, http://github.localhost:3000, http://google.localhost:3000, http://microsoft.localhost:3000

1. Each host shows its tenant on first paint. `github.localhost`, `google.localhost` and `microsoft.localhost` render their own brand (onboarded by `pnpm dashboard`); a tenant added in the Studio renders Default until it publishes. `<html>` carries `data-ds-system` in the page source.
2. Settings → Colour mode: the `ds-mode` cookie is set, and after a reload the server renders the mode.
3. With JavaScript disabled and the cookie set to dark, the page is still dark.
4. `X-Forwarded-Host` doesn't change the tenant.
5. A tenant with more than one design system shows a system picker in Settings (`system-option-<id>`). The choice is stored in the `ds-system` cookie, rendered by the server on reload, and only ever selects one of that tenant's own systems.

## Design System Studio (§6): `/studio` on a tenant host

1. The admin host (`localhost:3000`) has the Tenants card. Add a tenant, then open its Studio on its own host.
2. An unknown host or a bare IP gets a 404 on `/studio`.
3. The brand-basics wizard previews React and Lit live in light and dark. Publish, and the tenant's pages render the new brand.
4. Import the sample Figma DTCG export (light and dark), map the unmapped tokens, publish.
5. Import the low-contrast shadcn theme: publish is blocked until **Apply all fixes**.
6. Publish a second version, then roll back with **Make 1.0.0 current**.
6a. **New design system**: add a variant (for example `dark-brand`). The Studio now shows a system selector and edits `<tenant>--dark-brand`; publish it. The default system's versions are untouched, and Settings, the lab and Storybook now offer a Theme choice for the tenant.
6b. **Rename and delete a design system**: open a variant. **Rename** changes its label in the selector (the id stays). **Delete** asks for the id typed back, then returns to the tenant's own Studio; the variant's files, drafts and fonts are gone and its URL is a 404. The tenant's own system shows no delete form.
6c. **Edit and delete a tenant** (admin host): the Tenants card has **Edit or delete a tenant**. Editing changes name and host (the id is fixed). Deleting asks for the id typed back and removes the tenant with all its design systems, fonts and embed secrets. Platform, and the tenant serving the admin page, cannot be deleted.
7. Upload a WOFF2 font: it needs the licence attestation, stays private until publish, then the pages use `ds-<tenant>-<font>`.

## Embedding a tenant's chat from the dashboard (§7)

1. Add a tenant and publish its own system (or open GitHub's Studio). The Embed card's snippet switches to `data-system="<tenant id>"`. Any other system of the tenant (`<tenant>--<variant>`) works as `data-system` too, with the same origins and keys.
2. Allow `http://localhost:8080` and issue a secret. It is shown once.
3. Run the host backend example. On http://localhost:8080 the chat opens, authenticated, in the tenant's brand.
4. The token endpoint answers 403 for a non-allowed origin and 401 for a wrong secret. The panel has `private, no-store` and the tenant's `frame-ancestors`.
5. Revoke the key: no more tokens, earlier tokens are refused, and the panel shows "Sign-in required".
6. The JWKS has one public Ed25519 key and no private part.

## Embed fixture (§8): `pnpm embed:fixture`, http://localhost:5174

1. The chat launcher looks the same on `clean.html` and `hostile.html`. The panel opens authenticated with the same colours.
2. Keyboard: Tab to the launcher. Enter opens it and focuses the message box. Escape closes it and returns focus.
3. RTL: `clean-rtl.html` and `hostile-rtl.html` put the launcher bottom-left, and both pages still match.
4. `fonts.html` renders the launcher and panel in the tenant's web font.
5. `strict-csp.html` and `strict-csp-nonce.html` run the widget and panel with no CSP violations.
6. `http://127.0.0.1:5174/clean.html` (foreign origin) gets no panel.

## Storybook (§9): `pnpm storybook`

1. React on http://localhost:6006: the toolbar (**Tenant**, **Theme** (the selected tenant's systems: Default, then its others; it shows Default but cannot be opened for a tenant with one system), **Mode**) restyles the stories. It shows only the React stories: the Lit components have their own Storybook.
2. Lit on http://localhost:6007: the same toolbar, and autodocs from `custom-elements.json`.

## shadcn registry (§10) and token compiler (§13)

1. `pnpm registry`, serve `packages/react/public`, and `npx shadcn@4.23.0 add @ds/button` in a scratch app installs `@ds/base` and the button.
2. The token-compiler snippet prints `passed: true errors: 0`.

## Platform catalogue and tenant onboarding (§14): `pnpm platform`

1. Publish a tenant in the Studio, refresh the lab (`:5173`), Storybook (`:6006`) and `/studio/themes`: the tenant appears in each, in light and dark.
2. A tenant with one system shows no Theme picker. A tenant with a variant shows one, with its systems.
3. `/api/design-systems` answers 404 without a token and never with CORS headers.
4. A tenant onboarded from an export follows the [golden flow](docs/onboarding/GOLDEN-FLOW.md) and its sign-off table, and no platform code changed.

## Production (§11)

Before deploying, check the configuration table: `PLATFORM_ORIGIN`, `EMBED_SIGNING_JWK` (+ `_PREVIOUS`), `TRUSTED_PROXY_HOPS` and `DS_STORE_ROOT` set; the Studio and the test flags unset; a single instance.

Known deferred items: [ROADMAP.md](ROADMAP.md#deferred-known-not-done).
