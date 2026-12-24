/**
 * The chat embed end to end against the dashboard: the dashboard serves the embed
 * build, the panel and the embed auth API (PLATFORM_ORIGIN, 127.0.0.1), and a
 * tenant's site on a second local origin embeds it. That site's "backend" (a tiny
 * Node server in this test) mints tokens with the secret the Studio issued.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { E2E_EMBED_HOST_PORT, E2E_PLATFORM_ORIGIN } from '../playwright.config';
import { host, onboard, publish, servedSettings, showStep, submit, tokensOf, widgetField } from './studio-helpers';

const TENANT = 'wonka';
const HOST_ORIGIN = `http://localhost:${E2E_EMBED_HOST_PORT}`;
/** The same pages on an origin the tenant does not allow (the snippet copied elsewhere). */
const FOREIGN_ORIGIN = `http://127.0.0.1:${E2E_EMBED_HOST_PORT}`;
const TOKEN_URL = `${E2E_PLATFORM_ORIGIN}/api/embed/token`;
const USER = { sub: 'user-42', name: 'Charlie Bucket' };

test.describe.configure({ mode: 'serial', timeout: 90_000 });
test.use({ colorScheme: 'light' });

/** The tenant site: one page with the snippet, and its backend's token endpoint (it holds the secret). */
const site = { secret: '', server: undefined as Server | undefined, snippet: '' };

const mint = (secret: string, origin = HOST_ORIGIN) =>
  fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenant: TENANT, origin, ...USER }),
  });

const page = (origin: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Wonka shop</title>
<script>
  window.dsChat = { getToken: () => fetch('/backend/embed-token', { method: 'POST' }).then((r) => (r.ok ? r.json().then((b) => b.token) : undefined)) };
</script>
${site.snippet || `<script src="${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js" data-system="${TENANT}" data-mode="light" async></script>`}
</head><body><main><h1>Wonka shop on ${origin}</h1></main></body></html>`;

test.beforeAll(async () => {
  site.server = createServer(async (req, res) => {
    const origin = `http://${req.headers.host}`;
    if (req.method === 'POST' && req.url === '/backend/embed-token') {
      // The backend binds each token to the page's own origin; the platform decides whether it is allowed.
      const response = await mint(site.secret, origin);
      const body = response.ok ? await response.text() : JSON.stringify({ error: 'token_unavailable' });
      res.writeHead(response.ok ? 200 : 502, { 'Content-Type': 'application/json' }).end(body);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(origin));
  });
  await new Promise<void>((resolve) => site.server!.listen(E2E_EMBED_HOST_PORT, resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => site.server?.close(resolve));
});

const launcher = (p: Page) => p.getByRole('button', { name: 'Chat' });
const panelFrame = (p: Page) => p.frameLocator('ds-chat-widget-v1 iframe');

