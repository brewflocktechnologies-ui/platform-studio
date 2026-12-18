# Platform catalogue: new tenants in the lab, Storybook and the admin gallery

A tenant published in the Studio is visible, in light and dark, in the lab (`:5173`), in both Storybooks (`:6006` React, `:6007` Lit) and in an admin gallery on the dashboard, without a restart and without touching code. Components are unchanged: they read only `--ds-*` tokens, so a tenant needs nothing but its tokens on the page and the `data-ds-system` / `data-ds-mode` attributes.

## How it works

```
Studio publish ─► design-system store + tenant registry          (apps/dashboard: the source of truth)
                        │
   GET /api/design-systems      Bearer DS_CATALOG_TOKEN            who is published, at which version
   GET /ds/<id>/<version>/…     public, immutable                  manifest.json, tokens.json, tokens.css
                        │
   @ds/platform-client          Node: fetch, validate, build the catalogue
   └─ Vite plugin               virtual:ds-platform-catalog        refreshed on every page load
        ├─ lab (apps/lab)            published tenants inside the Tenant picker, plus a Theme
        │                              picker when the tenant has several systems
        ├─ React Storybook           published tenants inside the Tenant menu, variants in a Theme menu
        └─ Lit Storybook             the same menus
   Admin gallery: /studio/themes     reads the store directly, every tenant, light and dark
```

The dev servers read the catalogue **in Node**, never in the browser: no CORS on the tenant list (it is a customer list), and the token never reaches a page. Each tenant's `tokens.css` is inlined into the page, so the lab and Storybook do not talk to the platform from the browser at all.

## Quick start

```powershell
pnpm platform
```

`pnpm platform` makes one random catalogue token for the session and gives it to the dashboard (which serves the catalogue) and to the lab and both Storybooks (which read it). Then:

1. In the Studio, publish a tenant (see [the golden flow](../onboarding/GOLDEN-FLOW.md)).
2. Refresh the lab, `:6006` or `:6007`. The tenant is in the **Tenant** picker (lab) and the **Tenant** toolbar menu (Storybook), after Platform, Acme Corp and Globex.
3. Open `http://localhost:3000/studio/themes` for every tenant at once.

Running a server on its own (`pnpm dashboard`, `pnpm dev`, `pnpm storybook`)? Set the same `DS_CATALOG_TOKEN` (32 or more characters) for the dashboard and for each server that should read it; without it the feature is simply off and nothing changes.

## Configuration

Non-secret defaults live in [`design-platform.config.json`](../../design-platform.config.json) at the repo root (found by walking up from the app). Every setting can be overridden by an environment variable; the token is environment only. Precedence: environment, then file, then default.

| Setting | Environment | Default | Meaning |
|---|---|---|---|
| `platformUrl` | `DS_PLATFORM_URL` | `http://localhost:3000` (`pnpm platform` uses `http://127.0.0.1:3000`) | The dashboard's origin: no path, no credentials |
| `scope` | `DS_SCOPE` | `all` | `all` shows every tenant; `tenant` shows only `DS_TENANT` |
| `tenant` | `DS_TENANT` | none | Required for scope `tenant`; a valid tenant id |
| `includeInBuilds` | `DS_CATALOG_IN_BUILD` | off | Include tenants in a static build (`storybook:build`). Off, so a deployed Storybook never publishes the customer list |
| not in the file | `DS_CATALOG_REQUIRED` | off | Fail a static build when the catalogue cannot be loaded |
| `timeoutMs` | not in the environment | `3000` | Per request, 100 to 30000 |
| not in the file | `DS_CATALOG_TOKEN` | unset = feature off | Bearer token. The dashboard and the readers need the same value, at least 32 characters |

A mistake in the config (an unknown scope, a URL with a path, a short token) is shown as a message in the app, never a crash.

### Tenant-scoped runs

For a tenant-branded Storybook or lab:

```powershell
$env:DS_SCOPE = 'tenant'; $env:DS_TENANT = 'github'; pnpm storybook
```

Only that tenant is offered (the Tenant picker holds just it) and selected by default, and its default system is the one selected. The scoped catalogue holds **all** of that tenant's systems, so a tenant with a variant still shows the Theme picker (and the Theme menu in Storybook). Light, dark and system stay available.

### Static builds

`storybook build` runs the plugin in build mode. By default **tenants are excluded** (a built Storybook is usually deployed, and tenant names and colours are customer data). Set `DS_CATALOG_IN_BUILD=1` to include the tenants as of that moment; add `DS_CATALOG_REQUIRED=1` to fail the build when the platform cannot be read.

## What you see

