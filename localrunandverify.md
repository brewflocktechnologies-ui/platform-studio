# Local run and verification

How to run the platform locally and verify it, automatically and by hand. It covers every phase of [proposal 001](docs/proposals/001-lit-and-shadcn-component-libraries.md), all of which are implemented: the lab, the token compiler, `@ds/react` and the Next dashboard, `@ds/lit` and the chat embed, the AT-13 parity matrix, real embed auth, the Design System Studio, the dashboard as the embed platform, and distribution (shadcn registry, npm packaging, Storybook 10).

Commands are written for **Windows PowerShell 5.1**. Run them from the repository root unless a step says otherwise.

## 1. Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | 22 or later (Style Dictionary 5 needs it; verified on 24.20) | `node --version` |
| pnpm | 10.x (`packageManager` pins 10.16.0) | `pnpm --version` |
| Git | any recent | `git --version` |
| A browser that resolves `*.localhost` to loopback | Chrome, Edge or Firefox (for the manual checks) | |
| `curl.exe` | ships with Windows 10 and later | `curl.exe --version` |

Ports used locally: 3000 (dashboard), 3100–3102 (dashboard e2e), 5173 (lab), 5174 and 5175 (embed fixture), 6006 and 6007 (Storybooks). Section 12 lists the environment variables that move them.

## 2. First-time setup

```powershell
pnpm install
pnpm playwright:install
pnpm --filter embed-fixture exec playwright install firefox webkit
```

- `pnpm install` installs the workspace.
- `pnpm playwright:install` downloads Chromium for Playwright 1.65.1, which every package uses (`pnpm --filter lab exec playwright install chromium`). The lab, dashboard and embed e2e suites and the Vitest browser-mode tests (`@ds/engine`, `@ds/lit`) need it.
- The third command downloads Firefox and WebKit. Only the embed e2e suite needs them, because it runs in Chromium, Firefox and WebKit.

## 2a. Start the whole platform (startup order)

Start everything with one command. It runs the shared build steps once, in the right order, then starts every server in parallel:

```powershell
pnpm platform
```

The order it enforces:
1. `pnpm tokens`: design systems into `packages/tokens/dist` (skipped when the token sources are unchanged).
2. `pnpm --filter @ds/embed build`: the embed bundle, which both the dashboard and the embed fixture serve.
3. `pnpm --filter dashboard dev:prepare`: the dashboard's Lit pre-bundle and its seeded `.data/` store. The GitHub, Google and Microsoft sample tenants are not added here: run `pnpm --filter dashboard onboard:samples` when you want them (published from `docs/onboarding/*/inputs`; a tenant already published is left alone).
4. In parallel, with no rebuilding: lab (5173), dashboard (3000), embed fixture (5174 and 5175), and Storybook (6006 React, 6007 Lit).

It waits until each server answers, then prints the URLs:

```text
[platform] ready   lab        http://localhost:5173/
[platform] ready   dashboard  http://localhost:3000/
[platform] ready   fixture    http://localhost:5174/clean.html
[platform] ready   storybook  http://localhost:6006/
```

- **Stop:** Ctrl+C stops everything. If a terminal was closed, or anything is left over, run `pnpm clean:slate`. It stops every platform server started from this repo, including orphans, and never touches processes outside the repo.
- **Subset:** `pnpm platform --only=lab,dashboard` starts only some servers.
- **Check it's healthy:** with the platform running, `pnpm smoke` runs 10 HTTP checks against the live servers:
  - every server answers;
  - tenant from the Host header;
  - CDN cache policy;
  - panel CSP;
  - JWKS public only;
  - the Studio closed to unknown hosts;
  - the token API requires a secret.

  Expect all checks to pass (the count is in `docs/regression/CHECKLIST.md`, step 4.2).

The per-app commands in the later sections (`pnpm dev`, `pnpm dashboard`, `pnpm embed:fixture`, `pnpm storybook`) still work on their own. The token build is safe to run concurrently: it holds a lock and skips when nothing changed. Start them one after another rather than all at once, though, because the dashboard and the fixture each rebuild the embed bundle. `pnpm platform` avoids that.

## 2b. Regression

The full regression, from a clean slate to live smoke checks, is defined in [docs/regression/CHECKLIST.md](docs/regression/CHECKLIST.md), with expected counts for every gate. Ask Claude Code to **"run regression"** and it follows the `run-regression` skill (`.claude/skills/run-regression/SKILL.md`):
1. It stops every server, removes build outputs and reinstalls from the lockfile.
2. It builds, typechecks and runs the unit tests.
3. It runs packaging and the three e2e suites in parallel agents.
4. It starts the platform and runs the smoke and visual checks.
5. It reports GREEN or RED against the baseline.

To do the same by hand, follow the checklist's phases in order. Start with:

```powershell
pnpm clean:slate --outputs
pnpm install --frozen-lockfile
```

## 3. Automated quality gates

Run these in order. Each must pass before a change is committed. The [regression checklist](docs/regression/CHECKLIST.md) is the complete, ordered version, with baselines.

### 3.1 Build the design systems

```powershell
pnpm tokens
```

Builds every built-in design system into `packages/tokens/dist/`: `ds/<id>/<version>/{tokens.css,tokens.json,manifest.json}`, `ds/<id>/current.json`, `css/all.css` and `systems.json`. Expected output: one line `system default ... 79 tokens × 2 modes`, then `css    all.css              1 design systems bundled`. Default is the only built-in system: tenants (including the sample tenants `github`, `google` and `microsoft`, which `onboard:samples` adds on request) are Studio data, published at runtime, not built here.

Direct `pnpm --filter …` commands don't build tokens first. If one fails with `Cannot find module '../dist/systems.json'`, run `pnpm tokens`.

### 3.2 Type-check

