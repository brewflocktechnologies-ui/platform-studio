import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E_PORT } from '../playwright.config';

const HERE = dirname(fileURLToPath(import.meta.url));
const STORE = join(HERE, '..', '..', '..', 'packages', 'tokens', 'dist', 'ds');
const BASE_URL = `http://localhost:${E2E_PORT}`;

declare global {
  interface Window {
    __noReload?: boolean;
    __modeAtFirstFrame?: string | null;
  }
}

/** The published version and resolved tokens of a design system, straight from the store. */
function published(systemId: string) {
  const { version } = JSON.parse(readFileSync(join(STORE, systemId, 'current.json'), 'utf8')) as { version: string };
  const tokens = JSON.parse(readFileSync(join(STORE, systemId, version, 'tokens.json'), 'utf8')) as Record<
    'light' | 'dark',
    Record<string, string>
  >;
  return { version, tokens };
}

/** '#RRGGBB' to 'rgb(r, g, b)' as getComputedStyle reports it. */
function hexToRgb(hex: string): string {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

const canvas = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe('first HTML response (no JavaScript)', () => {
  for (const { host, systemId } of [
    { host: `localhost:${E2E_PORT}`, systemId: 'default' },
    { host: `acme.localhost:${E2E_PORT}`, systemId: 'default' }, // seed tenants render Default until they publish
    { host: `globex.localhost:${E2E_PORT}`, systemId: 'default' },
  ]) {
    test(`${host} is server-rendered with ${systemId} and its tokens.css`, async ({ request }) => {
      const { version } = published(systemId);
      const res = await request.get('/', { headers: { host } });
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toMatch(new RegExp(`<html[^>]*data-ds-system="${systemId}"`));
      // No mode cookie: `system`, resolved by the inline script (or by tokens.css without JS).
      expect(html).not.toMatch(/<html[^>]*data-ds-mode=/);
      expect(html).toContain(`<link rel="stylesheet" href="/ds/${systemId}/${version}/tokens.css"`);
      expect(html).toContain("matchMedia('(prefers-color-scheme: dark)')");
    });
  }

  test('an explicit mode cookie is rendered on <html> by the server', async ({ request }) => {
    const html = await (await request.get('/', { headers: { cookie: 'ds-mode=dark' } })).text();
    expect(html).toMatch(/<html[^>]*data-ds-mode="dark"/);
    expect(html).toMatch(/<html[^>]*style="color-scheme:dark"/);
  });

  test('only the host selects the tenant: spoofed headers are ignored on every route', async ({ request }) => {
    const spoofed = {
      host: `acme.localhost:${E2E_PORT}`,
      'x-ds-system': 'globex',
      'x-forwarded-host': `globex.localhost:${E2E_PORT}`,
    };
    // Pages, the not-found page, and paths a middleware matcher would typically skip.
    for (const path of ['/', '/settings', '/favicon.ico', '/no-such-page']) {
      const html = await (await request.get(path, { headers: spoofed })).text();
      expect(html, path).toMatch(/<html[^>]*data-ds-system="default"/);
    }
  });
});

test('cookie ds-mode=dark renders dark with JavaScript disabled', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'light' });
  await context.addCookies([{ name: 'ds-mode', value: 'dark', url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ds-mode', 'dark');
  expect(await canvas(page)).toBe(hexToRgb(published('default').tokens.dark['color.surface.canvas']));
  await context.close();
});

test('system mode follows prefers-color-scheme with JavaScript disabled (tokens.css only)', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/');
  expect(await canvas(page)).toBe(hexToRgb(published('default').tokens.dark['color.surface.canvas']));
  await context.close();
});

test('an explicit mode ignores OS colour-scheme changes', async ({ page, context }) => {
  await context.addCookies([{ name: 'ds-mode', value: 'light', url: BASE_URL }]);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-ds-mode', 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-ds-mode', 'light');
  expect(await canvas(page)).toBe(hexToRgb(published('default').tokens.light['color.surface.canvas']));
});