- **Lab:** published tenants are buttons in the one **Tenant** picker (header and Settings), after Platform; selecting one selects the tenant's default system and renders the whole lab (dashboard, settings, Token Inspector) in its tokens. When the selected tenant has **more than one system**, a **Theme** picker appears (header and Settings, `theme-option-<systemId>` and `settings-theme-<systemId>`) listing that tenant's systems: "Default" for the default one, otherwise the system's label without its "<Tenant> - " prefix. Picking a tenant always selects that tenant's default system; a stored system that is no longer published falls back to Platform's Default. Tenants with one system never show a Theme picker.
- **Storybooks:** published tenants are items in the **Tenant** toolbar menu, after Platform (the value is the id of the tenant's default system). A separate **Theme** toolbar menu lists the *non-default* systems of every tenant ("GitHub - High contrast"); because a toolbar global cannot depend on another global, the decorator uses the Theme value only when it names a system of the selected Tenant, otherwise the tenant's default (a stale value falls back). The menus are computed when the preview loads, so a browser refresh shows tenants published since.
- **Admin gallery** (`/studio/themes`, admin host only): every registered tenant with the system it renders (its own after its first publish, otherwise a built-in), version, brand, canvas and text colours per mode, a link to its Studio, and a full light and dark preview loaded when the card is opened.
- **Problems** are shown, not hidden: a banner in the lab and a line in Storybook say why tenants are missing ("the platform rejected DS_CATALOG_TOKEN", "could not connect…", "HTTP 503"); the built-in systems keep working, and the last good tenants stay selectable (marked as the last that loaded).

## Refresh model

The plugin refetches whenever a page document is served, so **refreshing the browser tab** picks up new tenants. A catalogue is reused for 1.5 seconds so a page and the script that needs the same data share one request. The dashboard itself sees a new publish within the pointer's 60 second TTL at most (it also watches the pointer file).

Not covered: a page that is already open does not change by itself (no push); reload it. Production hot-reload is a later item in `ROADMAP.md`.

## Security

- `GET /api/design-systems` needs `Authorization: Bearer <DS_CATALOG_TOKEN>`; without a configured token it answers **404** like any unknown path, with a wrong or missing one **401**. The token is compared in constant time, must be 32+ characters, and is never accepted in a query string.
- It sends **no CORS headers** and `Cache-Control: no-store`: a page on another origin cannot read it even holding the token. It lists tenant names and hosts, which is why it is not public like `/ds/...`.
- It is **refused in production** (start-up validation), like the unauthenticated Studio, until the platform has admin authentication. Same single-instance and filesystem-store limits as the rest of the platform.
- The client treats everything the platform returns as untrusted: size caps, strict id and version rules, artifact URLs built from the id and version (the list's own `assets` are ignored), the token never follows a redirect, each manifest must describe exactly the id and version it was requested as, token maps must be complete, and the CSS must contain only `[data-ds-system="<id>"]` custom-property blocks (plus the OS-dark media query a published file uses). A system that fails is skipped with a warning. A tenant may not paint `:root`, which only the built-in Default does.
- Web fonts: `@font-face` rules are built (and validated) in the browser by the platform's own `fontFaceRule`, with sources made absolute on the platform origin.

## Troubleshooting

| What you see | Cause |
|---|---|
| No published tenants in the Tenant picker or menu, no message | `DS_CATALOG_TOKEN` is not set for that server (the feature is off), or no tenant has published its own system yet |
| "the platform has no catalogue (is DS_CATALOG_TOKEN set on the dashboard too?)" | The dashboard has no token (404). Restart it with the same token |
| "the platform rejected DS_CATALOG_TOKEN" | Different tokens on the two sides |
| "could not connect (…)" / "timed out after N ms" | The dashboard is not running or `DS_PLATFORM_URL` is wrong |
| "tenant "x" has no published design system on the platform" | `DS_SCOPE=tenant` for a tenant that has not published |
| "Skipped N platform system(s): …" | That tenant's files failed validation; the message names it and why |
| A tenant is missing right after publishing | Refresh the page; the catalogue is reused for 1.5 s and the dashboard's pointer TTL is 60 s |
| The lab shows "Failed to resolve import virtual:ds-platform-catalog" | The dev server started before the config changed: restart it (`pnpm platform` again) |

## Adding another app

In a Vite app's config, `plugins: [platformCatalog()]` from `@ds/platform-client/vite`. In its entry, `import catalog from 'virtual:ds-platform-catalog'` (add `/// <reference types="@ds/platform-client/virtual" />`), call `injectPlatformStyle(catalog)` from `@ds/platform-client/browser`, and pass `catalog.systems.map((s) => s.system)` to `DesignSystemProvider` beside any built-ins. Do not import the package root in browser code (it reads files). The browser entry also holds the shared picker logic: `catalogTenants` (one entry per tenant, with its default system), `tenantOfCatalogSystem` (a system id to its tenant, Platform when unknown), `tenantToolbar` (the Tenant menu), `selectedSystem` (a menu value to a system id, `default` when stale), and for several systems per tenant `tenantSystems`, `variantLabel`, `themeToolbarItems` (the Storybook Theme menu) and `previewSystem` (Tenant plus Theme value to one system id).

### Several systems per tenant and the `default` flag

A tenant's systems are separate entries of `GET /api/design-systems`, all with the same `tenant.id`: the default system's id is the tenant id, a variant's is `<tenant>--<variant>` (`variantSystemId`, `tenantOfSystemId` in `@ds/tokens`), and a variant's label is "<Tenant name> - <Variant label>". Entries carry an additive, optional boolean `default` (true for the tenant's default system). `@ds/platform-client` validates it (anything but a boolean is ignored, it is never required) and exposes it as `PlatformSystem.default`. A tenant's default system is the one flagged `default`, else the one whose id is the tenant's id, else the first (`pickDefaultSystem`); in a tenant-scoped run `defaultSystem` is that system and the catalogue holds every system of the tenant.

Two rules for code that a Vite config imports, because Vite loads workspace packages in plain Node: relative imports carry their `.ts` extension, and the only runtime imports from `@ds/tokens` are its self-contained `ids` and `canonical` entries. A test (`packages/platform-client/test/node-native.test.ts`) fails if either is broken.
