# Local run and verification

How to run the Design System Studio locally and verify it, automatically and by hand: the dashboard, the Studio, the chat widget customisation and the embed from the dashboard. (Spec and plan documents of the original project, and its lab, Storybook and embed-fixture apps, are not part of this repository.)

Commands are written for **Windows PowerShell 5.1**. Run them from the repository root unless a step says otherwise.

## 1. Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | 22 or later (Style Dictionary 5 needs it; verified on 24.20) | `node --version` |
| pnpm | 10.x (`packageManager` pins 10.16.0) | `pnpm --version` |
| Git | any recent | `git --version` |
| A browser that resolves `*.localhost` to loopback | Chrome, Edge or Firefox (for the manual checks) | |
| `curl.exe` | ships with Windows 10 and later | `curl.exe --version` |

Ports used locally: 3000 (dashboard) and 3100–3102 (dashboard e2e). Section 12 lists how to free them.

## 2. First-time setup

```powershell
pnpm install
pnpm --filter dashboard exec playwright install chromium   # once, for the dashboard e2e
```

- `pnpm install` installs the workspace. `design-tokens` and `lit-components` come from GitHub Packages, so your user-level `~/.npmrc` needs the `@brewflocktechnologies-ui` registry and a read token (never put the token in the repository).
- `pnpm dashboard` builds the embed and the Lit preview bundle, seeds a local store from the Default system and starts `next dev` on 127.0.0.1:3000.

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

With `pnpm dashboard` running, the Studio is at `/tenant-ds` on every registered tenant host. In development it is on because of `.env.development`. It has **no authentication**: production refuses to start with it enabled (section 11).

- **The admin host** (`STUDIO_ADMIN_HOST`, here `localhost:3000`, port included): http://localhost:3000/tenant-ds is the Platform tenant's Studio plus the **Tenants** card, where tenants are added.
- **A tenant host**, for example http://github.localhost:3000/tenant-ds: that tenant's Studio, without tenant management.

Sample inputs are in the repository: `apps/dashboard/test/fixtures/figma-light.tokens.json`, `figma-dark.tokens.json` and `shadcn-low-contrast.css`. For the font steps use any WOFF2 file under 2 MB.

### Human verification: Studio

1. **Admin host and tenants as data.** Open http://localhost:3000/tenant-ds. The Tenants card lists Platform, GitHub, Google and Microsoft. In **Add a tenant**, enter Name `Initech`, Id `initech`, Host `initech.localhost`, and submit. The tenant appears in the list with no deploy. Open http://github.localhost:3000/tenant-ds: there is no Tenants card, because only the admin host manages tenants.
2. **Unknown hosts get a 404.** In PowerShell:

   ```powershell
   curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: evil.localhost:3000" http://127.0.0.1:3000/tenant-ds
   curl.exe -s -o NUL -w "%{http_code}`n" http://127.0.0.1:3000/tenant-ds
   curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: github.localhost:3000" http://127.0.0.1:3000/tenant-ds
   ```

   The output is `404` (unregistered host), `404` (bare IP) and `200` (a registered tenant). `proxy.ts` returns the 404 before rendering, and also for any Server Action POST from such a host.
3. **Seed wizard.** Open http://initech.localhost:3000/tenant-ds. In **Brand basics**, change the brand colour, set Corner style to Pill and Density to Comfortable. The preview below updates live in both light and dark, with the React and the Lit button side by side and identical. Click **Use these basics**: the status says "Draft generated from your brand basics." and the Draft card says "The draft passes the publish gate."
4. **Publish.** In **Publish**, keep version `1.0.0` and publish. The Versions table shows `1.0.0` as Current. Open http://initech.localhost:3000/: the dashboard renders the new brand, and the page source links `/ds/initech/1.0.0/tokens.css`.
5. **DTCG import and mapping.** Add another tenant (for example `hooli` on `hooli.localhost`) and open its Studio. In **Import DTCG tokens**, choose `figma-light.tokens.json` as the light file and `figma-dark.tokens.json` as the dark file, then import. The **Mapping** card lists source tokens with no canonical slot. Map `brand.text-link` to `color.brand.foreground`, `brand.outline` to `color.brand.stroke` and `shape.button-radius` to `radius.control`, leave the primitives unmapped, and save. The draft passes the gate. Publish it.
6. **Contrast fixes.** Add a third tenant and open its Studio. In **Import a shadcn theme**, paste the contents of `shadcn-low-contrast.css` and import. The Draft card says it does not pass the gate, the **Contrast** card lists failing pairs with their ratios ("needs 4.5"), and Publish is disabled with an explanation. Click **Apply all fixes** (or the per-pair fix button). The failures disappear, focus moves to the contrast results, and Publish becomes enabled. The fixed values are stored as pins, so regeneration keeps them.
7. **Rollback.** On a tenant you published, start again from **Start from a template**, tick "Replace the brand colour", choose another colour, use the template and publish `1.1.0`. In **Versions**, click **Make 1.0.0 current**. The tenant's pages render 1.0.0 again, and http://127.0.0.1:3000/ds/<tenant>/current.json returns `{"version":"1.0.0"}`.
8. **Fonts.** In a tenant's Studio, open **Upload a font**: Font name `Geist`, any WOFF2 file under 2 MB. Submit without ticking the licence checkbox: the form says "Check the highlighted fields.", focus moves to the checkbox, and your input is kept. Tick it and upload: the draft's base font becomes `ds-<tenant>-geist`. The draft font is private (served only under `/tenant-ds/fonts/…` on that tenant's host, `private, no-store`). Publish, then open the tenant's home page: a `@font-face` with `font-display:swap` points at `/fonts/<tenant>/<sha256>.woff2`, served `font/woff2`, `immutable`, with `Access-Control-Allow-Origin: *`. The body font starts with `ds-<tenant>-geist`. The same font list goes into the version's `manifest.json` (`fonts`), which the embed reads too.
9. **No JavaScript.** With JavaScript disabled, the Studio forms still work: each posts to its Server Action, and no input ever appears in the URL.

The recompile CLI (after a canonical minor) runs against the same store: `pnpm studio:recompile`. It publishes each Studio-managed tenant's current version again as the next patch.

## 7. Embedding a tenant's chat from the dashboard, end to end

The dashboard's origin (`PLATFORM_ORIGIN`, in development `http://localhost:3000`) is the embed platform. It serves the loader and panel at `/embed/v1/*`, `POST /api/embed/token`, `POST /api/embed/session` and `GET /.well-known/embed-jwks.json`. In development the signing key is ephemeral: it changes on every restart of `pnpm dashboard`, which invalidates earlier tokens.

