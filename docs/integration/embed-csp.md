# Host Content Security Policy for the chat embed

What a host page's CSP must allow for the chat embed (`<ds-chat-widget-v1>`), from proposal 001 §3.3. It is derived from the code in `packages/embed` (`config.ts`, `loader.ts`, `fonts.ts`, `widget.ts`, `server.ts`), and the policies below run with zero violations in Chromium, Firefox and WebKit (see [Verification](#verification)).

In the examples, `https://app.example.com` is **our origin**: the platform origin that serves `/embed/v1/`, `/ds/` and `/fonts/`. In production that is the dashboard's `PLATFORM_ORIGIN`. The loader, the chunks, the panel, the design-system files and the web fonts all come from that one origin: `cdnBase` in `packages/embed/src/config.ts` derives everything from the loader's own URL.

## The snippet

```html
<script src="https://app.example.com/embed/v1/loader.js"
        data-system="acme" data-mode="system" async></script>
```

`data-system` is the tenant's own design-system id, shown in the Studio's Embed card. It may also be any other design system of that tenant (`<tenant>--<variant>`, created in the Studio; embed-auth `systemIds`). The panel's `frame-ancestors` and the token check follow the tenant that owns the system, and a system no tenant owns gets none. The host also defines `window.dsChat.getToken()`, which asks the host's own backend for a token.

## Directives

| Directive | Value | Why (code) |
|---|---|---|
| `script-src` | `https://app.example.com` | The loader is a classic `<script src>` (`embed/v1/loader.js`). It then `import()`s the launcher chunk from `embed/v1/assets/` (`__DS_LAUNCHER_CHUNK__` in `loader.ts`), which imports the shared chunk. Nothing is inline and nothing uses `eval`. |
| `connect-src` | `https://app.example.com` | The loader `fetch`es `ds/<system>/current.json`, then `ds/<system>/<version>/tokens.json` and `manifest.json` (`pointerUrl`, `tokensUrl`, `loadSystemFonts`), with `credentials: 'omit'`. |
| `frame-src` | `https://app.example.com` | The conversation panel is an `<iframe>` of `embed/v1/panel.html` on our origin (`panelUrl`, created on first open in `widget.ts`). If `frame-src` is absent, `child-src` and then `default-src` apply. |
| `font-src` | `https://app.example.com` | When the design system ships web fonts, the version's `manifest.json` lists them. `loadSystemFonts` adds their `@font-face` rules (built only by `fontFaceRule`, so every `src` is `/fonts/<system>/<sha256>.woff2` on our origin) to the **host document** once per system, because `@font-face` doesn't apply inside shadow roots. The browser then fetches the WOFF2 files under the host's `font-src`. Our origin serves them with `Access-Control-Allow-Origin: *`. A system without fonts fetches nothing, but keeping the entry costs nothing. |
| `style-src` | nothing extra; **no `'unsafe-inline'`** | The widget's styles are constructable stylesheets: Lit's `static styles`, the token sheet (`applyEmbedTokens`) and the font sheet (`adoptStyles` in `@ds/engine/embed`), adopted into the shadow root or the document with `adoptedStyleSheets`. CSP's `style-src` governs `<style>` elements, `style` attributes and stylesheet URLs, not constructed sheets. The widget sets no inline `style` attributes either (the panel size is a `data-size` attribute). |
| `img-src` | nothing extra, unless the snippet sets an image | The launcher's icons are inline SVG elements. An image set in the snippet for the launcher, the chat bar or card, or the greeting (`data-launcher-image`, `data-chatbar-image`, `data-greet-image`) is an `<img>` in the **host document**'s widget, so add its host to `img-src`. The welcome logo and team photos render inside the panel, under the panel's own CSP. |

Chat traffic, the session exchange and the panel's own token, manifest and font requests run **inside the panel**, so they fall under the panel's CSP, which our origin sends (below), not the host's. When the host implements `window.dsChat.getToken()` by calling its own backend, that request is the host's own: `connect-src 'self'` (or its API origin) covers it. The tenant secret stays on that backend and never reaches the page.

### Older browsers (`<style>` fallback)

Below Safari 16.4 there are no constructable stylesheets. Lit, `applyEmbedTokens` and the font loader then fall back to `<style>` elements, and a strict `style-src` blocks those. Those browsers are below the embed's support floor (§10.1: Safari/iOS ≥ 16.4), so the policies here don't allow for them. A host that must support them would need `style-src 'unsafe-inline'`. Nonces don't help, because the fallback elements carry none.

## Policy snippets

Allow-list (host-source) policy:

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self' https://app.example.com;
  connect-src 'self' https://app.example.com;
  frame-src https://app.example.com;
  font-src https://app.example.com;
  style-src 'self';
  img-src 'self';
  object-src 'none';
  base-uri 'none'
