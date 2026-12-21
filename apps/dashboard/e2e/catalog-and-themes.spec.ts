/**
 * Newly onboarded tenants reach the other apps: the all-tenants catalogue (`GET /api/design-systems`) that the
 * other tools read, and the admin themes gallery
 * (`/tenant-ds/themes`). The real dashboard on `next start` with the temp store from playwright.config.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { E2E_CATALOG_TOKEN, E2E_PLATFORM_ORIGIN, E2E_PORT } from '../playwright.config';
import { host, onboard, publish, submit, tokensOf, showTenants } from './studio-helpers';

const CATALOG_URL = `${E2E_PLATFORM_ORIGIN}/api/design-systems`;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const authorized = { Authorization: `Bearer ${E2E_CATALOG_TOKEN}` };

interface CatalogSystem {
  id: string;
  label: string;
  version: string;
  kind: string;
  tenant?: { id: string; name: string; host: string };
  assets: { 'tokens.css': string; 'tokens.json': string; 'manifest.json': string };
}
/** The platform's raw catalogue (`GET /api/design-systems`), read with the token as any other reader would. */
async function listCatalog(request: APIRequestContext): Promise<CatalogSystem[]> {
  const response = await request.get(CATALOG_URL, { headers: authorized });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { systems: CatalogSystem[] }).systems;
}

test.describe.configure({ mode: 'serial', timeout: 90_000 });
test.use({ colorScheme: 'light' });