A tenant can embed only **its own** design systems: its default (system id equal to its tenant id, which it gets at its first Studio publish) and any variant `<tenant>--<variant>` it added. A system the tenant does not own gets no panel. The Platform tenant never can.

1. **GitHub is already published.** `pnpm dashboard` onboarded it. Open http://github.localhost:3000/tenant-ds: the Embed card's snippet shows `data-system="github"` (a tenant that has not published yet shows `data-system="default"`, and its snippet changes to its own id at its first publish, which never changes again).
2. **Allowed origins.** In the **Embed** card, under **Allowed origins**, add `http://localhost:8080`. Exact origins only: https, plus `http://localhost` in development. Wildcards and paths are refused.
3. **Secret, shown once.** Issue it in **the tenant's own Studio**, http://github.localhost:3000/tenant-ds, whose heading reads "GitHub on github.localhost". `http://localhost:3000/tenant-ds` is the Platform tenant's Studio: a secret issued there is refused for `github` with 401 `invalid_client`, and Platform can never embed a chat. Under **Backend secrets**, click **Issue a new secret**. The secret is shown once, with "store it in your backend's secret manager now". Copy it. Reload the page: only the key id and its issue date remain. The platform stores only a SHA-256 hash.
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

   **Another port.** The page's origin must be exactly one of the tenant's allowed origins. To run the site on another port (for example 5174, once that origin is allowed), change the port in the last line of the script and add `http://localhost:<port>` under **Allowed origins**.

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
| `token request refused: 401 {"error":"invalid_client"}` | The secret is another tenant's (often Platform's) or was revoked | Issue a new secret on http://github.localhost:3000/tenant-ds and restart the script with it |
| `token request refused: 403` | The page's origin is not in **Allowed origins** | Add the exact origin: `localhost` and `127.0.0.1` are different origins |
| `token request failed: is the dashboard running…` | Nothing listens on port 3000 | Start `pnpm dashboard` |
| Session `401 {"error":"invalid_token"}` right after restarting the dashboard | The development signing key changed | Reload the page: the script mints a new token on every call |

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

- **`pnpm install` cannot fetch `@brewflocktechnologies-ui/*`:** the scope's registry or token is missing from `~/.npmrc`.
- **Browser tests fail to launch a browser:** run `pnpm --filter dashboard exec playwright install chromium`.
- **Port in use.** Find the process with `Get-NetTCPConnection -LocalPort 3000 -State Listen` and stop it. The dashboard dev server is fixed on 3000 (`STUDIO_ADMIN_HOST` and the default `PLATFORM_ORIGIN` assume it); the e2e uses `$env:DASHBOARD_E2E_PORT` (default 3100) and `$env:DASHBOARD_E2E_HOST_PORT` (the next port).
- **`github.localhost` does not load:** use a browser that resolves `*.localhost` to loopback (Chrome, Edge, Firefox).
- **The dashboard always shows Platform:** the tenant comes from `Host` only. Headers such as `X-Forwarded-Host` are ignored.
- **`/tenant-ds` is a 404:** the host isn't a registered tenant host (bare IPs and unknown names never fall back), or `STUDIO_ENABLED` is not set (`apps/dashboard/.env.development`).
- **The Embed card says the chat can't be embedded yet:** publish the tenant's own system first.
- **Panel shows "Sign-in required" after restarting `pnpm dashboard`:** the development signing key is ephemeral. Reload the host page.
- **Previews are empty:** `public/vendor/ds-lit.js` is missing; `pnpm dashboard` builds it (`node apps/dashboard/scripts/build-lit.mjs`).
- **`pnpm typecheck` is slow or fails in `next build`:** it runs every package build first, including `next build`.
- **`pnpm --filter @ds/embed size` fails with no files:** build first (`pnpm --filter @ds/embed build`).
- **PowerShell and JSON files:** `Set-Content -Encoding utf8` writes a BOM that breaks `JSON.parse`. Use an editor.

## 14. Platform catalogue and tenant onboarding

The dashboard lists published tenants at `GET /api/design-systems` (needs `DS_CATALOG_TOKEN` of 32 or more characters; see [docs/integration/platform-catalog.md](docs/integration/platform-catalog.md)). Check it with `curl.exe -H "Authorization: Bearer <token>" http://localhost:3000/api/design-systems` after publishing a tenant in the Studio: the tenant is listed with kind `tenant`, and a second system (`<tenant>--<variant>`) appears as its own entry. Onboarding a real vendor's design system: [docs/onboarding/GOLDEN-FLOW.md](docs/onboarding/GOLDEN-FLOW.md).

