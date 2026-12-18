# Production deployment guide

Deploying the chat widget (the embed), Storybook and the Design System Studio. Written from the code on branch `chat-widget-port`. Where a step is a recommendation rather than something the repo already does, it says so.

## 1. Decision summary

| Part | Deploy to production? | How | Why |
|---|---|---|---|
| **Chat widget** (`/embed/v1/*`, `/api/embed/*`, `/ds/*`, `/fonts/*`) | **Yes**, now | The dashboard (`apps/dashboard`) as one Node process behind a TLS reverse proxy | It is the only place that holds the signing key, the tenant registry and the design-system files. |
| **Storybook** (React `:6006`, Lit `:6007`) | **Yes, as static sites** | `pnpm storybook:build`, then upload the two output folders to static hosting, access-restricted | Dev servers must never be exposed. The static build contains only the Default system unless you opt in. |
| **Design System Studio** (`/studio`) | **No, not as a public editor** | Run an *authoring* instance on a private network. Promote its output to production by a controlled copy. | Production refuses `STUDIO_ENABLED=1` (no admin authentication yet). Tenant secrets are created only in the Studio. |

Blockers and findings come first, because they change the plan.

## 2. Blockers and findings (resolve before go-live)

1. **A secret is tracked in git.** `apps/dashboard/.env.development` is tracked (`git ls-files` lists it; it was last changed in commit `a43040c`) and it holds a `SONAR_TOKEN`. The `.gitignore` entry does not untrack a file that is already tracked. Do this:
   - Rotate the SonarCloud token in SonarCloud (the one in git history must be treated as leaked).
   - Remove the file from the index: `git rm --cached apps/dashboard/.env.development`, commit.
   - Put `SONAR_TOKEN` in the CI secret store only.
   - The file is read only by `next dev` and the `onboard:samples` / `recompile` scripts, never by production.
2. **No admin authentication.** The Studio and the tenant catalogue (`DS_CATALOG_TOKEN`) are both refused in production (`apps/dashboard/src/server/startup.ts`). So nothing in production can create a tenant or mint its secret. See §7 for the promotion model this forces. This is the main product gap; it is tracked in `ROADMAP.md` (Deferred).
3. **Single instance only.** The replay guard, panel sessions and rate limiters are in process memory (`DECISIONS.md`, "Single instance until shared stores exist"). Consequences: never run two replicas behind a load balancer; a restart clears the single-use `jti` memory, so a token minted before the restart could be replayed until its 15-minute expiry. Accept this for the first release, or fund a shared store first.
4. **Filesystem store.** Design systems, fonts, tenant registry, embed settings and secrets live on disk (`DS_STORE_ROOT`, `STUDIO_DATA_ROOT`). Production needs a persistent volume and backups. There is no object store or CDN chosen (`ROADMAP.md`, "Store vendor choice").
5. **Verify the embed size budget** after any change: `pnpm --filter @ds/embed size` (size-limit) runs in `pnpm test`. Rebuild `@ds/embed` first; stale chunks inflate the number (CLAUDE.md gotchas).

## 3. Target architecture

```
  Host site (any origin)                      Tenant backend (theirs)
  <script src=…/embed/v1/loader.js>           POST /api/embed/token
          │                                   Authorization: Bearer <tenant secret>
          ▼                                         │
 ┌────────────────────────────────────────────────────────────┐
 │ TLS proxy (Caddy / nginx / cloud LB)                        │
 │  app.example.com, *.ds.example.com  (wildcard cert)         │
 │  forwards Host unchanged, appends X-Forwarded-For           │
 └───────────────────────┬────────────────────────────────────┘
                         │ 127.0.0.1:3000
 ┌───────────────────────▼────────────────────────────────────┐
 │ dashboard: `next start`, ONE process, Node 24               │
 │  /embed/v1/*  /api/embed/*  /.well-known/embed-jwks.json    │
 │  /ds/*  /fonts/*   (tenant by Host header only)             │
 │  reads DS_STORE_ROOT, STUDIO_DATA_ROOT  ◄── persistent disk │
 └────────────────────────────────────────────────────────────┘

 Storybook (static)  →  storybook.example.com  (restricted)   no runtime link to prod
 Studio (authoring)  →  studio.internal.example  (private)  → promoted copy → prod disk
```

The panel, the loader, design-system files and fonts all come from `PLATFORM_ORIGIN`. Keep them on one origin, which is what `docs/integration/embed-csp.md` assumes.

## 4. Environment variables (production dashboard)

Set these in a root-only file (`/etc/ds/dashboard.env`, mode `600`) or in your secret manager. Never commit them.

