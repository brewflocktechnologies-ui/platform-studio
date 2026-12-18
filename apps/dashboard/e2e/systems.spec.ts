/**
 * Several design systems per tenant, end to end on `next start` (see playwright.config.ts): a tenant adds a
 * second design system in its Studio, publishes it, and then the system selector, the dashboard's Settings picker,
 * the embed panel, the catalogue and the admin gallery all know it; a system the tenant does not own is a 404.
 * Serial: the steps build on one tenant (`zenith`), which this file onboards itself.
 */
import { expect, test, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { E2E_CATALOG_TOKEN, E2E_EMBED_HOST_PORT, E2E_PLATFORM_ORIGIN, E2E_PORT } from '../playwright.config';
import { host, onboard, publish, rgb, submit, tokensOf, widgetField } from './studio-helpers';

const TENANT = 'zenith';
const VARIANT = `${TENANT}--dark-brand`;
const HOST_ORIGIN = `http://localhost:${E2E_EMBED_HOST_PORT}`;
const TOKEN_URL = `${E2E_PLATFORM_ORIGIN}/api/embed/token`;

test.describe.configure({ mode: 'serial', timeout: 90_000 });
test.use({ colorScheme: 'light' });

const background = (page: Page, testId: string) => page.getByTestId(testId).first().evaluate((el) => getComputedStyle(el).backgroundColor);

/** Starts a draft from brand basics with `primary` and publishes it as `version` in the Studio's current system. */
async function seedAndPublish(page: Page, primary: string, version: string) {
  const wizard = page.getByRole('form', { name: 'Brand basics' });
  await wizard.locator('input[name=primary]').fill(primary);
  await submit(page, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');
  await publish(page, version);
}

const site = { secret: '', server: undefined as Server | undefined };

test.afterAll(async () => {
  await new Promise((resolve) => site.server?.close(resolve));
});

test('a tenant with one system has no selector; creating a second shows it, and the variant is published without touching the default', async ({ page }) => {
  await onboard(page, TENANT, 'Zenith');
  await page.goto(`${host(TENANT)}/dashboard`);
  await expect(page.getByTestId('system-selector')).toHaveCount(0);
  await seedAndPublish(page, '#0f766e', '1.0.0');

  // Still one system: no selector, the form to add another is there.
  await page.reload();
  await expect(page.getByTestId('system-selector')).toHaveCount(0);
  await expect(page.getByTestId('editing-system')).toHaveCount(0);

  const create = page.getByRole('form', { name: 'New design system' });
  await create.getByTestId('new-system-name').fill('Bad--Name');
  await create.getByTestId('new-system-label').fill('Dark brand');
  await create.getByTestId('new-system-submit').click();
  await expect(create.getByText('Use lowercase letters, digits and single dashes.')).toBeVisible();
  await create.getByTestId('new-system-name').fill('dark-brand');
  await create.getByTestId('new-system-submit').click();

  // The Studio now edits the new system: the selector appears while it is being created, with no draft yet published.
  await expect(page).toHaveURL(new RegExp(`/dashboard\\?system=${VARIANT}$`));
  await expect(page.getByTestId('editing-system')).toContainText(VARIANT);
  await expect(page.getByTestId(`system-option-${TENANT}`)).toBeVisible();
  await expect(page.getByTestId(`system-option-${VARIANT}`)).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
  await expect(page.getByText('Nothing published from the Studio yet.')).toBeVisible();
  // Nothing is served until it is published: the Embed card's snippet names the default meanwhile, and says why.
  expect((await page.request.get(`/ds/${VARIANT}/current.json`)).status()).toBe(404);
  await expect(page.getByTestId('embed-snippet')).toContainText(`data-system="${TENANT}"`);
  await expect(page.getByTestId('embed-variant-draft')).toContainText(`${VARIANT} is not published yet`);

  await seedAndPublish(page, '#7c3aed', '1.0.0');
  await expect(page.getByTestId('version-1.0.0')).toContainText('Current');
  // Published, the Embed card's snippet and its Customisation link are the variant's.
  await page.reload();
  await expect(page.getByTestId('embed-snippet')).toContainText(`data-system="${VARIANT}"`);
  await expect(page.getByTestId('embed-variant-draft')).toHaveCount(0);
  await expect(page.getByTestId('embed-customise-link')).toHaveAttribute('href', `/dashboard/chat-widget?system=${VARIANT}`);
  expect(tokensOf(VARIANT, '1.0.0').light['color.brand.background']).not.toBe(tokensOf(TENANT, '1.0.0').light['color.brand.background']);

  // The default system has its own versions and draft.
  await page.getByTestId(`system-option-${TENANT}`).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId('system-selector')).toBeVisible();
  await expect(page.getByTestId(`system-option-${TENANT}`)).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('version-1.0.0')).toContainText('Current');
  await expect(page.getByTestId('editing-system')).toHaveCount(0);
  // A new minor of the variant does not appear under the default's versions.
  await page.goto(`${host(TENANT)}/dashboard?system=${VARIANT}`);
  await seedAndPublish(page, '#6d28d9', '1.1.0');
  await page.goto(`${host(TENANT)}/dashboard`);
  await expect(page.getByTestId('version-1.1.0')).toHaveCount(0);
});