```

Nonce-based policy with `'strict-dynamic'`: put the page's nonce on the loader tag (and on the page's own `getToken` script). `'strict-dynamic'` then trusts the chunks the loader imports, so `script-src` needs no origin:

```html
<script nonce="{{per-response nonce}}" src="https://app.example.com/embed/v1/loader.js"
        data-system="acme" async></script>
```

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'nonce-{{per-response nonce}}' 'strict-dynamic';
  connect-src 'self' https://app.example.com;
  frame-src https://app.example.com;
  font-src https://app.example.com;
  style-src 'self';
  img-src 'self';
  object-src 'none';
  base-uri 'none'
```

Merge these sources into the host's existing policy. Only the entries for `https://app.example.com` come from the embed. If the host's policy already allows its own fonts (`font-src 'self'`), add our origin to that list.

## What our origin sends

The host doesn't configure this. It is listed so the two sides can be read together. The policy and headers come from `@ds/embed/server` (`panelCsp`, `embedFileHeaders`), shared by the dashboard (`apps/dashboard/src/app/embed/v1/[...path]/route.ts`) and the fixture's server (`apps/embed-fixture/cdn-server.ts`).

The panel (`/embed/v1/panel.html`) is served with:

```http
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors <the tenant's allowed host origins>
Cache-Control: private, no-store
```

- `frame-ancestors` is built from the allowed origins of the tenant that owns the `system` in the panel's query, so a host that isn't on the list can't frame the panel. A system no tenant owns gets `frame-ancestors 'none'`.
- `font-src 'self'` lets the panel load the same web fonts into its own document.
- `img-src` allows `data:` for the pictures the visitor crops and sends, and `https:` for the tenant's welcome logo and team photos (`data-welcome-logo`, `data-welcome-team-photos`, any https host).
- `private, no-store` keeps any cache from serving one tenant's panel response, with its `frame-ancestors`, for another query. (Earlier notes said `no-cache`; the code sends `no-store`.)
- The panel is served only under its one canonical path. Percent-encoded, dotted or recased spellings (`%70anel.html`, `Panel.html`) are a 404, so no other spelling can serve the panel without its CSP.

Other files:

| Path | `Cache-Control` | Notes |
|---|---|---|
| `/embed/v1/loader.js` | `public, max-age=300` | Stable URL, short TTL. |
| `/embed/v1/assets/*` | `public, max-age=31536000, immutable` | Content-hashed chunks. |
| `/ds/<id>/<version>/*` | `public, max-age=31536000, immutable` | Versioned design-system files. |
| `/ds/<id>/current.json` | `public, max-age=60, stale-while-revalidate=600` | The version pointer. |
| `/fonts/<system>/<sha256>.woff2` | `public, max-age=31536000, immutable` | `font/woff2`, content-addressed. |
| `/api/embed/token`, `/api/embed/session` | `no-store` | No CORS headers at all: no other origin can read them from a browser. |
| `/.well-known/embed-jwks.json` | `public, max-age=300` | Public keys only. |

Everything under `/embed/`, `/ds/` and `/fonts/` is served with `Access-Control-Allow-Origin: *` (the loader fetches JSON and imports modules across origins, and fonts load in CORS mode) and `X-Content-Type-Options: nosniff`.

## Verification

**Automated, in Chromium, Firefox and WebKit** (`apps/embed-fixture/e2e/embed.spec.ts`, "web fonts" group, part of `pnpm embed:e2e`):
- The fixture serves `/strict-csp.html` with the allow-list policy above and `/strict-csp-nonce.html` with a per-response nonce on every script and `'strict-dynamic'`. Both come from `hostCsp()` in `apps/embed-fixture/host-csp.ts`, with our origin `http://localhost:5175` in place of `https://app.example.com`. The test checks that the response carries exactly that policy.
- Each page loads the `fontdemo` system, which ships a web font (Geist, OFL). The test checks that the font is `loaded` in the host document and in the panel, opens the panel, sends a message, and asserts **zero** `securitypolicyviolation` events, no CSP console errors and no page errors.
- Alongside: the panel runs under its own CSP without violations; `panel.html` is served only under its canonical path, uncached (`no-store`), and always with its CSP; a non-allow-listed origin gets no panel.

**Against the dashboard** (`apps/dashboard/e2e/embed.spec.ts`): the panel carries the tenant's `frame-ancestors` and `no-store`, and a non-allow-listed site gets no panel and no session.

**By hand:** with `pnpm embed:fixture`, open http://localhost:5174/strict-csp.html and http://localhost:5174/strict-csp-nonce.html, open the chat and check the console (see `localrunandverify.md` §8). With `pnpm dashboard`, `curl.exe -s -D - -o NUL "http://127.0.0.1:3000/embed/v1/panel.html?system=acme"` shows the panel headers (checked on 2026-11-20: `private, no-store` and the policy above).