| Variable | Required | Value / rule |
|---|---|---|
| `NODE_ENV` | set by `next start` | `production` |
| `PLATFORM_ORIGIN` | **yes** | Exact `https://` origin, e.g. `https://app.example.com`. No path, no trailing slash. Also the `iss` of every token. |
| `EMBED_SIGNING_JWK` | **yes** | The current **private** Ed25519 JWK (JSON, with `kid`). Generated once, kept in the secret manager. |
| `EMBED_SIGNING_JWK_PREVIOUS` | during rotation only | One JWK or a JSON array of public-verification keys still accepted. |
| `TRUSTED_PROXY_HOPS` | **yes** | Integer 0–10: number of proxies that append to `X-Forwarded-For`. With one TLS proxy in front: `1`. Missing = startup refuses. |
| `DS_STORE_ROOT` | **yes** (recommended) | Persistent store, e.g. `/var/lib/ds/store`. Unset = read-only built-in `default` only. |
| `STUDIO_DATA_ROOT` | recommended | e.g. `/var/lib/ds/studio`. Default is `studio/` beside the store. |
| `STUDIO_ENABLED` | **must be unset** | Startup refuses `1` in production. |
| `STUDIO_ADMIN_HOST` | leave unset | Only meaningful with the Studio. |
| `DS_CATALOG_TOKEN` | **must be unset** | Refused in production. |
| `EMBED_ALLOW_LOCALHOST`, `EMBED_EPHEMERAL_SIGNING_KEY`, `STUDIO_E2E_UNAUTHENTICATED` | **must be unset** | Test-only. A release build refuses them whatever the environment says. |
| `DS_E2E_BUILD` | **must be unset at build time** | Set only by the e2e suite. |

Generate the signing key once, on a trusted machine, with the library's own helper (`generateEmbedSigningKey(kid)` in `packages/embed-auth/src/keys.ts`). Pick a `kid` such as `2026-12-a`. Store the printed private JWK in the secret manager. Confirm the startup check passes; it prints key ids, never key material.

## 5. Build pipeline (CI)

Run on every release tag. Node 24 and pnpm 10.16.0, as in `package.json` and `.github/workflows/sonarcloud.yml`.

```bash
pnpm install --frozen-lockfile
pnpm tokens                                   # tokens must exist before anything else
pnpm test                                     # unit + browser suites, size-limit
pnpm typecheck                                # also runs next build
pnpm pack:check                               # @ds/lit and @ds/react tarballs
pnpm embed:e2e                               # widget in Chromium, Firefox, WebKit
pnpm dashboard:e2e                            # production-style build + Studio/tenant e2e on :3100
pnpm storybook:build                          # both static Storybooks
```

Artifacts to keep for each release: the dashboard build (`apps/dashboard/.next`), `packages/embed/dist`, the two Storybook folders, and the git tag. Before tagging, run the full regression: ask for "run regression" (the `run-regression` skill, which executes `docs/regression/CHECKLIST.md`).

Build the release **without** `DS_E2E_BUILD` and without the test flags in the environment. A release build refuses to start if it was built with them.

## 6. Deploy the chat widget and dashboard

### 6.1 Host

- One Linux VM or container. Node 24, pnpm 10.16.0. A dedicated system user (`ds`).
- Persistent volume mounted at `/var/lib/ds` (store, studio). Daily snapshots, plus a backup of `/var/lib/ds/studio` and the secret manager entries.
- Open ports 443 only (and 80 for ACME). Bind the app to loopback.

### 6.2 Build and install (on the host or in CI)

```bash
pnpm install --frozen-lockfile
pnpm tokens
pnpm --filter @ds/embed build
pnpm --filter dashboard build                 # build-lit + next build
```

Run the built dashboard from `apps/dashboard`. The `start` script already binds `127.0.0.1`.

### 6.3 Service unit (systemd example)

```ini
# /etc/systemd/system/ds-dashboard.service
[Unit]
Description=DS dashboard (chat widget platform)
After=network-online.target
Wants=network-online.target

[Service]
User=ds
WorkingDirectory=/opt/ds/app/apps/dashboard
EnvironmentFile=/etc/ds/dashboard.env
ExecStart=/usr/bin/env pnpm start
Restart=on-failure
RestartSec=3
# Single instance: never add a second unit or replica.

[Install]
WantedBy=multi-user.target
```

### 6.4 Reverse proxy (Caddy example)