```powershell
pnpm typecheck
```

Runs `tsc` in every package. Turbo's `typecheck` task depends on `build`, so this also runs every build first: `next build` for the dashboard (with the Lit pre-bundle), both `@ds/embed` builds, the `@ds/lit` and `@ds/react` `dist` builds with `cem analyze`, and the lab's Vite build. It takes a few minutes, and a build error shows up as a typecheck failure. The dashboard's own typecheck is `next typegen && tsc`.

### 3.3 Unit, browser and conformance tests

```powershell
pnpm test
```

Runs 16 Turbo tasks: the builds the tests need, then every Vitest suite. `@ds/embed` also runs `size-limit`. Every suite must pass; the expected counts per package are the baselines in [docs/regression/CHECKLIST.md](docs/regression/CHECKLIST.md) (`pnpm test --force` bypasses the Turbo cache).

| Package | What it proves |
|---|---|
| `@ds/tokens` | canonical contract and versioning, derive rules, adapters, frozen output format, filesystem store, `fontFaceRule`, WCAG AA for Default × mode |
| `@ds/token-compiler` | the built-in system byte-equal to the static build; DTCG, resolver and shadcn importers and the seed generator; sanitizer (3,000-payload fuzz); HCT generator; 200-seed WCAG corpus; publish gate; security limits |
| `@ds/engine` | core, React providers, Next helpers, embed theming and `adoptStyles` (jsdom), plus a real-Chromium test that a hostile host page cannot override embed tokens |
| `@ds/react` | Button, Input, Card behaviour and accessibility |
| `@ds/lit` | Lit primitives and chat components in real Chromium: form association, focus, theming, native scoped registries and the random-alias fallback |
| `@ds/embed` | config validation, protocol schemas, origin rules, panel session state machine, web fonts, `@ds/embed/server` (canonical paths, `panelCsp`, headers); then `size-limit` |
| `@ds/embed-auth` | tenant registry, hashed secrets, Ed25519 keys and JWKS, mint and verify (every claim), `tkid` revocation, single-use `jti`, sessions, rate limits, the HTTP handlers |
| `@ds/conformance` | one implementation per component per runtime, no hardcoded colours, canonical tokens only, Tailwind and Lit rules, logical properties, no Radix, component contract |
| `dashboard` | published-version resolver, tenant registry, Studio repository, actions, fonts, versions, recompile, embed config, startup validation and embed registry |
| `lab` | app shell, switchers, Settings, Token Inspector, parity page |