test.describe('catalogue and themes gallery', () => {
  test('a tenant published in the Studio appears in the catalogue, and its files are the ones published', async ({ page, request }) => {
    await onboard(page, 'catalogco', 'Catalog Co');
    // Registered but not published: it renders a built-in, so it is not a tenant system yet.
    expect((await listCatalog(request)).map((s) => s.id)).not.toContain('catalogco');

    await page.goto(`${host('catalogco')}/tenant-ds`);
    await submit(page, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');
    await publish(page, '1.0.0');

    const systems = await listCatalog(request);
    const system = systems.find((s) => s.id === 'catalogco')!;
    expect(system).toMatchObject({ label: 'Catalog Co', version: '1.0.0', kind: 'tenant', tenant: { id: 'catalogco', name: 'Catalog Co', host: 'catalogco.localhost' } });
    // What a reader of the catalogue loads is exactly what the platform published.
    const published = tokensOf('catalogco', '1.0.0');
    const tokens = (await (await request.get(`${E2E_PLATFORM_ORIGIN}${system.assets['tokens.json']}`)).json()) as typeof published;
    expect(tokens.light['color.brand.background']).toBe(published.light['color.brand.background']);
    expect(tokens.dark['color.surface.canvas']).toBe(published.dark['color.surface.canvas']);
    const css = await (await request.get(`${E2E_PLATFORM_ORIGIN}${system.assets['tokens.css']}`)).text();
    expect(css).toContain('[data-ds-system="catalogco"][data-ds-mode="dark"]');
    // The built-in preset is the apps' own, so the catalogue does not list it as a tenant system.
    expect(systems.filter((s) => s.kind === 'tenant').some((s) => s.id === 'default')).toBe(false);
  });

  test('the raw catalogue needs the token, is never cached, and sends no CORS headers', async ({ page, request }) => {
    const rejected: Record<string, string>[] = [{}, { Authorization: 'Bearer wrong' }, { Authorization: `Basic ${E2E_CATALOG_TOKEN}` }];
    for (const headers of rejected) {
      const denied = await request.get(CATALOG_URL, { headers });
      expect(denied.status()).toBe(401);
      expect(denied.headers()['www-authenticate']).toMatch(/^Bearer /);
      expect(await denied.text()).toBe('Unauthorized');
    }
    // The token in the query string is not a credential.
    expect((await request.get(`${CATALOG_URL}?token=${E2E_CATALOG_TOKEN}`)).status()).toBe(401);

    const ok = await request.get(CATALOG_URL, { headers: authorized });
    expect(ok.status()).toBe(200);
    expect(ok.headers()['cache-control']).toBe('no-store');
    expect(ok.headers()['access-control-allow-origin']).toBeUndefined();
    const body = (await ok.json()) as { systems: { id: string; kind: string }[] };
    expect(body.systems.find((s) => s.id === 'catalogco')?.kind).toBe('tenant');
    expect(body.systems.find((s) => s.id === 'default')?.kind).toBe('preset');
    expect(body.systems.some((s) => s.kind === 'fixture')).toBe(false);

    // A page on another origin cannot read it, even holding the token: the browser blocks the cross-origin read.
    await page.goto(`${host('catalogco')}/`);
    const blocked = await page.evaluate(
      async ([url, token]) => {
        try {
          await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
          return 'readable';
        } catch {
          return 'blocked';
        }
      },
      [CATALOG_URL, E2E_CATALOG_TOKEN],
    );
    expect(blocked).toBe('blocked');
  });

  test('the admin gallery lists the tenant with its colours, and opens a light and dark preview on demand', async ({ page }) => {
    await page.goto('/tenant-ds');
    await showTenants(page);
    await page.getByTestId('themes-link').click();
    await expect(page).toHaveURL(/\/tenant-ds\/themes$/);
    await expect(page.getByRole('heading', { name: 'Tenant themes' })).toBeVisible();

    const card = page.getByTestId('theme-card-catalogco');
    await expect(card).toBeVisible();
    await expect(page.getByTestId('theme-name-catalogco')).toHaveText('Catalog Co');
    await expect(page.getByTestId('theme-system-catalogco')).toHaveText('catalogco@1.0.0');
    await expect(page.getByTestId('theme-status-catalogco')).toHaveText('Own design system');
    // Seed tenants render the built-in Default until they publish; the platform tenant renders Default.
    await expect(page.getByTestId('theme-system-platform')).toContainText('default@');
    await expect(page.getByTestId('theme-status-acme')).toHaveText('Built-in (not published yet)');

    // The preview is not loaded until the card is opened.
    await expect(card.getByTestId('preview-light')).toHaveCount(0);
    await card.locator('summary').click();
    await expect(card.getByTestId('theme-colors-catalogco-light')).toContainText(tokensOf('catalogco', '1.0.0').light['color.brand.background']);
    await expect(card.getByTestId('theme-colors-catalogco-dark')).toContainText(tokensOf('catalogco', '1.0.0').dark['color.brand.background']);
    await expect(card.getByTestId('preview-light')).toBeVisible();
    await expect(card.getByTestId('preview-dark')).toBeVisible();
    await expect(card.getByRole('link', { name: /Open Catalog Co.s Studio/ })).toHaveAttribute('href', `http://catalogco.localhost:${E2E_PORT}/tenant-ds`);

    // The page and the opened card have no accessibility violations (the preview shows the tenant's own colours on purpose).
    await page.waitForFunction(() => customElements.get('ds-button') !== undefined);
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).exclude('[aria-label$="preview"]').analyze();
    expect(results.violations).toEqual([]);
  });

  test('a tenant published later appears on the next refresh, and one that has not published says so', async ({ page }) => {
    await onboard(page, 'laterco', 'Later Co');
    await onboard(page, 'draftco', 'Draft Co'); // registered, never published
    await page.goto(`${host('laterco')}/tenant-ds`);
    await submit(page, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');
    await publish(page, '1.0.0');

    await page.goto('/tenant-ds/themes');
    await expect(page.getByTestId('theme-system-laterco')).toHaveText('laterco@1.0.0');
    await expect(page.getByTestId('theme-status-laterco')).toHaveText('Own design system');
    await expect(page.getByTestId('theme-system-draftco')).toHaveText(/^default@\d+\.\d+\.\d+$/);
    await expect(page.getByTestId('theme-status-draftco')).toHaveText('Built-in (not published yet)');
    await expect(page.getByTestId('themes-count')).toContainText(`${await page.locator('[data-testid^="theme-card-"]:not([data-testid*="--"])').count()} tenants`);
  });

  test('only the admin host can open the gallery', async ({ page, request }) => {
    // A tenant's own Studio host, an unregistered host and a bare IP all get a 404.
    expect((await page.goto(`${host('catalogco')}/tenant-ds/themes`))!.status()).toBe(404);
    expect((await request.get(`http://127.0.0.1:${E2E_PORT}/tenant-ds/themes`)).status()).toBe(404);
    expect((await request.get(`${E2E_PLATFORM_ORIGIN}/tenant-ds/themes`, { headers: { Host: 'evil.example' } })).status()).toBe(404);
    // The tenant's own Studio has no link to it.
    await page.goto(`${host('catalogco')}/tenant-ds`);
    await expect(page.getByTestId('themes-link')).toHaveCount(0);
  });
});