test('a seed tenant host renders Default (its tokens) in the browser until it publishes', async ({ page }) => {
  const { tokens } = published('default');
  await page.emulateMedia({ colorScheme: 'light' });
  // Chromium resolves *.localhost to loopback, so this is a real tenant host.
  await page.goto(`http://acme.localhost:${E2E_PORT}/`);
  await expect(page.getByTestId('tenant-name')).toHaveText('Acme Corp');
  const action = page.getByTestId('primary-action');
  expect(await action.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    hexToRgb(tokens.light['color.brand.background']),
  );
  expect(await action.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe(tokens.light['radius.control']);
});

test('system mode resolves to dark before the first animation frame', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    requestAnimationFrame(() => {
      window.__modeAtFirstFrame = document.documentElement.getAttribute('data-ds-mode');
    });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__modeAtFirstFrame !== undefined);
  expect(await page.evaluate(() => window.__modeAtFirstFrame)).toBe('dark');
});

test('the mode picker switches mode without a reload and remembers it', async ({ page, context }) => {
  const { tokens } = published('default');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/settings');
  await page.evaluate(() => {
    window.__noReload = true;
  });
  const html = page.locator('html');

  await page.getByTestId('mode-option-dark').click();
  await expect(page.getByTestId('mode-option-dark')).toHaveAttribute('aria-pressed', 'true');
  await expect(html).toHaveAttribute('data-ds-mode', 'dark');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  expect(await canvas(page)).toBe(hexToRgb(tokens.dark['color.surface.canvas']));

  await page.getByTestId('mode-option-light').click();
  await expect(html).toHaveAttribute('data-ds-mode', 'light');
  expect(await canvas(page)).toBe(hexToRgb(tokens.light['color.surface.canvas']));

  // System follows the OS live.
  await page.getByTestId('mode-option-system').click();
  await expect(html).toHaveAttribute('data-ds-mode', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-ds-mode', 'dark');

  expect(await page.evaluate(() => window.__noReload)).toBe(true);
  expect((await context.cookies()).find((c) => c.name === 'ds-mode')?.value).toBe('system');

  // The cookie carries the choice to the server.
  await page.getByTestId('mode-option-dark').click();
  await page.reload();
  await expect(html).toHaveAttribute('data-ds-mode', 'dark');
  await expect(page.getByTestId('mode-option-dark')).toHaveAttribute('aria-pressed', 'true');
});

test('overview renders the tenant with a token-styled primary action, without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  const { tokens } = published('default');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.emulateMedia({ colorScheme: 'light' });
  const action = page.getByTestId('primary-action');
  await expect(action).toBeVisible();
  expect(await action.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    hexToRgb(tokens.light['color.brand.background']),
  );
  await expect(page.getByTestId('tenant-name')).toHaveText('Platform');
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByTestId('mode-option-system')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test.describe('/ds local CDN', () => {
  test('versioned artifacts are immutable; current.json has a short TTL', async ({ request }) => {
    const { version } = published('default');

    const css = await request.get(`/ds/default/${version}/tokens.css`);
    expect(css.status()).toBe(200);
    expect(css.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(css.headers()['content-type']).toBe('text/css; charset=utf-8');
    expect(await css.text()).toContain('[data-ds-system="default"][data-ds-mode="dark"]');

    const json = await request.get(`/ds/default/${version}/tokens.json`);
    expect(json.headers()['content-type']).toBe('application/json; charset=utf-8');
    expect(json.headers()['cache-control']).toBe('public, max-age=31536000, immutable');

    const current = await request.get('/ds/default/current.json');
    expect(current.status()).toBe(200);
    expect(current.headers()['cache-control']).toBe('public, max-age=60, stale-while-revalidate=600');
    expect(await current.json()).toEqual({ version });
  });

  test('anything else is a 404', async ({ request }) => {
    const { version } = published('default');
    for (const path of [
      `/ds/default/${version}/secret.txt`,
      '/ds/default/latest/tokens.css',
      `/ds/unknown/${version}/tokens.css`,
      '/ds/ACME/current.json',
      '/ds/_drafts/acme/tokens.css',
      `/ds/default/${version}/tokens.css/extra`,
      '/ds/default',
      '/ds/..%2F..%2Fpackage.json/current.json',
    ]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });
});