`size-limit` budgets (part of `@ds/embed`'s `test`; or `pnpm --filter @ds/embed size` after `pnpm --filter @ds/embed build`):

| Bundle | Limit (gzip) | Measured |
|---|---|---|
| `loader.js` (all that loads before the launcher chunk) | 15 kB | 1.27 kB |
| launcher chunk, with Lit and shared chunks | 35 kB | 16.89 kB |
| panel (on demand) | informational | 26.11 kB |

### 3.4 End-to-end suites

These are long. Close any dev servers on the ports they use first.

```powershell
pnpm playwright
```

The lab suite in Chromium (count: the checklist). It covers theming (AT-4–9 restated for one built-in system), platform tenants on a stub platform (one Tenant picker, a Theme selector only for a tenant with several systems) and the AT-13 parity matrix: Default, plus a published tenant and its variant, × 2 modes × LTR/RTL, plus axe. It rewrites `apps/lab/screenshots/*.png` (see section 12).

```powershell
pnpm dashboard:e2e
```

The dashboard suite in Chromium (count: the checklist). It builds `@ds/embed`, seeds a temporary store, runs `next build` and `next start` on **3100** (bound to 127.0.0.1, never reusing a server) and serves a test tenant site on 3101. It covers SSR first paint for every host, the mode cookie without JavaScript, spoofed headers, the `/ds` CDN, the Studio flows (brand basics, a second design system `<tenant>--<variant>` in `systems.spec.ts`, DTCG import and mapping, shadcn import with contrast fixes, rollback, fonts, axe, access rules, no-JS forms, the stable embed snippet), the embed end to end against the dashboard (5 tests), and the production startup refusals (on 3102).

```powershell
pnpm embed:e2e
```

The embed fixture suite in Chromium, Firefox and WebKit (count: the checklist; 3 skipped). The skipped ones are the WebKit variants of the AT-14 native scoped-registry runs, because WebKit has no constructible scoped registry yet (the fallback variant covers it). It covers AT-14, AT-15 with real auth, web fonts, strict-CSP hosts, robustness, keyboard and axe. It builds `@ds/embed` first and starts the fixture itself, or reuses one already running on 5174.

### 3.5 Distribution checks

```powershell
pnpm pack:check
```

Builds and packs `@ds/lit` and `@ds/react` (`pnpm pack` applies `publishConfig`, so the exports point at `dist/`). It checks each tarball (only `package.json` and `dist/`, the expected entry points, no `workspace:` ranges), installs both into a scratch app outside the repo, imports them in Node, and type-checks a consumer under `nodenext` and `bundler` resolution. It needs network access for the scratch install.

```powershell
pnpm storybook:build
```

Builds the React Storybook into `apps/storybook/storybook-static/` and the Lit Storybook into `packages/lit/storybook-static/`, as two separate Storybooks (output gitignored).

```powershell
pnpm registry
```

Validates `packages/react/registry.json`, runs `shadcn build` and adapts the sources. It writes `packages/react/public/r/{base,button,input,card}.json` (gitignored). Section 10 shows how to try it.

## 4. Lab

```powershell
pnpm dev
```

Open http://localhost:5173. The lab is the internal Vite app that exercises Default and the tenants of the platform catalogue with `@ds/react` and `@ds/lit`. Without a platform it offers only Platform (Default); with `pnpm platform` (which shares the catalogue token) the **Tenant** picker also lists the tenants published in the Studio, refreshed on a browser refresh.

### Human verification: lab

1. **The lab loads.** You see the header with the Tenant and Mode pickers, KPI cards and a primary button. Start the whole platform with `pnpm platform` so the Tenant picker has tenants: it onboards and publishes GitHub, Google and Microsoft into the dev store for you.
2. **Platform is Default.** With Platform selected, `<html>` shows `data-ds-system="default"`. There is no Theme selector.
3. **Switch tenant.** Click a published tenant (for example GitHub). The brand colour changes, and `<html>` shows `data-ds-system="github"`. The picker lists published tenants only. Add a variant in the tenant's Studio (**New design system**, section 6), publish it and refresh the lab: a **Theme** selector appears (header and Settings) with "Default" and the variant, and `<html>` shows `data-ds-system="github--<variant>"`. Choosing a tenant always selects its default system.
4. **Switch mode.** Click Dark, then Light. The canvas, cards and text change. `<html>` shows `data-ds-mode` and `style="color-scheme: …"`.
5. **System mode.** Click System. In DevTools → Rendering, set "Emulate CSS prefers-color-scheme" to dark, then light. The page follows live.
6. **Persistence without a flash.** Choose GitHub and Dark, then reload. The page comes back in the same state with no light flash. Application → Local Storage → `mvpds` holds `{"system":"github","mode":"dark"}`.
7. **Settings.** The Appearance card offers the same choices and drives the same state as the header.
8. **Token Inspector.** The summary shows the system, mode and 95 tokens. Under GitHub, brand tokens show origin `authored` and the rest `base`. The Contrast table lists the WCAG checks. Every contrast row passes in every system and mode. Type `radius` in the filter: only radius tokens remain.
9. **Parity (AT-13).** Open **Parity**. The same specimen renders twice, in React and in Lit: every Button variant × size plus disabled, the Input with label, hint, required, error and disabled, and the Card with title, subtitle, actions and footer. Switch systems and modes: both columns change identically. Tab through both columns: the focus rings match.
10. **RTL.** On Parity, click RTL. Both specimens mirror (labels, padding and card actions move to the other side), and still match each other. Click LTR to go back.

## 5. Dashboard

```powershell
pnpm dashboard
```

Builds tokens, `@ds/embed` and the Lit pre-bundle, seeds a local store in `apps/dashboard/.data/` (gitignored) with the built-in systems, then starts `next dev` on **127.0.0.1:3000** with `apps/dashboard/.env.development` (`STUDIO_ENABLED=1`, `DS_STORE_ROOT=.data/ds`, `STUDIO_ADMIN_HOST=localhost:3000`). The tenant comes **only** from the `Host` header:

| URL | Tenant | Design system |
|---|---|---|
| http://localhost:3000 | Platform | `default` |
| http://github.localhost:3000 | GitHub | `github` (onboarded by `pnpm dashboard`) |
| http://google.localhost:3000 | Google | `google` (onboarded by `pnpm dashboard`) |
| http://microsoft.localhost:3000 | Microsoft | `microsoft` (onboarded by `pnpm dashboard`) |

A tenant with more than one design system (Studio, section 6) also gets a system picker in **Settings** (`system-option-<id>`), stored in the `ds-system` cookie and limited to that tenant's own systems.

Any other host renders Platform. The Studio never falls back like that: it returns 404 for unknown hosts.

### Human verification: dashboard

1. **Tenants by host.** Open the four URLs above. The header shows Platform, GitHub, Google and Microsoft, and the primary button ("New report") takes each brand's colour and shape. In DevTools → Elements, `<html>` shows the matching `data-ds-system`, and `<head>` links `/ds/<id>/<version>/tokens.css`.
2. **Server-rendered first paint.** View the page source (Ctrl+U). `<html>` already carries `data-ds-system` and the `tokens.css` link is there. With no mode cookie there is no `data-ds-mode`: the small inline script resolves `system` before the first paint.
3. **Mode cookie.** Open Settings and click Dark, Light and System. The page restyles without a reload. Application → Cookies shows `ds-mode` set to your choice (`Path=/`, `SameSite=Lax`, one year). Reload and view the source again: the server now renders `data-ds-mode="dark"` and `style="color-scheme:dark"` on `<html>`.
4. **System mode follows the OS.** With System selected, set DevTools → Rendering → "Emulate CSS prefers-color-scheme" to dark, then light. The page follows live. With Dark or Light selected, it doesn't.
5. **No JavaScript.** DevTools → Command menu (Ctrl+Shift+P) → "Disable JavaScript", then reload. With the cookie set to dark, the page is still dark. With System, it follows the emulated scheme through `tokens.css` alone. Re-enable JavaScript afterwards.
6. **`/ds` cache headers.** In a second PowerShell window:

   ```powershell
   curl.exe -s -D - -o NUL http://127.0.0.1:3000/ds/default/current.json
   ```

   Expect `200`, `Cache-Control: public, max-age=60, stale-while-revalidate=600` and `Access-Control-Allow-Origin: *`. In DevTools → Network, `tokens.css` is `public, max-age=31536000, immutable`. Any other path under `/ds/`, for example `/ds/default/0.1.0/other.txt`, is a 404 with `no-store`.
7. **Spoofed headers are ignored.**

   ```powershell
   curl.exe -s -H "X-Forwarded-Host: github.localhost" http://127.0.0.1:3000/ | Select-String -Pattern 'data-ds-system="[^"]*"' | ForEach-Object { $_.Matches[0].Value }
   ```

   This prints `data-ds-system="default"`.

## 6. Design System Studio

With `pnpm dashboard` running, the Studio is at `/studio` on every registered tenant host. In development it is on because of `.env.development`. It has **no authentication**: production refuses to start with it enabled (section 11).

- **The admin host** (`STUDIO_ADMIN_HOST`, here `localhost:3000`, port included): http://localhost:3000/studio is the Platform tenant's Studio plus the **Tenants** card, where tenants are added.
- **A tenant host**, for example http://github.localhost:3000/studio: that tenant's Studio, without tenant management.

Sample inputs are in the repository: `apps/dashboard/test/fixtures/figma-light.tokens.json`, `figma-dark.tokens.json` and `shadcn-low-contrast.css`, and a real WOFF2 font (Geist, OFL) at `apps/embed-fixture/fixtures/fonts/geist-latin.woff2`.

### Human verification: Studio

1. **Admin host and tenants as data.** Open http://localhost:3000/studio. The Tenants card lists Platform, GitHub, Google and Microsoft. In **Add a tenant**, enter Name `Initech`, Id `initech`, Host `initech.localhost`, and submit. The tenant appears in the list with no deploy. Open http://github.localhost:3000/studio: there is no Tenants card, because only the admin host manages tenants.
2. **Unknown hosts get a 404.** In PowerShell:

   ```powershell
   curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: evil.localhost:3000" http://127.0.0.1:3000/studio
   curl.exe -s -o NUL -w "%{http_code}`n" http://127.0.0.1:3000/studio
   curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: github.localhost:3000" http://127.0.0.1:3000/studio
   ```

   The output is `404` (unregistered host), `404` (bare IP) and `200` (a registered tenant). `proxy.ts` returns the 404 before rendering, and also for any Server Action POST from such a host.
3. **Seed wizard.** Open http://initech.localhost:3000/studio. In **Brand basics**, change the brand colour, set Corner style to Pill and Density to Comfortable. The preview below updates live in both light and dark, with the React and the Lit button side by side and identical. Click **Use these basics**: the status says "Draft generated from your brand basics." and the Draft card says "The draft passes the publish gate."
4. **Publish.** In **Publish**, keep version `1.0.0` and publish. The Versions table shows `1.0.0` as Current. Open http://initech.localhost:3000/: the dashboard renders the new brand, and the page source links `/ds/initech/1.0.0/tokens.css`.
5. **DTCG import and mapping.** Add another tenant (for example `hooli` on `hooli.localhost`) and open its Studio. In **Import DTCG tokens**, choose `figma-light.tokens.json` as the light file and `figma-dark.tokens.json` as the dark file, then import. The **Mapping** card lists source tokens with no canonical slot. Map `brand.text-link` to `color.brand.foreground`, `brand.outline` to `color.brand.stroke` and `shape.button-radius` to `radius.control`, leave the primitives unmapped, and save. The draft passes the gate. Publish it.
6. **Contrast fixes.** Add a third tenant and open its Studio. In **Import a shadcn theme**, paste the contents of `shadcn-low-contrast.css` and import. The Draft card says it does not pass the gate, the **Contrast** card lists failing pairs with their ratios ("needs 4.5"), and Publish is disabled with an explanation. Click **Apply all fixes** (or the per-pair fix button). The failures disappear, focus moves to the contrast results, and Publish becomes enabled. The fixed values are stored as pins, so regeneration keeps them.
7. **Rollback.** On a tenant you published, start again from **Start from a template**, tick "Replace the brand colour", choose another colour, use the template and publish `1.1.0`. In **Versions**, click **Make 1.0.0 current**. The tenant's pages render 1.0.0 again, and http://127.0.0.1:3000/ds/<tenant>/current.json returns `{"version":"1.0.0"}`.
8. **Fonts.** In a tenant's Studio, open **Upload a font**: Font name `Geist`, the file `apps/embed-fixture/fixtures/fonts/geist-latin.woff2`. Submit without ticking the licence checkbox: the form says "Check the highlighted fields.", focus moves to the checkbox, and your input is kept. Tick it and upload: the draft's base font becomes `ds-<tenant>-geist`. The draft font is private (served only under `/studio/fonts/…` on that tenant's host, `private, no-store`). Publish, then open the tenant's home page: a `@font-face` with `font-display:swap` points at `/fonts/<tenant>/<sha256>.woff2`, served `font/woff2`, `immutable`, with `Access-Control-Allow-Origin: *`. The body font starts with `ds-<tenant>-geist`. The same font list goes into the version's `manifest.json` (`fonts`), which the embed reads too.
9. **No JavaScript.** With JavaScript disabled, the Studio forms still work: each posts to its Server Action, and no input ever appears in the URL.

The recompile CLI (after a canonical minor) runs against the same store: `pnpm studio:recompile`. It publishes each Studio-managed tenant's current version again as the next patch.

## 7. Embedding a tenant's chat from the dashboard, end to end

The dashboard's origin (`PLATFORM_ORIGIN`, in development `http://localhost:3000`) is the embed platform. It serves the loader and panel at `/embed/v1/*`, `POST /api/embed/token`, `POST /api/embed/session` and `GET /.well-known/embed-jwks.json`. In development the signing key is ephemeral: it changes on every restart of `pnpm dashboard`, which invalidates earlier tokens.

A tenant can embed only **its own** design systems: its default (system id equal to its tenant id, which it gets at its first Studio publish) and any variant `<tenant>--<variant>` it added. A system the tenant does not own gets no panel. The Platform tenant never can.

1. **GitHub is already published.** `pnpm dashboard` onboarded it. Open http://github.localhost:3000/studio: the Embed card's snippet shows `data-system="github"` (a tenant that has not published yet shows `data-system="default"`, and its snippet changes to its own id at its first publish, which never changes again).
2. **Allowed origins.** In the **Embed** card, under **Allowed origins**, add `http://localhost:8080`. Exact origins only: https, plus `http://localhost` in development. Wildcards and paths are refused.
3. **Secret, shown once.** Issue it in **the tenant's own Studio**, http://github.localhost:3000/studio, whose heading reads "GitHub on github.localhost". `http://localhost:3000/studio` is the Platform tenant's Studio: a secret issued there is refused for `github` with 401 `invalid_client`, and Platform can never embed a chat. Under **Backend secrets**, click **Issue a new secret**. The secret is shown once, with "store it in your backend's secret manager now". Copy it. Reload the page: only the key id and its issue date remain. The platform stores only a SHA-256 hash.
4. **Host backend example.** **Your backend and page** shows the `curl` call your server makes and the `getToken` page snippet. Save this script **outside the repository**, for example as `C:\temp\ds-site\site.mjs`. It plays a tenant's site on http://localhost:8080 and its backend:

   ```js
   import { createServer } from 'node:http';

   const PLATFORM = 'http://localhost:3000';   // the loader and panel origin (PLATFORM_ORIGIN)
   const API = 'http://127.0.0.1:3000';        // server to server: the dev server listens on 127.0.0.1
   const SECRET = process.env.DS_EMBED_SECRET; // never sent to the browser

   const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>GitHub shop</title>
   <script>
     window.dsChat = { getToken: () => fetch('/backend/embed-token', { method: 'POST' })
       .then((r) => (r.ok ? r.json().then((b) => b.token) : undefined)) };
   </script>
   <script src="${PLATFORM}/embed/v1/loader.js" data-system="github" data-mode="system" async></script>
   </head><body><main><h1>GitHub shop</h1></main></body></html>`;

   createServer(async (req, res) => {
     if (req.method === 'POST' && req.url === '/backend/embed-token') {
       // A real backend authenticates its user first (`sub` is its user id, `name` the greeting).
       // Tokens are single use: mint one per call.
       let r;
       try {
         r = await fetch(`${API}/api/embed/token`, {
           method: 'POST',
           headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' },
           body: JSON.stringify({ tenant: 'github', sub: 'user-1', name: 'Ada Lovelace', origin: `http://${req.headers.host}` }),
         });
       } catch {
         console.log('token request failed: is the dashboard running on 127.0.0.1:3000?');
         res.writeHead(502, { 'Content-Type': 'application/json' }).end('{"error":"platform_unreachable"}');
         return;
       }
       if (!r.ok) console.log(`token request refused: ${r.status} ${await r.clone().text()}`);
       res.writeHead(r.ok ? 200 : 502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
       res.end(r.ok ? await r.text() : JSON.stringify({ error: 'token_unavailable', status: r.status }));
       return;
     }
     res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
   }).listen(8080, () => console.log('http://localhost:8080'));
   ```

   Run it in a new PowerShell window, with the secret from step 3:

   ```powershell
   $env:DS_EMBED_SECRET = '<the secret>'
   node C:\temp\ds-site\site.mjs
   ```

   The secret stays in that window's environment, never in a file or the repository. The script prints the reason for every refused token request in its own window.

   **Another port.** The page's origin must be exactly one of the tenant's allowed origins. To run the site on another port (for example 5174, once that origin is allowed), change the port in the last line of the script and add `http://localhost:<port>` under **Allowed origins**. Stop the embed fixture first if it holds the port (`EADDRINUSE`).

5. **The chat on the tenant's site.** Open http://localhost:8080. The GitHub chat launcher appears in the bottom inline-end corner, in GitHub's published brand. Open it: the panel loads from `localhost:3000`, authenticated (the composer is enabled), and accepts a message. DevTools → Network shows `POST /backend/embed-token` (your backend) and `POST localhost:3000/api/embed/session`. No token appears in any URL.
6. **The token endpoint directly.** In a third PowerShell window (same `$env:DS_EMBED_SECRET`):

   ```powershell
   $body = '{"tenant":"github","sub":"user-1","origin":"http://localhost:8080"}'
   Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3000/api/embed/token -Headers @{ Authorization = "Bearer $env:DS_EMBED_SECRET" } -ContentType 'application/json' -Body $body
   ```

   This returns `token` and `exp`. With `"origin":"http://localhost:9999"` (not allowed) it fails with 403. With a wrong secret it fails with 401.
7. **Not allowed elsewhere.** Open http://127.0.0.1:8080 (another origin, not on the list). The backend gets no token for it (403), and the panel is blocked by `frame-ancestors`, so the snippet copied to an unlisted site gets no session.
8. **Panel headers.**

   ```powershell
   curl.exe -s -D - -o NUL "http://127.0.0.1:3000/embed/v1/panel.html?system=github"
   ```

   Expect `Cache-Control: private, no-store` and `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors http://localhost:8080`. With `?system=default` (no tenant owns it) it is `frame-ancestors 'none'`. `/embed/v1/Panel.html` and other spellings are a 404.
9. **Revoke.** In the Embed card, click **Revoke** next to the key. The `Invoke-RestMethod` call from step 6 now fails with 401. Tokens it minted before are refused too (they carry its id as `tkid`). Reload http://localhost:8080 and open the chat: the panel shows "Sign-in required". Issue a new secret and restart the script with it to recover.
10. **JWKS.**

    ```powershell
    Invoke-RestMethod http://127.0.0.1:3000/.well-known/embed-jwks.json | ConvertTo-Json -Depth 5
    ```

    One key: `kty` `OKP`, `crv` `Ed25519`, `alg` `Ed25519`, `use` `sig`, and a `kid` starting with `ephemeral-` in development. There is only the public `x`, never `d`. The response is `public, max-age=300` with `Access-Control-Allow-Origin: *`.

Stop the site script with Ctrl+C when done.

**When the chat says "Sign-in required".** The composer is enabled only while the visitor has a session. Read the site script's window first, then the dashboard's log (`[embed] token.refused` or `[embed] session.refused`, with a `reason`):

| What you see | Cause | Fix |
|---|---|---|
| `token request refused: 401 {"error":"invalid_client"}` | The secret is another tenant's (often Platform's) or was revoked | Issue a new secret on http://github.localhost:3000/studio and restart the script with it |
| `token request refused: 403` | The page's origin is not in **Allowed origins** | Add the exact origin: `localhost` and `127.0.0.1` are different origins |
| `token request failed: is the dashboard running…` | Nothing listens on port 3000 | Start `pnpm dashboard` |
| Session `401 {"error":"invalid_token"}` right after restarting the dashboard | The development signing key changed | Reload the page: the script mints a new token on every call |
| Session `401 {"error":"invalid_token"}` on a fixture page pointed at `localhost:3000` | The page still gets tokens from the fixture's own test platform (`:5175`), which the dashboard does not trust | Use a site whose backend calls the dashboard, like the script above |

## 8. Embed fixture

```powershell
pnpm embed:fixture
```

Builds tokens and `@ds/embed`, then serves two origins from one command:
- **http://localhost:5174**: host pages (`apps/embed-fixture/pages`) and the host's backend (`host-backend.ts`, `POST /host-api/embed-token`), which holds the test-only tenant secrets and mints tokens server to server;
- **http://localhost:5175**: "our origin". It serves the embed build at `/embed/v1/`, the design-system CDN at `/ds/`, fonts at `/fonts/` and the embed auth API (`cdn-server.ts`, `platform.ts`).

`http://127.0.0.1:5174` serves the same pages under a foreign origin that no tenant allows. Every page has an RTL variant: `<page>-rtl.html`. After an embed source change, rerun the command, because the embed is built, not served by Vite HMR.

### Human verification: embed fixture

1. **Hostile and clean match.** Open http://localhost:5174/clean.html and http://localhost:5174/hostile.html side by side. The hostile page has Comic Sans, magenta uppercase text, `html { font-size: 10px }`, red zero-radius `--ds-*` overrides, a rule on the widget tag and its own `ds-button`. The GitHub chat launcher looks the same on both pages.
2. **Authenticated panel.** Click the launcher. The panel (an iframe from `localhost:5175`) opens with the same colours and radius, authenticated with a real token from the host backend (the composer is enabled). Send a message: it appears as your bubble.
3. **Keyboard.** Reload, Tab to the launcher and press Enter. The panel opens and focus moves to the Message box. Escape closes it and returns focus to the launcher. Space opens it too.
4. **RTL.** Open http://localhost:5174/clean-rtl.html and http://localhost:5174/hostile-rtl.html. The launcher sits bottom-left and the two pages still match. Open the panel: it is right-to-left.
5. **Foreign origin.** Open http://127.0.0.1:5174/clean.html. The launcher renders, but the panel is blocked by `frame-ancestors` and no session is opened.
6. **Web fonts.** Open http://localhost:5174/fonts.html (the `fontdemo` system with the Geist test font). DevTools → Network shows one `.woff2` from `localhost:5175/fonts/…` (`font/woff2`, `Access-Control-Allow-Origin: *`). The launcher text and the open panel both render in Geist. `@font-face` is added once to the host document (it doesn't work inside shadow roots) and once to the panel.
7. **Strict-CSP hosts.** Open http://localhost:5174/strict-csp.html (allow-list policy) and http://localhost:5174/strict-csp-nonce.html (nonce + `'strict-dynamic'`). Check the policy in DevTools → Network → the document's response headers. Open the chat and send a message. The Console shows no CSP violations, and the font loads. The policies are those in [docs/integration/embed-csp.md](docs/integration/embed-csp.md) (`host-csp.ts`).
8. **Mode.** With DevTools → Rendering → "Emulate CSS prefers-color-scheme", switch between dark and light. The launcher and the open panel both follow.
9. **Isolation in DevTools.** `<ds-chat-widget-v1>` has a shadow root, and the tokens sit on its inner `.ds-root`, not on `:host`. Before the panel opens, Network shows only `loader.js`, `current.json`, `tokens.json`, `manifest.json` and the hashed launcher chunks from 5175. No polyfill is loaded. The panel chunk loads only when you open it.

Without native scoped registries (WebKit today), internal tags are defined globally under random per-page aliases. Nothing on the host page is patched. `pnpm embed:e2e` covers that path in all three engines.

## 9. Storybook

```powershell
pnpm storybook
```

Runs two Storybook 10 dev servers in parallel: the React Storybook (`apps/storybook`, stories from `packages/react`) on **http://localhost:6006**, and the Lit web-components Storybook (`packages/lit`, CEM autodocs) on **http://localhost:6007**. They are two separate Storybooks: `pnpm storybook:react` and `pnpm storybook:lit` start either one alone.

### Human verification: Storybook

1. On http://localhost:6006, use the toolbar's Tenant and Mode menus on any Button, Input or Card story. The **Tenant** menu lists Platform plus the Studio tenants (after a browser refresh; needs `pnpm platform`). The **Theme** menu lists the non-default systems of tenants ("GitHub - Dark brand") and is empty when no tenant has a variant. The component restyles without a reload.
2. Open **Showcase → Tenants side by side** (one column per tenant: Platform plus the catalogue tenants) and the **Light and dark** story (every system in both modes).
3. **React only.** The sidebar on 6006 holds only the React stories (Button, Input, Card, Showcase). There is no Lit section.
4. **Lit.** Open http://localhost:6007. It has the same Tenant, Theme and Mode toolbar. Use it on the `ds-button`, `ds-input`, `ds-card` and chat stories, and check the autodocs pages (attributes, events, slots and parts from `custom-elements.json`).

## 10. Try the shadcn registry

Full guide: [docs/integration/shadcn-registry.md](docs/integration/shadcn-registry.md). A quick local try-out:

1. Build and serve the registry:

   ```powershell
   pnpm registry
   npx --yes http-server packages/react/public -p 4319 --cors
   ```

   http://localhost:4319/r/button.json returns the item JSON. Any static server works. The documented verification used `python -m http.server 4319`.

2. In a scratch Vite + React 19 + Tailwind 4 app **outside the repo**, with a shadcn `components.json` (the `@/…` aliases) that contains `"registries": { "@ds": "http://localhost:4319/r/{name}.json" }`:

   ```powershell
   npx shadcn@4.23.0 add @ds/button @ds/input @ds/card --yes
   ```

   This installs `@ds/base` first (`src/styles/ds-theme.css`, `src/styles/ds-bridge.css`, `src/lib/utils.ts`), then the three components. Follow steps 3–5 of the guide's consumer section (CSS imports, a `tokens.css`, `"node"` in `types`). The built app's primary button then takes the tenant's brand.

## 11. Production configuration checklist

The dashboard validates its configuration when the server starts (`apps/dashboard/src/server/startup.ts`, run from `instrumentation-node.ts`). On any problem it prints `[startup] …` and **exits** instead of serving. The messages never contain key material.

| Variable | Production | Meaning |
|---|---|---|
| `PLATFORM_ORIGIN` | **required** | This app's public origin, an exact `https` origin (for example `https://app.example.com`). It serves the loader and the panel, is the tokens' `iss`, and is the only allowed caller of the session endpoint. |
| `EMBED_SIGNING_JWK` | **required** | The current private Ed25519 JWK (JSON, with `kid`), from a secret manager, never committed. Validated with `createEmbedKeySet` at startup, so a malformed or public-only key fails at boot. |
| `EMBED_SIGNING_JWK_PREVIOUS` | optional | One JWK, or a JSON array of JWKs, still accepted for verification during a rotation (public parts only are used). |
| `TRUSTED_PROXY_HOPS` | **required, explicitly** | How many proxies in front of the app append to `X-Forwarded-For` (0–10). With N > 0, failed authentications are rate-limited per client address, taking the Nth entry from the right. With 0 there is no trustworthy address, so failures aren't limited by address. Successful mints stay limited per tenant key either way. |
| `DS_STORE_ROOT` | set it | The design-system store this app serves at `/ds/` (with `fonts/`). The Studio repository (tenant records, embed settings) is `studio/` beside it, or `STUDIO_DATA_ROOT`. If unset, the app serves the read-only built-in systems. |
| `STUDIO_ENABLED` | **unset** | The Studio has no admin authentication yet. `STUDIO_ENABLED=1` in production stops the server at start. |
| `STUDIO_ADMIN_HOST` | unset | Only meaningful with the Studio on. |
| `EMBED_ALLOW_LOCALHOST`, `EMBED_EPHEMERAL_SIGNING_KEY`, `STUDIO_E2E_UNAUTHENTICATED` | **unset** | Test-only. With `NODE_ENV=production` they are accepted only when `PLATFORM_ORIGIN`'s host is loopback (the e2e build), and refused at start otherwise. |

Also:
- **Run a single instance.** The replay guard (single-use `jti`), the panel sessions and the rate limiters live in process memory (`apps/dashboard/src/server/embed/platform.ts`). A second instance would accept a replayed token and double every quota. Scale out only after providing shared implementations through `createEmbedAuthApi`'s options (for example Redis with TTLs).
- **Make `Host` trustworthy.** The tenant comes from `Host` only. Behind a proxy or CDN, forward only allow-listed host names.
- **Tenant data.** With the Studio off, production serves the store and the Studio repository (tenants, allowed origins, key hashes) as they are on disk. Until admin authentication exists, that data has to be prepared in a trusted environment.

Startup refuses to serve when:
- `PLATFORM_ORIGIN` is missing, or isn't an exact https origin;
- `EMBED_SIGNING_JWK` is missing, isn't JSON, isn't a private JWK, or fails to import (and the same for `EMBED_SIGNING_JWK_PREVIOUS`);
- `TRUSTED_PROXY_HOPS` is missing or empty, or isn't an integer from 0 to 10;
- `STUDIO_ENABLED=1` (unauthenticated Studio);
- a test-only flag is set while `PLATFORM_ORIGIN` isn't loopback.

`apps/dashboard/e2e/startup.spec.ts` runs `next start` with the Studio on, a test-only flag and no proxy hop count on a real origin, and checks that each exits non-zero with its `[startup]` message and without the key. Separately, `STUDIO_ENABLED=1` without `DS_STORE_ROOT` throws when the storage module loads.

## 12. Troubleshooting

- **`Cannot find module '../dist/systems.json'`** or missing CSS: run `pnpm tokens`. Direct `pnpm --filter` commands don't build tokens first.
- **Browser tests fail to launch a browser:** run `pnpm playwright:install`. For Firefox or WebKit in `pnpm embed:e2e`, run `pnpm --filter embed-fixture exec playwright install firefox webkit`.
- **Port in use.** Find the process with `Get-NetTCPConnection -LocalPort 3000 -State Listen` and stop it. Or move the port:
  - lab: 5173, `--strictPort` (fixed);
  - dashboard dev: 3000 (fixed; `STUDIO_ADMIN_HOST` and the default `PLATFORM_ORIGIN` assume it);
  - dashboard e2e: `$env:DASHBOARD_E2E_PORT` (default 3100), `$env:DASHBOARD_E2E_HOST_PORT` (default the next port), and the startup test uses the e2e port + 2. The suite never reuses a server;
  - embed fixture: `$env:EMBED_HOST_PORT` and `$env:EMBED_CDN_PORT` (defaults 5174 and 5175, both strict), for example to run beside another checkout;
  - Storybook: 6006 (React) and 6007 (Lit), two separate Storybooks.
- **Lab screenshots changed.** `pnpm playwright` rewrites `apps/lab/screenshots/*.png`, and re-runs often differ only by anti-aliasing noise. Look at them, and revert with `git checkout -- apps/lab/screenshots` when nothing visible changed.
- **`github.localhost` does not load:** use a browser that resolves `*.localhost` to loopback (Chrome, Edge, Firefox). From scripts, send the host explicitly: `curl.exe -H "Host: github.localhost:3000" http://127.0.0.1:3000/`.
- **The dashboard always shows Platform:** the tenant comes from `Host` only. Headers such as `X-Forwarded-Host` are ignored by design.
- **`/studio` is a 404:** the host isn't a registered tenant host (bare IPs and unknown names never fall back), or the server isn't running with `STUDIO_ENABLED=1`. Tenant management appears only on `STUDIO_ADMIN_HOST` (`localhost:3000`, port included).
- **The Embed card says the chat can't be embedded yet:** publish the tenant's own system first. Until then the tenant renders a shared built-in.
- **Panel shows "Sign-in required" after restarting `pnpm dashboard`:** the development signing key is ephemeral. Reload the host page so it fetches a new token.
- **MCU ESM quirk:** `@material/material-color-utilities` 0.4.0 ships ESM with extensionless relative imports that Node's own resolver rejects. Run token-compiler code through Vitest (`server.deps.inline` in its config) or `tsx`, as in section 13, not plain `node`.
- **Lit decorators fail to compile** (`accessor` fields, "decorators are not valid here"): `@ds/lit` uses standard TC39 decorators. Any Vite or Vitest config that compiles it needs `esbuild: { target: 'es2022' }`. Next can't parse them at all, so the dashboard uses an esbuild pre-bundle (`apps/dashboard/scripts/build-lit.mjs` → `public/vendor/ds-lit.js`).
- **`pnpm typecheck` is slow or fails in `next build`:** it runs every package build first, including `next build`. Read the build error above the typecheck output.
- **Embed fixture: 404 for `loader.js`:** `packages/embed/dist` is missing or stale. Rerun `pnpm embed:fixture`, or `pnpm --filter @ds/embed build`.
- **`pnpm --filter @ds/embed size` fails with no files:** build first (`pnpm --filter @ds/embed build`).
- **PowerShell and JSON files:** `Set-Content -Encoding utf8` writes a BOM that breaks `JSON.parse`. Use an editor, or `[IO.File]::WriteAllText($path, $text)`.

## 13. Try the token compiler

The Studio is its UI. To call it directly (after `pnpm tokens`):

```powershell
pnpm --filter @ds/tokens exec tsx -e "(async () => { const { builtInSystems } = await import('./src/catalog.ts'); const { compileDesignSystem } = await import('../token-compiler/src/index.ts'); const presets = builtInSystems.filter((s) => !s.manifest.extends); const { report } = await compileDesignSystem({ id: 'demo', label: 'Demo', version: '1.0.0', extends: 'default', source: { format: 'seed', seed: { primary: '#0F6CBD', corner: 'rounded', density: 'comfortable' } } }, { presets }); console.log('passed:', report.passed, 'errors:', report.errors.length, 'provenance:', report.provenance.light); })()"
```

Expected output (verified 2026-11-20):

```
passed: true errors: 0 provenance: { authored: 0, generated: 54, base: 25, derived: 0 }
```

With `id: 'default'`, the report's `errors` say the id is reserved (only the built-in id is). An id with `--` such as `github--x` is accepted by the compiler; the Studio is what checks that it is a variant of the tenant that publishes it. Seeds take `primary` (any CSS colour), optional `secondary`, `neutral` and `fontFamily`, `corner` (`sharp`, `rounded`, `pill`) and `density` (`compact`, `comfortable`). `report.contrast`, `report.suggestions` and `report.fix` explain any gate failure. The tests are the best tour: `pnpm --filter @ds/token-compiler test`.

## 14. Platform catalogue and tenant onboarding

Needs `pnpm platform` running (it gives the dashboard, the lab and both Storybooks one catalogue token).

1. Open `http://localhost:3000/studio` on a tenant host (for example `github.localhost:3000`), publish the tenant's own system, then refresh `http://localhost:5173`. The tenant is in the **Tenant** picker after Platform, GitHub, Google and Microsoft, with its own colours in light and dark.
2. If the tenant has a second system (`<tenant>--<variant>`), a **Theme** picker appears in the lab header and in Settings. It is absent for a tenant with one system.
3. Refresh `http://localhost:6006` (React) or `:6007` (Lit): the **Tenant** toolbar menu lists the same tenants, and the **Theme** menu lists only the selected tenant's systems (**Default**, then its others); it shows Default and cannot be opened for a tenant with one system.
4. Open `http://localhost:3000/studio/themes` on the admin host (`localhost:3000`): every tenant is listed with its system, version and colours, and a light and dark preview opens on demand.
5. Check the raw endpoint is closed to browsers: `http://localhost:3000/api/design-systems` returns 401 without a token when the dashboard has `DS_CATALOG_TOKEN` (404 when it has none), and no CORS headers are sent even with a valid one.
6. Onboarding a new tenant changes no code. Follow the [golden flow](docs/onboarding/GOLDEN-FLOW.md); the GitHub, Google and Microsoft examples in [docs/onboarding](docs/onboarding) show the inputs, mappings and sign-off. Progress is logged in `docs/onboarding/progress/registry.jsonl` (view it with `npx serve docs/onboarding/progress`).

Catalogue troubleshooting (messages in the lab and Storybook, what each one means): [docs/integration/platform-catalog.md](docs/integration/platform-catalog.md#troubleshooting).