test('a system the tenant does not own is a 404 in the Studio, and its font route', async ({ page, request }) => {
  for (const system of ['default', 'acme', 'acme--dark', 'globex--dark', `${TENANT}--nope`, `${TENANT}--`, '../acme', `${TENANT}--DARK-BRAND`]) {
    expect((await page.goto(`${host(TENANT)}/dashboard?system=${encodeURIComponent(system)}`))!.status(), system).toBe(404);
  }
  // Another tenant's Studio cannot open this tenant's variant.
  expect((await page.goto(`http://acme.localhost:${E2E_PORT}/dashboard?system=${VARIANT}`))!.status()).toBe(404);
  const sha = 'a'.repeat(64);
  for (const system of ['acme--dark', `${TENANT}--nope`, 'default']) {
    expect((await request.get(`/dashboard/fonts/${sha}.woff2?system=${system}`, { headers: { host: `${TENANT}.localhost:${E2E_PORT}` } })).status(), system).toBe(404);
  }
});

test('the dashboard offers a system picker only to a tenant with several, and the choice is rendered and remembered', async ({ page }) => {
  // acme has one system: no picker.
  await page.goto(`http://acme.localhost:${E2E_PORT}/settings`);
  await expect(page.getByTestId('mode-option-light')).toBeVisible();
  await expect(page.locator('[data-testid^="system-option-"]')).toHaveCount(0);

  await page.goto(`${host(TENANT)}/settings`);
  await expect(page.getByTestId(`system-option-${TENANT}`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(`system-option-${VARIANT}`)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('html')).toHaveAttribute('data-ds-system', TENANT);

  await page.getByTestId(`system-option-${VARIANT}`).click();
  await expect(page.locator('html')).toHaveAttribute('data-ds-system', VARIANT);
  await expect(page.locator(`link[rel=stylesheet][href="/ds/${VARIANT}/1.1.0/tokens.css"]`)).toHaveCount(1);
  await expect(page.getByTestId(`system-option-${VARIANT}`)).toHaveAttribute('aria-pressed', 'true');

  // Remembered across pages and reloads, and what the page paints is the variant's brand.
  await page.goto(`${host(TENANT)}/`);
  await expect(page.locator('html')).toHaveAttribute('data-ds-system', VARIANT);
  expect(await background(page, 'primary-action')).toBe(rgb(tokensOf(VARIANT, '1.1.0').light['color.brand.background']));
  // Dark mode works within the variant too.
  await page.goto(`${host(TENANT)}/settings`);
  await page.getByTestId('mode-option-dark').click();
  await expect(page.locator('html')).toHaveAttribute('data-ds-mode', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-ds-system', VARIANT);
  await page.getByTestId('mode-option-light').click();

  // The cookie is visitor-controlled: a system the tenant does not list is ignored.
  const context = page.context();
  for (const value of ['globex--dark', 'acme', 'default', `${TENANT}--nope`]) {
    await context.addCookies([{ name: 'ds-system', value, url: host(TENANT) }]);
    await page.goto(`${host(TENANT)}/`);
    await expect(page.locator('html'), value).toHaveAttribute('data-ds-system', TENANT);
  }

  // Back to the default through the picker.
  await context.addCookies([{ name: 'ds-system', value: VARIANT, url: host(TENANT) }]);
  await page.goto(`${host(TENANT)}/settings`);
  await page.getByTestId(`system-option-${TENANT}`).click();
  await expect(page.locator('html')).toHaveAttribute('data-ds-system', TENANT);
});

test('Customisation: each system has its own widget settings, its own look and snippet; a draft or another tenant\'s system is a 404', async ({ page }) => {
  await page.goto(`${host(TENANT)}/dashboard/chat-widget`);
  await page.waitForFunction(() => customElements.get('ds-chat-panel') !== undefined);
  const snippet = page.getByTestId('chat-widget-snippet');
  const brand = () => page.getByTestId('chat-preview').locator('.ds-root').evaluate((el) => getComputedStyle(el).getPropertyValue('--ds-color-brand-background').trim());
  await expect(page.getByTestId(`system-option-${TENANT}`)).toHaveAttribute('aria-current', 'page');
  await expect(snippet).toContainText(`data-system="${TENANT}"`);
  const own = await brand();

  // The variant: its own look in the preview and its id in the snippet.
  await page.getByTestId(`system-option-${VARIANT}`).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/chat-widget\\?system=${VARIANT}$`));
  await expect(page.getByTestId(`system-option-${VARIANT}`)).toHaveAttribute('aria-current', 'page');
  await expect(snippet).toContainText(`data-system="${VARIANT}"`);
  await page.waitForFunction(() => customElements.get('ds-chat-panel') !== undefined);
  await expect.poll(brand).not.toBe(own);
  expect(await brand()).toBe(tokensOf(VARIANT, '1.1.0').light['color.brand.background']);

  // Until it is saved on its own, the variant follows the default's settings (and says so).
  await expect(page.getByTestId('chat-widget-follows')).toContainText(`uses ${TENANT}'s chat widget settings`);
  await expect(page.getByTestId('chat-widget-reset')).toHaveText(`Reset to ${TENANT}'s settings`);

  // Saved here, the settings are the variant's own: the default's snippet does not change.
  await (await widgetField(page, 'brand')).fill('Zenith Night');
  await submit(page, 'Chat widget', 'Save chat widget', `Chat widget settings of ${VARIANT} saved. Live chats pick them up within about a minute.`);
  await expect(snippet).toContainText(`data-system="${VARIANT}"`);
  await expect(snippet).toContainText('data-brand="Zenith Night"');
  await page.reload();
  await expect(page.getByTestId('chat-widget-follows')).toHaveCount(0);
  await expect(await widgetField(page, 'brand')).toHaveValue('Zenith Night');
  await page.getByTestId(`system-option-${TENANT}`).click();
  await expect(page).toHaveURL(/\/dashboard\/chat-widget$/);
  await expect(snippet).toContainText(`data-system="${TENANT}"`);
  await expect(snippet).not.toContainText('Zenith Night');
  await expect(await widgetField(page, 'brand')).toHaveValue('Chat');
  // The default's own settings: the variant keeps its own.
  await (await widgetField(page, 'brand')).fill('Zenith Support');
  await submit(page, 'Chat widget', 'Save chat widget', 'Chat widget settings saved. Live chats pick them up within about a minute.');
  await expect(snippet).toContainText('data-brand="Zenith Support"');
  await page.goto(`${host(TENANT)}/dashboard?system=${VARIANT}`);
  await expect(page.getByTestId('embed-snippet')).toContainText('data-brand="Zenith Night"');

  // Reset sends the variant back to following the default's settings.
  await page.goto(`${host(TENANT)}/dashboard/chat-widget?system=${VARIANT}`);
  await page.getByTestId('chat-widget-reset-confirm').check();
  await submit(page, 'Reset to defaults', `Reset to ${TENANT}'s settings`, `Chat widget settings of ${VARIANT} follow ${TENANT}'s again. Live chats pick them up within about a minute.`);
  await page.reload();
  await expect(snippet).toContainText('data-brand="Zenith Support"');
  await expect(page.getByTestId('chat-widget-follows')).toBeVisible();

  // Only the tenant's published systems: another tenant's, an unknown one or a repeated parameter is a 404.
  for (const query of ['system=default', `system=${TENANT}--nope`, `system=${VARIANT}&system=${VARIANT}`]) {
    expect((await page.goto(`${host(TENANT)}/dashboard/chat-widget?${query}`))?.status(), query).toBe(404);
  }
});

test('the embed: one tenant, one set of origins and keys; the variant system opens a panel in its own brand', async ({ page: studio, browser, request }) => {
  await studio.goto(`${host(TENANT)}/dashboard`);
  await expect(studio.getByTestId('embed-variants')).toContainText(`data-system="${VARIANT}"`);

  const allow = studio.getByRole('form', { name: 'Allow an origin' });
  await allow.getByLabel('Origin').fill(HOST_ORIGIN);
  await allow.getByRole('button', { name: 'Allow origin' }).click();
  await expect(allow.getByRole('status')).toHaveText(`${HOST_ORIGIN} can now embed the chat.`);
  await studio.getByTestId('embed-issue-key').click();
  site.secret = await studio.getByTestId('embed-secret').inputValue();

  // Frame-ancestors follow the tenant for both systems, and nothing else.
  for (const system of [TENANT, VARIANT]) {
    const panel = await request.get(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html?system=${system}`);
    expect(panel.headers()['content-security-policy'], system).toContain(`frame-ancestors ${HOST_ORIGIN}`);
  }
  for (const system of ['acme--dark', `${TENANT}--nope`, 'default']) {
    const panel = await request.get(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html?system=${system}`);
    expect(panel.headers()['content-security-policy'], system).toContain("frame-ancestors 'none'");
  }

  // The tenant's site embeds the variant system.
  site.server = createServer(async (req, res) => {
    const origin = `http://${req.headers.host}`;
    if (req.method === 'POST' && req.url === '/backend/embed-token') {
      const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${site.secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant: TENANT, origin, sub: 'user-7', name: 'Zed' }),
      });
      res.writeHead(response.ok ? 200 : 502, { 'Content-Type': 'application/json' }).end(response.ok ? await response.text() : '{}');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Zenith shop</title>
<script>window.dsChat = { getToken: () => fetch('/backend/embed-token', { method: 'POST' }).then((r) => (r.ok ? r.json().then((b) => b.token) : undefined)) };</script>
<script src="${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js" data-system="${VARIANT}" data-mode="light" async></script></head><body><main><h1>Zenith shop</h1></main></body></html>`);
  });
  await new Promise<void>((resolve) => site.server!.listen(E2E_EMBED_HOST_PORT, resolve));

  const context = await browser.newContext({ colorScheme: 'light' });
  const shop = await context.newPage();
  const session = shop.waitForResponse((r) => r.url() === `${E2E_PLATFORM_ORIGIN}/api/embed/session`);
  await shop.goto(HOST_ORIGIN);
  await shop.getByRole('button', { name: 'Chat' }).click();
  // The panel opens on the welcome card; its start button goes to the conversation.
  await shop.frameLocator('ds-chat-widget-v1 iframe').getByRole('button', { name: 'Send us a message' }).click();
  await expect(shop.frameLocator('ds-chat-widget-v1 iframe').locator('ds-chat-composer')).not.toHaveAttribute('disabled');
  const response = await session;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ tenant: TENANT, sub: 'user-7' });

  // The panel paints the variant's published brand (not the default's).
  const brand = tokensOf(VARIANT, '1.1.0').light['color.brand.background'].toLowerCase();
  expect(brand).not.toBe(tokensOf(TENANT, '1.0.0').light['color.brand.background'].toLowerCase());
  const frame = shop.frames().find((f) => f.url().startsWith(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html`))!;
  expect((await frame.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ds-color-brand-background').trim())).toLowerCase()).toBe(brand);
  await context.close();
});

test('the catalogue marks the default system, and the gallery shows a card per system', async ({ page, request }) => {
  const catalog = await request.get('/api/design-systems', { headers: { Authorization: `Bearer ${E2E_CATALOG_TOKEN}` } });
  const { systems } = (await catalog.json()) as { systems: { id: string; label: string; kind: string; default?: boolean; tenant?: { id: string; name: string; host: string } }[] };
  const mine = systems.filter((s) => s.tenant?.id === TENANT);
  expect(mine.map((s) => [s.id, s.kind, s.default])).toEqual([
    [TENANT, 'tenant', true],
    [VARIANT, 'tenant', false],
  ]);
  expect(mine[1]).toMatchObject({ label: 'Zenith - Dark brand', tenant: { id: TENANT, name: 'Zenith', host: `${TENANT}.localhost` } });
  expect(systems.find((s) => s.id === 'default')).not.toHaveProperty('default');

  await page.goto('/dashboard/themes');
  await expect(page.getByTestId(`theme-card-${TENANT}`)).toBeVisible();
  await expect(page.getByTestId(`theme-system-${TENANT}`)).toHaveText(`${TENANT}@1.0.0`);
  await expect(page.getByTestId(`theme-status-${TENANT}`)).toHaveText('Own design system');
  await expect(page.getByTestId(`theme-card-${VARIANT}`)).toBeVisible();
  await expect(page.getByTestId(`theme-system-${VARIANT}`)).toHaveText(`${VARIANT}@1.1.0`);
  await expect(page.getByTestId(`theme-status-${VARIANT}`)).toHaveText('Design system variant');
  await expect(page.getByTestId('themes-count')).toContainText('extra design system');
  const card = page.getByTestId(`theme-card-${VARIANT}`);
  await card.locator('summary').click();
  await expect(card.getByTestId(`theme-colors-${VARIANT}-light`)).toContainText(tokensOf(VARIANT, '1.1.0').light['color.brand.background']);
  await expect(card.getByRole('link', { name: /Studio/ })).toHaveAttribute('href', `http://${TENANT}.localhost:${E2E_PORT}/dashboard?system=${VARIANT}`);
});