```caddy
app.example.com, *.ds.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Requirements, all of which the code relies on:

- Forward the `Host` header unchanged. Tenants come from `Host` only (DECISIONS.md, "Tenant from Host"). Never derive the tenant from `X-Forwarded-Host`.
- Append the client address to `X-Forwarded-For`. With one proxy, `TRUSTED_PROXY_HOPS=1`. If you add a second proxy or a CDN in front, raise the number to match.
- Only the registered tenant hosts should reach the app. Unknown hosts get Platform's content.
- Set a wildcard certificate for tenant subdomains, or one certificate per tenant host. Each tenant host must be registered in the store before it works.

### 6.5 Caching at the edge

The app sets the cache headers itself (`docs/integration/embed-csp.md`). Keep the proxy from changing them. Do not cache `/api/embed/*` or `panel.html` at a CDN. Purge `/embed/v1/loader.js` only when it changes (5-minute TTL).

### 6.6 Smoke test after each deploy

```bash
curl -sI https://app.example.com/embed/v1/loader.js        # 200, max-age=300
curl -sI "https://app.example.com/embed/v1/panel.html?system=<tenant>"   # private, no-store, CSP with frame-ancestors
curl -s  https://app.example.com/.well-known/embed-jwks.json            # public keys only
curl -s -o /dev/null -w "%{http_code}\n" https://app.example.com/studio   # 404
curl -s -o /dev/null -w "%{http_code}\n" https://app.example.com/api/design-systems   # 404 (catalogue off)
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://app.example.com/api/embed/token   # 401 without a secret
```

Then load a host page you control with the snippet, open the chat, and send a message. Check the console for CSP violations.

### 6.7 Add a host site (the customer's side)

1. In the Studio (authoring instance, §7), add the host's origin to the tenant's allowed origins and create a tenant key. The plaintext secret is shown once; hand it to the tenant backend through a secure channel.
2. Their page needs the snippet and the CSP from `docs/integration/embed-csp.md` (`script-src`, `connect-src`, `frame-src`, `font-src`, and `img-src` for any image in the snippet).
3. Their backend implements `window.dsChat.getToken()` by calling `POST /api/embed/token` with the secret. The secret never reaches the page.

### 6.8 Releases and rollback

- **Code release**: deploy a new build, restart the service. Tenant design-system files are unaffected.
- **Design-system release**: publishing moves `current.json`; the previous version stays on disk. Rollback = point `current.json` back. Never overwrite a published `/ds/<id>/<version>/`.
- **Signing-key rotation** (no downtime, per `DECISIONS.md`):
  1. Generate the new key with a new `kid`.
  2. Move the old key into `EMBED_SIGNING_JWK_PREVIOUS` and set the new one as `EMBED_SIGNING_JWK`. Restart.
  3. Wait at least 15 minutes (the token TTL), then remove the old key from `EMBED_SIGNING_JWK_PREVIOUS`. Restart.
- **Revoking a tenant key** immediately revokes its tokens and sessions (`tkid`). Do this in the Studio.

## 7. Storybook (static)

Storybook is documentation and a review surface. Host it as static files.

### 7.1 Build

```bash
pnpm storybook:build
# outputs:
#   apps/storybook/storybook-static     (React, :6006 equivalent)
#   packages/lit/storybook-static       (Lit, :6007 equivalent)
```

- Leave `DS_CATALOG_IN_BUILD` unset. Then the static build contains only the Default system; tenant names and colours (customer data) are excluded. Set it only for an internal build, on purpose.
- Do not set `DS_CATALOG_TOKEN` or `DS_PLATFORM_URL` for the public build.

### 7.2 Hosting

- Two sites, for example `storybook.example.com` (React) and `storybook-lit.example.com` (Lit), or two paths on one host. Each is a plain folder of static files.
- Serve `index.html` and `iframe.html` with `Cache-Control: no-cache`; serve hashed assets with `max-age=31536000, immutable`.
- **Restrict access.** Storybook shows unreleased components and their props. Put it behind SSO or an IP allow-list at the edge. Do not run `pnpm storybook` / `storybook dev` anywhere public.
- Chromatic: the addon (`@chromatic-com/storybook`) is in both builds. It uploads nothing by itself. Only the `chromatic` CLI in CI uploads, and that needs its project token as a CI secret. Do not put that token in the static site.
- Accessibility: the addon-a11y checks run in every story (WCAG 2.2 A/AA, `test: 'error'`). Keep them green before publishing.

### 7.3 Release

Publish Storybook on each release tag, after `pnpm storybook:build` succeeds. Keep the previous folder for rollback (upload to a versioned path, then switch the alias).

## 8. Design System Studio

### 8.1 Why it is not public

- `apps/dashboard/src/server/startup.ts` exits in production if `STUDIO_ENABLED=1`.
- The proxy (`apps/dashboard/src/proxy.ts`) 404s `/studio` and every Server Action POST on non-admin hosts, and the Studio has no login. Anyone who can reach it can create tenants, change allowed origins and mint tenant secrets.
- The Studio is the only way to create a tenant key, so production cannot onboard a new tenant directly.

### 8.2 Operating model (recommended until admin auth exists)

1. **Authoring instance** on a private network (VPN or office network only, no public DNS, IP allow-list at the proxy). Its own host and store.
   ```
   STUDIO_ENABLED=1
   STUDIO_ADMIN_HOST=studio.internal.example:3000   # the one host allowed to manage tenants
   DS_STORE_ROOT=/var/lib/ds-authoring/store
   STUDIO_DATA_ROOT=/var/lib/ds-authoring/studio
   PLATFORM_ORIGIN=https://studio.internal.example   # exact origin; keys can be a dev key here only
   ```
   It is not the production host. Do not reuse production signing keys on it.
2. **Author**: create tenants, design systems, publish versions, configure allowed origins, create tenant keys, set widget settings.
3. **Promote** to production by copying what the production dashboard reads. Copy only these:
   - the tenant's `ds/<tenant>/` (its `current.json`, versions, `manifest.json`), and `fonts/` for the tenant;
   - the tenant record and its embed settings from `STUDIO_DATA_ROOT` (allowed origins, widget settings);
   - the tenant's **hashed** secret records (never plaintext).
   Copy atomically (write to a staging folder, then rename), and verify with checksums before the switch. The repo has no promotion script; write one and test it on staging.
4. Production picks up tenant changes on the next request (registry revalidated by file stamp). A restart is not needed for tenant data, but do one after a key change.

> Verify before you rely on this: the exact on-disk layout of the tenant registry and secrets is in `apps/dashboard/src/server/studio` and `packages/embed-auth/src/secrets.ts`. Read them when writing the promotion script. This guide does not validate that copy path.

### 8.3 What the Studio needs at the authoring host

- Same Node 24 build as production, `STUDIO_ENABLED=1` only there.
- Its own backup of `STUDIO_DATA_ROOT`. Deletes are permanent (ROADMAP, Deferred: no trash, no audit log), so back up before any destructive action.

### 8.4 When to lift the block

Only after real admin authentication exists (`TODO(auth)` in `apps/dashboard/src/server/studio-access.ts`). Then: (1) authenticate admin users, (2) enable the Studio on production behind it, (3) move the catalogue token to the same auth, (4) add an audit log for deletes. Until then, §8.2 is the design.

## 9. Operations

- **Logs**: the Next server stdout to journald. Alert on 5xx from `/embed/v1/*` and `/api/embed/*`, and on spikes of 401/429 from `/api/embed/token` (rate limits).
- **Health**: poll `/.well-known/embed-jwks.json` (cheap and proves the key set loaded) and the smoke test in §6.6.
- **Backups**: `DS_STORE_ROOT` and `STUDIO_DATA_ROOT` daily, plus the secret manager entries. A restore is `rsync` back and restart; test it once before go-live.
- **Restarts**: expect a session re-exchange for open panels and a brief loss of replay memory (§2.3).
- **Capacity**: one process; the work is mostly static files and JWT checks. Measure before adding anything; do not add replicas (§2.3).

## 10. Go-live checklist

- [ ] §2.1 done: `SONAR_TOKEN` rotated, `.env.development` untracked.
- [ ] `PLATFORM_ORIGIN` is the exact public `https://` origin, reachable, with a valid certificate.
- [ ] `EMBED_SIGNING_JWK` set from the secret manager; JWKS shows only the public key.
- [ ] `TRUSTED_PROXY_HOPS` matches the number of proxies in front.
- [ ] `STUDIO_ENABLED`, `DS_CATALOG_TOKEN`, and all test-only flags are **unset** in production.
- [ ] `DS_STORE_ROOT` and `STUDIO_DATA_ROOT` on a persistent, backed-up volume.
- [ ] Single instance confirmed (one unit, one process).
- [ ] Smoke test §6.6 passes; `/studio` and `/api/design-systems` return 404.
- [ ] Test host page with the production snippet and the CSP from `docs/integration/embed-csp.md` shows zero CSP violations.
- [ ] Storybook built with `DS_CATALOG_IN_BUILD` unset, uploaded, access-restricted.
- [ ] Backup restore rehearsed once.
- [ ] Rollback steps rehearsed: previous build, `current.json` pointer.

## 11. Decisions needed from you

1. **Studio access in the short term**: accept the private authoring instance and promotion script (§8.2), or prioritise admin authentication first?
2. **Storybook audience**: internal only (SSO or IP allow-list, recommended) or public?
3. **Hosting**: a single VM with Caddy (simplest, matches the single-instance rule), or a platform you already run? Either works with this guide.
4. **Replay protection across restarts**: accept the risk for the first release (15-minute window, single use per process), or fund a shared store (Redis with TTLs) first?
