# Platform catalogue: published tenants for other tools and the admin gallery

The dashboard lists every design system published in the Studio at one endpoint, so other tools can load a tenant's tokens without a restart or a code change. It also draws the admin gallery.

(The lab, the Storybooks and the Node client that read this endpoint in MVPDS are not part of this repository.)

## The endpoint

`GET /api/design-systems` with `Authorization: Bearer <DS_CATALOG_TOKEN>`.

- The token is set in the dashboard's environment and must be **32 or more characters**. With no token set the endpoint does not exist (404, the same as any unknown path); a missing or wrong token is 401 with `WWW-Authenticate: Bearer`. The token in a query string is not a credential.
- It lists customers, so it sends **no CORS headers** and `Cache-Control: no-store`, and it is **refused in production** (see `docs/deployment/PRODUCTION.md`). Read it server to server, never from a browser page.
- Each entry has `id`, `label`, `version` (the current one), `canonicalVersion`, `kind` (`preset` for `default`, `tenant`, or `other`), for a tenant its `tenant` (`id`, `name`, `host`) and `default` (true for the tenant's own system, false for a `<tenant>--<variant>`), and `assets`: the public URLs of `tokens.css`, `tokens.json` and `manifest.json`, relative to the platform origin.
- A tenant's systems are separate entries with the same `tenant.id`.

The asset files are public and immutable once published: `GET /ds/<id>/<version>/tokens.css|tokens.json|manifest.json`, with `GET /ds/<id>/current.json` as the short-lived pointer to the current version.

## Admin gallery

`/dashboard/themes` on the admin host (`STUDIO_ADMIN_HOST`) shows every tenant's design systems in light and dark. It reads the store directly (`src/server/themes.ts`), so a tenant published a moment ago is listed on refresh. Other hosts get a 404.

## Checking it

```powershell
curl.exe -H "Authorization: Bearer <token>" http://localhost:3000/api/design-systems
```

The dashboard e2e (`apps/dashboard/e2e/catalog-and-themes.spec.ts`) publishes a tenant and checks that the catalogue lists it, that its files are the published ones, and that the token, caching and CORS rules above hold.

## Adding another reader

Read the list in Node, validate each entry, then load its three assets from the platform origin. Use a token of your own for the session, set the same value on the dashboard, and never send it to a browser.