test('a Studio admin allows the site and issues a secret; the site embeds the chat, authenticated, in the tenant brand', async ({ page: studio, browser }) => {
  await onboard(studio, TENANT, 'Wonka');
  await studio.goto(`${host(TENANT)}/tenant-ds`);
  await showStep(studio, 'embed');
  await expect(studio.getByTestId('embed-not-ready')).toBeVisible();
  await submit(studio, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');
  await publish(studio, '1.0.0');
  await studio.reload();
  await expect(studio.getByTestId('embed-not-ready')).toHaveCount(0);

  await showStep(studio, 'embed');
  const allow = studio.getByRole('form', { name: 'Allow an origin' });
  await allow.getByLabel('Origin').fill('https://shop.example.com/path');
  await allow.getByRole('button', { name: 'Allow origin' }).click();
  await expect(allow.getByRole('status')).toContainText('not an exact origin');
  await allow.getByLabel('Origin').fill(HOST_ORIGIN);
  await allow.getByRole('button', { name: 'Allow origin' }).click();
  await expect(allow.getByRole('status')).toHaveText(`${HOST_ORIGIN} can now embed the chat.`);
  await expect(studio.getByTestId('embed-origins')).toContainText(HOST_ORIGIN);

  // Every Studio response from here on, to check where the secret appears.
  const responses: Promise<string>[] = [];
  studio.on('response', (r) => {
    if (new URL(r.url()).pathname === '/tenant-ds') responses.push(r.text().catch(() => ''));
  });
  await studio.getByTestId('embed-issue-key').click();
  const secret = await studio.getByTestId('embed-secret').inputValue();
  expect(secret).toMatch(/^[\w-]{43}$/);
  site.secret = secret;
  // Shown once: after a reload only the key id is listed.
  await studio.reload();
  await expect(studio.getByTestId('embed-secret')).toHaveCount(0);
  expect(await studio.content()).not.toContain(secret);
  // Exactly one response ever carried it: the issuing action's own (not the page, not a refresh).
  const bodies = await Promise.all(responses);
  expect(bodies.filter((body) => body.includes(secret))).toHaveLength(1);
  // Studio responses are never stored by caches.
  expect((await studio.request.get('/tenant-ds')).headers()['cache-control']).toContain('no-store');
  await expect(studio.getByTestId('embed-keys')).toContainText('key-');
  await expect(studio.getByTestId('embed-snippet')).toContainText(`${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js" data-system="${TENANT}"`);

  // The tenant's site, in its own browser context.
  const context = await browser.newContext({ colorScheme: 'light' });
  const shop = await context.newPage();
  const session = shop.waitForResponse((r) => r.url() === `${E2E_PLATFORM_ORIGIN}/api/embed/session`);
  await shop.goto(HOST_ORIGIN);
  await launcher(shop).click();
  // The panel opens on the welcome card; its start button goes to the conversation.
  await panelFrame(shop).getByRole('button', { name: 'Send us a message' }).click();
  await expect(panelFrame(shop).locator('ds-chat-composer')).not.toHaveAttribute('disabled');
  const sessionResponse = await session;
  expect(sessionResponse.status()).toBe(200);
  expect(await sessionResponse.json()).toMatchObject({ tenant: TENANT, sub: USER.sub, name: USER.name });

  // The panel renders the tenant's published brand.
  const brand = tokensOf(TENANT, '1.0.0').light['color.brand.background'].toLowerCase();
  const frame = shop.frames().find((f) => f.url().startsWith(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html`))!;
  expect((await frame.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ds-color-brand-background').trim())).toLowerCase()).toBe(brand);
  await context.close();
});

test('the Studio’s Chat widget snippet drives the real widget: the hint, the greeting and the chat window', async ({ page: studio, browser }) => {
  await studio.goto(`${host(TENANT)}/chat-widget-customisation`);
  const fill = async (key: string, value: string) => {
    const field = await widgetField(studio, key);
    if ((await field.evaluate((el) => el.tagName)) === 'SELECT') await field.selectOption(value);
    else await field.fill(value);
  };
  const settings: Record<string, string> = {
    // The launcher hint.
    hint: 'Need help?',
    hintTrigger: 'always',
    hintPlacement: 'top',
    hintTone: 'brand',
    // The launcher.
    launcherSize: 'lg',
    launcherShape: 'rounded',
    launcherRing: 'always',
    launcherAttention: 'pulse',
    // The greeting.
    greetHeading: 'Hello from Wonka',
    greet: 'Golden tickets are back.',
    greetDelay: '0',
    greetPlaceholder: 'Ask about tickets',
    // The chat window.
    brand: 'Wonka Shop',
    agentName: 'Oompa',
    presence: 'online',
    welcomeHeading: 'Welcome to the factory',
    welcomeStartLabel: 'Ask Oompa',
    welcomeLayout: 'boxed',
    consent: 'Chats are kept for 30 days.',
    placeholder: 'Ask the factory',
    sendIcon: 'arrow-up',
    poweredBy: 'Wonka',
    poweredByLink: 'https://wonka.example/about',
    endChatMessage: 'Leave the factory?',
    endChatConfirmLabel: 'Leave',
    endChatCancelLabel: 'Stay',
  };
  for (const [key, value] of Object.entries(settings)) await fill(key, value);
  await (await widgetField(studio, 'greetInput')).check();
  await (await widgetField(studio, 'launcherHideOnOpen')).check();
  await (await widgetField(studio, 'attachments')).uncheck();
  await (await widgetField(studio, 'emoji')).uncheck();
  await (await widgetField(studio, 'transcript')).uncheck();
  await submit(studio, 'Chat widget', 'Save chat widget', 'Chat widget settings saved. Live chats pick them up within about a minute.');

  // The site pastes the snippet exactly as the Studio shows it (the Embed card shows the same one).
  await studio.reload();
  const snippet = (await studio.getByTestId('chat-widget-snippet').textContent())!;
  await studio.goto(`${host(TENANT)}/tenant-ds`);
  expect(await studio.getByTestId('embed-snippet').textContent()).toBe(snippet);
  expect(await servedSettings(studio, snippet)).toContain('data-greet-input="true"');
  expect(await servedSettings(studio, snippet)).toContain('data-launcher-hide-on-open="true"');
  site.snippet = snippet;

  const context = await browser.newContext({ colorScheme: 'light' });
  const shop = await context.newPage();
  try {
    await shop.goto(HOST_ORIGIN);
    // The launcher hint, with its look.
    await expect(shop.getByText('Need help?')).toBeVisible();
    const hint = await shop.locator('ds-chat-widget-v1').evaluate((widget) => {
      const launcher = [...widget.shadowRoot!.querySelectorAll('*')].find((el) => 'hintTone' in el) as unknown as Record<string, unknown>;
      return {
        text: launcher.hint,
        trigger: launcher.hintTrigger,
        placement: launcher.hintPlacement,
        tone: launcher.hintTone,
        launcher: [launcher.size, launcher.shape, launcher.ring, launcher.hideOnOpen, launcher.attention],
      };
    });
    expect(hint).toEqual({ text: 'Need help?', trigger: 'always', placement: 'top', tone: 'brand', launcher: ['lg', 'rounded', 'always', true, 'pulse'] });

    // The greeting, opened after its 0 s delay, with its first-message field.
    await expect(shop.getByText('Hello from Wonka')).toBeVisible();
    await expect(shop.getByText('Golden tickets are back.')).toBeVisible();
    await expect(shop.getByPlaceholder('Ask about tickets')).toBeVisible();

    // The chat window: the launcher is named after the brand; the welcome card has its copy and layout.
    const chatButton = shop.getByRole('button', { name: 'Chat with Wonka Shop' });
    await chatButton.click();
    const panel = panelFrame(shop);
    // Hidden while the chat is open (data-launcher-hide-on-open): the panel closes it.
    await expect(chatButton).toBeHidden();
    await expect(shop.locator('ds-chat-widget-v1 iframe')).toHaveAttribute('title', 'Chat with Wonka Shop');
    await expect(panel.getByRole('heading', { name: 'Welcome to the factory' })).toBeVisible();
    await expect(panel.locator('ds-welcome-card')).toHaveAttribute('layout', 'boxed');
    await panel.getByRole('button', { name: 'Ask Oompa' }).click();
    await expect(panel.locator('ds-chat-composer')).not.toHaveAttribute('disabled');

    await expect(panel.getByRole('heading', { name: 'Wonka Shop', exact: true })).toBeVisible();
    await expect(panel.locator('ds-chat-header')).toContainText('Oompa · Online');
    await expect(panel.locator('ds-consent-banner')).toContainText('Chats are kept for 30 days.');
    await expect(panel.getByRole('textbox', { name: 'Message' })).toHaveAttribute('placeholder', 'Ask the factory');
    await expect(panel.locator('ds-chat-composer')).toHaveAttribute('send-icon', 'arrow-up');
    await expect(panel.getByRole('button', { name: 'Attach a file' })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Add an emoji' })).toHaveCount(0);
    await expect(panel.getByRole('link', { name: 'Wonka' })).toHaveAttribute('href', 'https://wonka.example/about');

    // The options menu has End chat only (no transcript), with the configured copy.
    await panel.getByRole('button', { name: 'Chat options' }).click();
    const menu = panel.getByRole('menu', { name: 'Chat options' });
    await expect(menu.getByRole('menuitem')).toHaveCount(1);
    await menu.getByRole('menuitem', { name: 'End chat' }).click();
    const dialog = panel.getByRole('dialog', { name: 'Leave' });
    await expect(dialog).toContainText('Leave the factory?');
    await dialog.getByRole('button', { name: 'Stay' }).click();

    // Escape in the panel closes the chat: the launcher is back and has focus.
    await expect(dialog).toBeHidden();
    await shop.keyboard.press('Escape');
    await expect(chatButton).toBeVisible();
    await expect(chatButton).toBeFocused();
  } finally {
    await context.close();
    site.snippet = '';
  }
});

test('the Studio’s chat card drives the real widget: the card in the start corner, no greeting, the chat opened from its call to action, then the bar', async ({ page: studio, browser }) => {
  await studio.goto(`${host(TENANT)}/chat-widget-customisation`);
  await studio.getByTestId('chat-widget-reset-confirm').check();
  await submit(studio, 'Reset to defaults', 'Reset to defaults', /back to the defaults/);
  const settings: Record<string, string> = {
    trigger: 'chatcard',
    corner: 'start',
    chatbarText: 'Questions about tickets?',
    chatbarCardText: 'An Oompa replies in minutes.',
    chatbarCta: 'Ask an Oompa',
    chatbarTone: 'brand',
    chatbarIcon: 'sparkles',
    greet: 'Never shown with the card',
    maxLength: '140',
  };
  for (const [key, value] of Object.entries(settings)) {
    const field = await widgetField(studio, key);
    if ((await field.evaluate((el) => el.tagName)) === 'SELECT') await field.selectOption(value);
    else await field.fill(value);
  }
  await (await widgetField(studio, 'welcomeClamp')).check();
  await submit(studio, 'Chat widget', 'Save chat widget', 'Chat widget settings saved. Live chats pick them up within about a minute.');
  await studio.reload();
  const snippet = (await studio.getByTestId('chat-widget-snippet').textContent())!;
  expect(await servedSettings(studio, snippet)).toContain('data-trigger="chatcard"');
  expect(await servedSettings(studio, snippet)).toContain('data-chatbar-cta="Ask an Oompa"');
  site.snippet = snippet;

  const context = await browser.newContext({ colorScheme: 'light' });
  const shop = await context.newPage();
  try {
    await shop.goto(HOST_ORIGIN);
    const widget = shop.locator('ds-chat-widget-v1');
    const card = shop.getByRole('button', { name: /Questions about tickets\?/ });
    await expect(card).toBeVisible();
    await expect(widget).toContainText('An Oompa replies in minutes.');
    await expect(widget).toContainText('Ask an Oompa');
    // No launcher, and no greeting with the card.
    await expect(shop.getByRole('button', { name: 'Chat', exact: true })).toHaveCount(0);
    await expect(shop.getByText('Never shown with the card')).toHaveCount(0);
    // Docked in the start corner: the left edge in a left-to-right page.
    const box = (await card.boundingBox())!;
    expect(box.x).toBeLessThan((shop.viewportSize()!.width) / 2);

    await card.click();
    const panel = panelFrame(shop);
    await expect(panel.locator('ds-welcome-card')).toHaveAttribute('clamp', '');
    await panel.getByRole('button', { name: 'Send us a message' }).click();
    expect(await panel.locator('ds-chat-composer').evaluate((el) => (el as unknown as { maxLength?: number }).maxLength)).toBe(140);

    // Closed again, the card has become the bar.
    await shop.keyboard.press('Escape');
    const layout = await widget.evaluate((el) => el.shadowRoot!.querySelector('.chatbar')!.getAttribute('layout'));
    expect(layout).toBe('bar');
  } finally {
    await context.close();
    site.snippet = '';
  }
});

/** A Lit element's properties by name, and the names of the icons it draws (the registry's fallback included). */
function drawn(el: Element, keys: readonly string[]) {
  const props = Object.fromEntries(keys.map((key) => [key, (el as unknown as Record<string, unknown>)[key]]));
  const icons = [...el.shadowRoot!.querySelectorAll('[name]')].filter((node) => node.localName !== 'slot').map((node) => node.getAttribute('name'));
  return { props, icons };
}

const LAUNCHER_KEYS = ['label', 'size', 'shape', 'ring', 'openIcon', 'hint', 'hintTrigger', 'hintPlacement', 'hintTone'] as const;
const GREETING_KEYS = ['heading', 'text', 'open', 'textAlign', 'input', 'placeholder'] as const;
const WELCOME_KEYS = ['heading', 'description', 'startHeading', 'startLabel', 'layout', 'fill'] as const;

test('the Studio preview draws what the real widget draws for the same saved settings: launcher, hint, greeting and welcome card', async ({ page: studio, browser }) => {
  await studio.goto(`${host(TENANT)}/chat-widget-customisation`);
  await studio.getByTestId('chat-widget-reset-confirm').check();
  await submit(studio, 'Reset to defaults', 'Reset to defaults', /back to the defaults/);
  const settings: Record<string, string> = {
    brand: 'Wonka',
    launcherShape: 'square',
    launcherSize: 'lg',
    // Not in the icon registry: both sides draw the built-in bubble (a saved name a later release dropped).
    launcherIcon: 'no-such-icon',
    hint: 'Golden tickets?',
    hintTrigger: 'always',
    hintTone: 'brand',
    hintPlacement: 'top',
    greetHeading: 'Hello from Wonka',
    greet: 'The chocolate room is open.',
    greetIcon: 'gift',
    greetDelay: '0',
    welcomeHeading: 'Welcome to the factory',
    welcomeDescription: 'An Oompa replies in minutes.',
    welcomeStartLabel: 'Write to us',
    welcomeStartIcon: 'arrow-up',
  };
  for (const [key, value] of Object.entries(settings)) {
    const field = await widgetField(studio, key);
    if ((await field.evaluate((el) => el.tagName)) === 'SELECT') await field.selectOption(value);
    else await field.fill(value);
  }
  await submit(studio, 'Chat widget', 'Save chat widget', 'Chat widget settings saved. Live chats pick them up within about a minute.');
  await studio.reload();
  site.snippet = (await studio.getByTestId('chat-widget-snippet').textContent())!;

  // The preview, as a visitor sees it after the save: closed, then opened on the welcome card.
  const preview = studio.getByTestId('chat-preview');
  const previewGreeting = preview.getByTestId('chat-preview-greeting');
  await expect(previewGreeting).toHaveAttribute('open', '');
  const previewClosed = {
    launcher: await preview.getByTestId('chat-preview-launcher').evaluate(drawn, LAUNCHER_KEYS),
    greeting: await previewGreeting.evaluate(drawn, GREETING_KEYS),
  };
  await preview.getByRole('button', { name: 'Chat with Wonka' }).click();
  const previewWelcome = await preview.locator('ds-welcome-card').evaluate(drawn, WELCOME_KEYS);

  const context = await browser.newContext({ colorScheme: 'light' });
  const shop = await context.newPage();
  try {
    await shop.goto(HOST_ORIGIN);
    const embedGreeting = shop.locator('ds-chat-widget-v1 .greet');
    await expect(embedGreeting).toHaveAttribute('open', '');
    const embedClosed = {
      launcher: await shop.locator('ds-chat-widget-v1 .trigger.launcher').evaluate(drawn, LAUNCHER_KEYS),
      greeting: await embedGreeting.evaluate(drawn, GREETING_KEYS),
    };
    expect(previewClosed).toEqual(embedClosed);
    expect(embedClosed.launcher.props).toMatchObject({ label: 'Chat with Wonka', shape: 'square', size: 'lg', hint: 'Golden tickets?' });
    expect(embedClosed.greeting.icons).toContain('gift');

    await shop.getByRole('button', { name: 'Chat with Wonka' }).click();
    const embedWelcome = await panelFrame(shop).locator('ds-welcome-card').evaluate(drawn, WELCOME_KEYS);
    expect(previewWelcome).toEqual(embedWelcome);
    expect(embedWelcome.props).toMatchObject({ heading: 'Welcome to the factory', startLabel: 'Write to us' });
    expect(embedWelcome.icons).toContain('arrow-up');
  } finally {
    await context.close();
    site.snippet = '';
  }
});

/**
 * Every colour an element and the shadow trees inside it paint (text, fill, border, gradient), as computed: the same
 * design system in the same mode gives the same set, whatever the markup around it. Hidden elements are left out.
 */
function painted(el: Element) {
  const colours = new Set<string>();
  const visit = (node: Element) => {
    const style = getComputedStyle(node);
    if (style.display === 'none') return;
    if (style.visibility !== 'hidden') {
      for (const value of [style.color, style.backgroundColor, style.borderTopColor, style.backgroundImage]) {
        if (value && value !== 'none' && value !== 'rgba(0, 0, 0, 0)') colours.add(value);
      }
    }
    for (const child of node.children) visit(child);
    if (node.shadowRoot) for (const child of node.shadowRoot.children) visit(child);
  };
  // From inside the element: its own colour is inherited from the page around it (the Studio's, or the host's).
  for (const child of el.shadowRoot!.children) visit(child);
  return [...colours].sort();
}

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

test('in dark mode too, the Studio preview paints what the real widget paints: launcher, hint, greeting and the welcome card in its custom dark colours', async ({ page: studio, browser }) => {
  await studio.goto(`${host(TENANT)}/chat-widget-customisation`);
  await studio.getByTestId('chat-widget-reset-confirm').check();
  await submit(studio, 'Reset to defaults', 'Reset to defaults', /back to the defaults/);
  const settings: Record<string, string> = {
    brand: 'Wonka',
    hint: 'Golden tickets?',
    hintTrigger: 'always',
    hintTone: 'brand',
    greetHeading: 'Hello from Wonka',
    greet: 'The chocolate room is open.',
    greetDelay: '0',
    welcomeHeading: 'Welcome to the factory',
  };
  for (const [key, value] of Object.entries(settings)) {
    const field = await widgetField(studio, key);
    if ((await field.evaluate((el) => el.tagName)) === 'SELECT') await field.selectOption(value);
    else await field.fill(value);
  }
  // The welcome card in custom colours, different per mode: the emerald preset for light, the ocean preset's deep
  // pair for dark (both readable under this system's on-brand text).
  await widgetField(studio, 'welcomeColors');
  await studio.getByTestId('chat-widget-preset-emerald').click();
  const topLight = (await (await widgetField(studio, 'welcomeTop')).inputValue()).toLowerCase();
  const topDark = '#1e3a8a';
  await (await widgetField(studio, 'welcomeTopDark')).fill(topDark);
  await (await widgetField(studio, 'welcomeBottomDark')).fill('#2563eb');
  expect(topLight).not.toBe(topDark);
  await submit(studio, 'Chat widget', 'Save chat widget', 'Chat widget settings saved. Live chats pick them up within about a minute.');
  await studio.reload();
  site.snippet = (await studio.getByTestId('chat-widget-snippet').textContent())!;
  // The snippet names no mode: the widget follows the visitor's colour scheme (dark below).
  expect(site.snippet).not.toContain('data-mode');

  const preview = studio.getByTestId('chat-preview');
  const previewLauncher = preview.getByTestId('chat-preview-launcher');
  const previewGreeting = preview.getByTestId('chat-preview-greeting');
  await expect(previewGreeting).toHaveAttribute('open', '');
  await studio.getByTestId('chat-preview-mode-light').click();
  const lightLauncher = await previewLauncher.evaluate(painted);
  await studio.getByTestId('chat-preview-mode-dark').click();
  await expect.poll(() => previewLauncher.evaluate(painted)).not.toEqual(lightLauncher);
  const previewClosed = { launcher: await previewLauncher.evaluate(painted), greeting: await previewGreeting.evaluate(painted) };
  await preview.getByRole('button', { name: 'Chat with Wonka' }).click();
  const previewWelcome = await preview.locator('ds-welcome-card').evaluate(painted);
  expect(previewWelcome.join(' ')).toContain(rgb(topDark));
  expect(previewWelcome.join(' ')).not.toContain(rgb(topLight));

  const context = await browser.newContext({ colorScheme: 'dark' });
  const shop = await context.newPage();
  try {
    await shop.goto(HOST_ORIGIN);
    const embedGreeting = shop.locator('ds-chat-widget-v1 .greet');
    await expect(embedGreeting).toHaveAttribute('open', '');
    const embedClosed = {
      launcher: await shop.locator('ds-chat-widget-v1 .trigger.launcher').evaluate(painted),
      greeting: await embedGreeting.evaluate(painted),
    };
    expect(previewClosed).toEqual(embedClosed);

    await shop.getByRole('button', { name: 'Chat with Wonka' }).click();
    const embedWelcome = panelFrame(shop).locator('ds-welcome-card');
    await expect(embedWelcome).toBeVisible();
    expect(previewWelcome).toEqual(await embedWelcome.evaluate(painted));
  } finally {
    await context.close();
    site.snippet = '';
  }
});

test('the token endpoint: a wrong secret is 401, a non-allow-listed origin is 403', async () => {
  expect((await mint('not-the-secret-0123456789012345678901234567')).status).toBe(401);
  const foreign = await mint(site.secret, 'https://evil.example');
  expect(foreign.status).toBe(403);
  expect(await foreign.json()).toEqual({ error: 'origin_not_allowed' });
  expect((await mint(site.secret)).status).toBe(200);
});

/** The panel's session exchange, called directly (as only the panel, on our origin, may). */
const exchange = (request: APIRequestContext, token: string, { origin = HOST_ORIGIN, from = E2E_PLATFORM_ORIGIN } = {}) =>
  request.post(`${E2E_PLATFORM_ORIGIN}/api/embed/session`, {
    headers: { Origin: from, Authorization: `Bearer ${token}` },
    data: { origin, system: TENANT },
  });

const mintedToken = async () => ((await (await mint(site.secret)).json()) as { token: string }).token;

test('the session endpoint: a token for another origin, a replayed token and a call from another origin are refused', async ({ request }) => {
  expect((await exchange(request, await mintedToken(), { origin: FOREIGN_ORIGIN })).status()).toBe(401);
  const token = await mintedToken();
  expect((await exchange(request, token)).status()).toBe(200);
  expect((await exchange(request, token)).status()).toBe(401); // the jti is spent
  expect((await exchange(request, await mintedToken(), { from: HOST_ORIGIN })).status()).toBe(403);
});

test('panel.html carries the tenant’s frame-ancestors and no-store; a non-allow-listed site gets no panel and no session', async ({ page: shop, request }) => {
  const panel = await request.get(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html?system=${TENANT}`);
  expect(panel.status()).toBe(200);
  expect(panel.headers()['cache-control']).toBe('private, no-store');
  expect(panel.headers()['content-security-policy']).toContain(`frame-ancestors ${HOST_ORIGIN}`);
  expect(panel.headers()['content-security-policy']).toContain("connect-src 'self'");
  for (const system of ['default', 'nobody', "wonka 'self'"]) {
    const other = await request.get(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html?system=${encodeURIComponent(system)}`);
    expect(other.headers()['content-security-policy'], system).toContain("frame-ancestors 'none'");
  }
  const loader = await request.get(`${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js`);
  expect(loader.headers()['cache-control']).toBe('public, max-age=300');
  expect(loader.headers()['access-control-allow-origin']).toBe('*');
  for (const path of ['/embed/v1/%70anel.html', '/embed/v1/Panel.html', '/embed/v1/missing.js', '/embed/v1/..%2Fv1%2Fpanel.html']) {
    expect((await request.get(`${E2E_PLATFORM_ORIGIN}${path}`)).status(), path).toBe(404);
  }

  // In the browser: the frame is blocked, the panel never asks for a session, and the widget gives up.
  await shop.clock.install();
  const sessions: string[] = [];
  shop.on('request', (r) => {
    if (r.url().endsWith('/api/embed/session')) sessions.push(r.url());
  });
  await shop.goto(FOREIGN_ORIGIN);
  await launcher(shop).click();
  await expect(shop.locator('ds-chat-widget-v1 iframe')).toHaveCount(1);
  await shop.clock.runFor(8_000);
  await expect(launcher(shop)).toHaveAttribute('aria-expanded', 'false');
  await expect(shop.locator('ds-chat-widget-v1 iframe')).toHaveCount(0);
  expect(sessions).toEqual([]);
});

test('revoking a key: it mints nothing more, and a token it minted before is refused; the JWKS is public keys only', async ({ page: studio, request }) => {
  const mintedBefore = await mintedToken();
  await studio.goto(`${host(TENANT)}/tenant-ds`);
  await showStep(studio, 'embed');
  const keyId = ((await studio.getByTestId('embed-keys').textContent()) ?? '').match(/key-\d{8}-[0-9a-f]{8}/)![0];
  await studio.getByTestId(`embed-revoke-${keyId}`).click();
  await expect(studio.getByTestId('embed-keys')).toHaveCount(0);
  // The revoked key's row (and its form) is gone: focus moves to the embed settings, not the page body.
  await expect(studio.locator('#embed-settings')).toBeFocused();
  expect((await mint(site.secret)).status).toBe(401);
  // The token carries the id of the key that minted it (`tkid`): revoked with it.
  expect((await exchange(request, mintedBefore)).status()).toBe(401);

  const jwks = await request.get(`${E2E_PLATFORM_ORIGIN}/.well-known/embed-jwks.json`);
  expect(jwks.status()).toBe(200);
  expect(jwks.headers()['access-control-allow-origin']).toBe('*');
  const { keys } = (await jwks.json()) as { keys: Record<string, unknown>[] };
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) {
    expect(Object.keys(key).sort()).toEqual(['alg', 'crv', 'kid', 'kty', 'use', 'x']);
    expect(key).not.toHaveProperty('d');
  }
});
