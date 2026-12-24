/**
 * The Studio's Chat widget tab, end to end on `next start` with a temp store: the tabs, the
 * form with its live preview, saving and resetting, the snippet's data-* attributes, and
 * what must never happen (another tenant's settings changing, unescaped text, unsaved edits
 * reaching the snippet). That the snippet drives the real widget is in embed.spec.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { E2E_PLATFORM_ORIGIN, E2E_STORE_ROOT } from '../playwright.config';
import { host, onboard, publish, servedSettings, showStep, submit, widgetField } from './studio-helpers';

test.describe.configure({ timeout: 90_000 });
test.use({ colorScheme: 'light' });

/** A tenant renders the built-in `default` until its first publish, so its snippet names that. */
const BARE = `<script src="${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js" data-system="default" async></script>`;

const field = widgetField;
const snippet = (page: Page) => page.getByTestId('chat-widget-snippet');
/** The attributes the live chat reads for this page's snippet: the Studio's saved settings, from the settings endpoint. */
const served = async (page: Page) => servedSettings(page, (await snippet(page).textContent()) ?? '');
/** The loader tag once a tenant is published: its snippet names its own id, not `default`. */
const bare = (id: string) => `<script src="${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js" data-system="${id}" async></script>`;
/** Publishes the tenant once (its own design system, from the brand basics), then back on its Chat widget page. */
async function publishTenant(page: Page, id: string) {
  await page.goto(`${host(id)}/tenant-ds`);
  await submit(page, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');
  await publish(page, '1.0.0');
  await openChatTab(page, id);
}
const save = (page: Page) => submit(page, 'Chat widget', 'Save chat widget', 'Chat widget settings saved. Live chats pick them up within about a minute.');

async function openChatTab(page: Page, id: string) {
  await page.goto(`${host(id)}/chat-widget-customisation`);
  await page.waitForFunction(() => customElements.get('ds-chat-panel') !== undefined);
}

test('the chat widget has its own page, Customisation, beside the Studio in the main navigation', async ({ page }) => {
  await onboard(page, 'tyrell', 'Tyrell');
  await page.goto(`${host('tyrell')}/tenant-ds`);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Tenant Design System' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Design System Studio', level: 1 })).toBeVisible();
  await showStep(page, 'start');
  await expect(page.getByRole('heading', { name: 'Start a draft' })).toBeVisible();
  await expect(page.getByRole('form', { name: 'Chat widget' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Studio sections' })).toHaveCount(0);
  await expect(page.getByTestId('embed-customise-link')).toHaveAttribute('href', '/chat-widget-customisation');

  await nav.getByRole('link', { name: 'Chatwidget Customisation' }).click();
  await expect(page).toHaveURL(/\/chat-widget-customisation$/);
  await expect(nav.getByRole('link', { name: 'Chatwidget Customisation' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Tenant Design System' })).not.toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Chat widget Customisation', level: 1 })).toBeVisible();
  await expect(page).toHaveTitle(/^Chat widget Customisation/);
  await expect(page.getByRole('heading', { name: 'Start a draft' })).toHaveCount(0);
  await expect(page.getByRole('form', { name: 'Chat widget' })).toBeVisible();
  await expect(snippet(page)).toHaveText(BARE);

  // The old tab's address still leads there; an unknown tab is the Studio.
  await page.goto(`${host('tyrell')}/tenant-ds?tab=chat`);
  await expect(page).toHaveURL(/\/chat-widget-customisation$/);
  await page.goto(`${host('tyrell')}/tenant-ds?tab=nope`);
  await expect(page.getByRole('heading', { name: 'Design System Studio', level: 1 })).toBeVisible();
});

test('the preview is served hidden and shown only once fitted, so a reload never flashes it at full size', async ({ page }) => {
  await onboard(page, 'fitted-preview', 'Fitted Preview');
  // Sent to the loopback address with the Host header: Node does not resolve *.localhost on every machine.
  const port = new URL(host('fitted-preview')).port;
  const html = await (await page.request.get(`http://127.0.0.1:${port}/chat-widget-customisation`, { headers: { host: `fitted-preview.localhost:${port}` } })).text();
  expect(html).toMatch(/class="[^"]*\binvisible\b[^"]*" data-testid="chat-preview-frame"/);
  await openChatTab(page, 'fitted-preview');
  await expect(page.getByTestId('chat-preview-frame')).toBeVisible();
  await expect(page.getByTestId('chat-preview-zoom')).toHaveText(/^Fit \d+%$/);

  // Only the form scrolls: the page itself does not, and the heading and the preview stay where they are.
  const heading = page.getByRole('heading', { name: 'Chat widget Customisation', level: 1 });
  const frame = page.getByTestId('chat-preview-frame');
  const tops = async () => [await heading.evaluate((el) => el.getBoundingClientRect().top), await frame.evaluate((el) => el.getBoundingClientRect().top)];
  const before = await tops();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  const form = page.getByTestId('chat-widget-scroll');
  expect(await form.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await form.hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => form.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await tops()).toEqual(before);
});

test('an edit that opens the window from the closed widget retires the greeting, as opening it does: the window keeps its full size', async ({ page }) => {
  await onboard(page, 'steady-window', 'Steady Window');
  await openChatTab(page, 'steady-window');
  const preview = page.getByTestId('chat-preview');
  const window = preview.getByTestId('chat-preview-window');
  const greeting = preview.getByTestId('chat-preview-greeting');
  const height = () => window.evaluate((el) => el.getBoundingClientRect().height);
  await (await field(page, 'greetDelay')).fill('0');
  await (await field(page, 'greetHeading')).fill('Hello there');

  // Opened as a visitor would, from the launcher: the window's size.
  await page.getByTestId('chat-preview-replay').click();
  await expect(greeting).toHaveAttribute('open', '');
  await preview.getByTestId('chat-preview-launcher').click();
  await expect(window).toHaveAttribute('data-view', 'welcome');
  await expect(greeting).toHaveCount(0);
  const full = await height();

  // Each edit that opens the window from the closed widget, with the greeting showing.
  for (const edit of [
    async () => (await field(page, 'prechat')).check(),
    async () => (await field(page, 'postchat')).check(),
    async () => (await field(page, 'welcomeHeading')).fill('Hi there'),
  ]) {
    await page.getByTestId('chat-preview-replay').click();
    await expect(greeting).toHaveAttribute('open', '');
    await edit();
    await expect(window).toBeVisible();
    await expect(greeting).toHaveCount(0);
    expect(await height()).toBe(full);
  }
});

test('the preview follows every edit live on a sample page, in light and dark, desktop and mobile, before anything is saved', async ({ page }) => {
  await onboard(page, 'soylent', 'Soylent');
  await openChatTab(page, 'soylent');
  const preview = page.getByTestId('chat-preview');
  const launcher = preview.getByTestId('chat-preview-launcher');
  const window = preview.getByTestId('chat-preview-window');
  await expect(preview.locator('.ds-root')).toHaveAttribute('data-ds-mode', 'light');
  await expect(page.getByTestId('chat-preview-frame')).toHaveAttribute('data-device', 'desktop');
  await expect(window).toHaveCount(0);

  // Closed, as on the old preview: the launcher in the page's corner, its hint beside it and the greeting above it.
  await (await field(page, 'hint')).fill('Need help?');
  await (await field(page, 'hintTrigger')).selectOption('always');
  await (await field(page, 'hintTone')).selectOption('brand');
  await expect(launcher.getByText('Need help?')).toBeVisible();
  await expect(launcher).toHaveAttribute('hint-tone', 'brand');
  // While its fields are edited and it has no copy, the greeting shows with sample copy (and says so).
  await (await field(page, 'greetInput')).check();
  const greeting = preview.getByTestId('chat-preview-greeting');
  await expect(greeting).toHaveAttribute('data-sample');
  await expect(page.getByTestId('chat-preview-note')).toContainText('Sample copy');
  await expect(greeting.getByRole('textbox')).toBeVisible();
  await (await field(page, 'greetHeading')).fill('Hello there');
  await (await field(page, 'greet')).fill('We are online.');
  await expect(greeting.getByText('Hello there')).toBeVisible();
  await expect(greeting).not.toHaveAttribute('data-sample');
  // Typing on in a greeting field keeps the visit: the launcher is not drawn again per keystroke.
  await launcher.evaluate((el) => el.setAttribute('data-e2e-mark', ''));
  await (await field(page, 'greet')).pressSequentially(' Ask away');
  await expect(greeting.getByText('We are online. Ask away')).toBeVisible();
  await expect(launcher).toHaveAttribute('data-e2e-mark', '');
  await expect(page.getByTestId('chat-preview-note')).toHaveCount(0);
  // The launcher's own options (Floating Bubble Button).
  await (await field(page, 'launcherSize')).selectOption('lg');
  await (await field(page, 'launcherShape')).selectOption('square');
  await (await field(page, 'launcherRing')).selectOption('always');
  await (await field(page, 'launcherAttention')).selectOption('bounce');
  await (await field(page, 'launcherHideOnOpen')).check();
  await expect(launcher).toHaveAttribute('size', 'lg');
  await expect(launcher).toHaveAttribute('shape', 'square');
  await expect(launcher).toHaveAttribute('ring', 'always');
  await expect(launcher).toHaveAttribute('hide-on-open', '');
  expect(await launcher.evaluate((el) => (el as unknown as { attention: string }).attention)).toBe('bounce');
  await expect(window).toHaveCount(0);

  // As a visitor: the launcher opens the chat on the welcome card; the greeting and the hint retire, as in the embed.
  await launcher.click();
  await expect(window).toHaveAttribute('data-view', 'welcome');
  await expect(greeting).toHaveCount(0);
  await expect(launcher).toBeHidden(); // hide-on-open
  expect(await launcher.evaluate((el) => (el as unknown as { hint: string }).hint)).toBe('');
  // Editing a welcome field keeps the welcome card on screen.
  await (await field(page, 'welcomeHeading')).fill('Welcome to Soylent');
  await (await field(page, 'welcomeLayout')).selectOption('boxed');
  await expect(preview.locator('ds-welcome-card').getByText('Welcome to Soylent')).toBeVisible();
  await expect(preview.locator('ds-welcome-card')).toHaveAttribute('layout', 'boxed');
  // Its close button closes the chat; without hide-on-open the launcher stays visible.
  await preview.locator('ds-welcome-card').getByRole('button', { name: 'Close chat' }).click();
  await expect(window).toHaveCount(0);
  await (await field(page, 'launcherHideOnOpen')).uncheck();
  await launcher.click();
  await expect(launcher).toBeVisible();
  await expect(launcher).toHaveAttribute('open', '');

  // The start button goes to the conversation: the agent's first message and the suggested replies; a message can be sent.
  await preview.getByRole('button', { name: 'Send us a message' }).click();
  await expect(window).toHaveAttribute('data-view', 'chat');
  await expect(preview.locator('ds-message-bubble').first()).toContainText('Hi! How can we help you today?');
  await preview.getByRole('button', { name: 'Track my order' }).click();
  await expect(preview.locator('ds-message-bubble[sender="own"]')).toContainText('Track my order');
  await expect(preview.locator('ds-quick-replies')).toHaveCount(0);
  await preview.getByRole('textbox', { name: 'Message' }).fill('Where is my order?');
  await preview.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(preview.locator('ds-message-bubble[sender="own"]').last()).toContainText('Where is my order?');

  // Editing the conversation's settings updates it in place.
  await (await field(page, 'brand')).fill('Soylent');
  await (await field(page, 'agentName')).fill('Sol');
  await (await field(page, 'presence')).selectOption('online');
  await (await field(page, 'consent')).fill('We keep chats for 30 days.');
  await (await field(page, 'placeholder')).fill('Ask Soylent');
  await (await field(page, 'emoji')).uncheck();
  await (await field(page, 'poweredBy')).fill('Soylent');
  const composer = preview.locator('ds-chat-composer');
  const conversation = async () => {
    await expect(preview.locator('ds-chat-header').getByText('Soylent', { exact: true })).toBeVisible();
    await expect(preview.locator('ds-chat-header')).toContainText('Sol · Online');
    await expect(preview.locator('ds-consent-banner')).toContainText('We keep chats for 30 days.');
    await expect(preview.locator('ds-chat-composer textarea')).toHaveAttribute('placeholder', 'Ask Soylent');
    await expect.poll(() => composer.evaluate((el) => ({ emoji: (el as unknown as { emoji: boolean }).emoji, attachments: (el as unknown as { attachments: boolean }).attachments }))).toEqual({ emoji: false, attachments: true });
    await expect(preview.locator('ds-chat-footer')).toContainText('Powered by Soylent');
  };
  await conversation();
  await expect(preview.locator('ds-message-bubble[sender="own"]').last()).toContainText('Where is my order?');

  // The options menu ends the chat after its confirmation; the ended chat offers a new one.
  await preview.getByRole('button', { name: 'Chat options' }).click();
  await preview.getByRole('menuitem', { name: 'End chat' }).click();
  const dialog = page.getByRole('dialog', { name: 'End chat' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'End chat' }).click();
  await expect(window).toHaveAttribute('data-view', 'closed');
  await preview.getByRole('button', { name: 'Start a new chat' }).click();
  await expect(window).toHaveAttribute('data-view', 'welcome');
  await preview.getByRole('button', { name: 'Send us a message' }).click();

  // Dark, then the mobile width: the same widget, in the design system's dark mode and in a narrow frame.
  await page.getByTestId('chat-preview-mode-dark').click();
  await expect(preview.locator('.ds-root')).toHaveAttribute('data-ds-mode', 'dark');
  await conversation();
  await page.getByTestId('chat-preview-device-mobile').click();
  await expect(page.getByTestId('chat-preview-frame')).toHaveAttribute('data-device', 'mobile');
  const frameWidth = async () => (await page.getByTestId('chat-preview-frame').boundingBox())!.width;
  const mobileWidth = await frameWidth();
  await conversation();
  // A phone, as the embed on one: the window fills the screen, the trigger is under it, and there is no expand.
  const dock = page.getByTestId('chat-preview-dock');
  await expect(dock).toHaveAttribute('data-compact', '');
  const screen = (await page.locator('.chat-phone').boundingBox())!;
  const phoneWindow = (await window.boundingBox())!;
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(phoneWindow[key]).toBeCloseTo(screen[key], 0);
  await expect(preview.getByRole('button', { name: 'Expand chat' })).toHaveCount(0);
  await expect(page.getByTestId('chat-preview-launcher')).toBeHidden();
  // Scaled as one, with no widget enlargement inside it.
  expect(await dock.evaluate((el) => getComputedStyle(el).zoom)).toBe('1');
  await page.getByTestId('chat-preview-device-desktop').click();
  await expect(dock).not.toHaveAttribute('data-compact');
  await expect(preview.getByRole('button', { name: 'Expand chat' })).toBeVisible();
  expect(await frameWidth()).toBeGreaterThan(mobileWidth);

  // Escape closes the chat, as in the embed.
  await preview.getByRole('textbox', { name: 'Message' }).press('Escape');
  await expect(window).toHaveCount(0);

  // Zoom: Fit by default, the whole preview in the window's height (scaled as one, below 100 %).
  const zoomButton = page.getByTestId('chat-preview-zoom');
  const frame = page.getByTestId('chat-preview-frame');
  const frameZoom = () => frame.evaluate((el) => Number(getComputedStyle(el).zoom));
  await expect(zoomButton).toHaveText(/^Fit \d+%$/);
  await expect(zoomButton).toHaveAttribute('aria-pressed', 'true');
  const fit = await frameZoom();
  expect(fit).toBeGreaterThan(0.4);
  expect(fit).toBeLessThan(1);
  const bottom = await frame.evaluate((el) => el.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(page.viewportSize()!.height);
  await expect(zoomButton).toHaveText(`Fit ${Math.round(fit * 100)}%`);
  // The widget is drawn at 75 % at least, larger than a page scaled below that.
  const dockZoom = () => page.getByTestId('chat-preview-dock').evaluate((el) => Number(getComputedStyle(el).zoom));
  if (fit < 0.75) expect(fit * (await dockZoom())).toBeCloseTo(0.75, 1);
  else expect(await dockZoom()).toBe(1);
  // The demo page is drawn as large as the widget.
  expect(await page.getByTestId('chat-preview-frame').getByText('Your website').evaluate((el) => Number(getComputedStyle(el.parentElement!.parentElement!).zoom))).toBe(await dockZoom());
  // A shorter window fits a smaller preview.
  await page.setViewportSize({ width: 1280, height: 700 });
  await expect.poll(frameZoom).toBeLessThan(fit);
  expect((await frameZoom()) * (await dockZoom())).toBeCloseTo(0.75, 1);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(frameZoom).toBe(fit);
  // The steps go on from the fitted size; the middle button fits again.
  await page.getByTestId('chat-preview-zoom-in').click();
  await expect(zoomButton).toHaveAttribute('aria-pressed', 'false');
  const zoomIn = page.getByTestId('chat-preview-zoom-in');
  for (let i = 0; i < 6 && (await zoomIn.isEnabled()); i++) await zoomIn.click();
  await expect(zoomButton).toHaveText('150%');
  await expect(page.getByTestId('chat-preview-zoom-in')).toBeDisabled();
  await expect.poll(frameZoom).toBe(1.5);
  await page.getByTestId('chat-preview-zoom-out').click();
  await page.getByTestId('chat-preview-zoom-out').click();
  await expect(zoomButton).toHaveText('110%');
  await zoomButton.click();
  await expect(zoomButton).toHaveText(`Fit ${Math.round(fit * 100)}%`);

  // A number left empty takes its default, which the field shows and says.
  const delay = await field(page, 'greetDelay');
  await expect(delay).toHaveAttribute('placeholder', '2');
  await expect(delay).toHaveAccessibleDescription(/Empty: 2/);
  // So does a copy field: an empty brand is the widget's "Chat".
  await expect(page.getByTestId('chat-widget-brand')).toHaveAttribute('placeholder', 'Chat');

  // Replay: a new visit, the hint back and the greeting after its delay.
  await delay.fill('0');
  await page.getByTestId('chat-preview-replay').click();
  await expect(window).toHaveCount(0);
  await expect(launcher.getByText('Need help?')).toBeVisible();
  await expect(greeting.getByText('Hello there')).toBeVisible();
  // The greeting's field opens the conversation with the visitor's first message.
  await greeting.getByRole('textbox').fill('Do you ship abroad?');
  await greeting.getByRole('textbox').press('Enter');
  await expect(window).toHaveAttribute('data-view', 'chat');
  await expect(preview.locator('ds-message-bubble[sender="own"]')).toContainText('Do you ship abroad?');

  // With the welcome screen off, opening shows the conversation.
  await (await field(page, 'welcome')).uncheck();
  await page.getByTestId('chat-preview-replay').click();
  await launcher.click();
  await expect(preview.locator('ds-welcome-card')).toHaveCount(0);
  await expect(window).toHaveAttribute('data-view', 'chat');

  // The chat bar and the chat card take the launcher's place; the card shows no greeting. The corner moves the dock.
  await (await field(page, 'trigger')).selectOption('chatbar');
  await expect(window).toHaveCount(0);
  await (await field(page, 'chatbarText')).fill('Talk to Soylent');
  await (await field(page, 'chatbarShape')).selectOption('pill');
  const chatbar = preview.getByTestId('chat-preview-chatbar');
  await expect(chatbar).toHaveAttribute('layout', 'bar');
  await expect(chatbar).toHaveAttribute('shape', 'pill');
  await expect(chatbar.getByText('Talk to Soylent')).toBeVisible();
  await expect(launcher).toHaveCount(0);
  await chatbar.getByRole('button', { name: /Talk to Soylent/ }).click();
  await expect(window).toBeVisible();
  await (await field(page, 'trigger')).selectOption('chatcard');
  await (await field(page, 'chatbarCardText')).fill('We reply in minutes.');
  await (await field(page, 'chatbarCta')).fill('Ask us');
  await expect(chatbar).toHaveAttribute('layout', 'card');
  await expect(chatbar.getByText('We reply in minutes.')).toBeVisible();
  await expect(greeting).toHaveCount(0);
  await (await field(page, 'greetHeading')).fill('Hello again');
  await expect(page.getByTestId('chat-preview-note')).toContainText('not shown with the chat card');
  await expect(greeting).toHaveCount(0);
  await (await field(page, 'corner')).selectOption('top-start');
  await expect(preview.getByTestId('chat-preview-dock')).toHaveAttribute('data-corner', 'top-start');
  await (await field(page, 'corner')).selectOption('end');
  await (await field(page, 'trigger')).selectOption('launcher');
  await (await field(page, 'launcherIcon')).fill('help-circle');
  await expect.poll(() => launcher.evaluate((el) => (el as unknown as { icon: string }).icon)).toBe('help-circle');

  // An invalid field keeps the last valid preview and says so.
  await (await field(page, 'hintTone')).evaluate((el: HTMLSelectElement) => {
    el.add(new Option('loud', 'loud'));
  });
  await (await field(page, 'hintTone')).selectOption('loud');
  await expect(page.getByTestId('chat-preview-stale')).toBeVisible();
  await expect(launcher).toHaveAttribute('hint-tone', 'brand');

  // None of it was saved.
  await expect(snippet(page)).toHaveText(BARE);
});

test('the preview shows the images, the unread badge, the team, the quick replies and the chat backend’s features, and the snippet carries them', async ({ page }) => {
  await onboard(page, 'pendant', 'Pendant');
  // The tenant's pictures, served by the test (no network).
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';
  await page.route('https://images.example/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
  await openChatTab(page, 'pendant');
  const preview = page.getByTestId('chat-preview');
  const launcher = preview.getByTestId('chat-preview-launcher');
  const window = preview.getByTestId('chat-preview-window');
  const note = page.getByTestId('chat-preview-note');

  // The launcher's own image, filling it; a badge field shows a sample count on the closed launcher.
  await (await field(page, 'launcherImage')).fill('https://images.example/logo.svg');
  await (await field(page, 'launcherIconFill')).check();
  await expect(launcher.locator('img[slot="icon"]')).toHaveAttribute('src', 'https://images.example/logo.svg');
  await expect(launcher).toHaveAttribute('icon-fill', '');
  await (await field(page, 'badgeTone')).selectOption('brand');
  await (await field(page, 'badgePlacement')).selectOption('bottom-start');
  await expect(note).toContainText('Sample count');
  await expect(launcher).toHaveAttribute('badge-placement', 'bottom-start');
  expect(await launcher.evaluate((el) => (el as unknown as { unread: number; badgeTone: string }).unread)).toBe(2);

  // The welcome card's logo image and team avatars.
  await (await field(page, 'welcomeLogo')).fill('https://images.example/brand.svg');
  await (await field(page, 'welcomeTeam')).fill('Sarah Chen | Omar Haddad');
  await (await field(page, 'welcomeTeamPhotos')).fill('https://images.example/sarah.svg');
  await expect(window).toHaveAttribute('data-view', 'welcome');
  const card = preview.locator('ds-welcome-card');
  await expect(card.locator('img[slot="logo"]')).toHaveAttribute('src', 'https://images.example/brand.svg');
  expect(await card.evaluate((el) => (el as unknown as { avatars: unknown[] }).avatars)).toEqual([{ name: 'Sarah Chen', src: 'https://images.example/sarah.svg' }, { name: 'Omar Haddad' }]);

  // The quick replies change in the conversation as they are typed.
  await (await field(page, 'quickReplies')).fill('Pricing | Talk to sales');
  await expect(window).toHaveAttribute('data-view', 'chat');
  await expect(preview.getByRole('button', { name: 'Talk to sales' })).toBeVisible();
  // The pre-chat form (the backend's feature: the preview says so), then the conversation.
  await (await field(page, 'prechat')).check();
  await expect(window).toHaveAttribute('data-view', 'prechat');
  await expect(note).toContainText('Needs the chat backend');
  await preview.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await preview.getByRole('textbox', { name: 'Email' }).fill('ada@example.com');
  await preview.getByRole('button', { name: 'Start chat' }).click();
  await expect(window).toHaveAttribute('data-view', 'chat');
  await expect(preview.getByRole('button', { name: 'Talk to sales' })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Track my order' })).toHaveCount(0);

  // Typing dots after the visitor's message, delivery ticks on it, and a call action that says it needs the backend.
  await (await field(page, 'typingIndicator')).check();
  await (await field(page, 'deliveryTicks')).check();
  await (await field(page, 'voiceCall')).check();
  await preview.getByRole('button', { name: 'Pricing' }).click();
  await expect(preview.locator('ds-message-bubble[sender="own"]')).toHaveAttribute('delivery', 'sent');
  await expect(preview.locator('ds-typing-indicator')).toBeVisible();
  await preview.getByRole('button', { name: 'Voice call' }).click();
  await expect(preview.locator('ds-message-bubble[sender="system"]').last()).toContainText('calls need the chat backend');

  // The post-chat form after the chat ends; sending it thanks the visitor.
  await (await field(page, 'postchat')).check();
  await expect(window).toHaveAttribute('data-view', 'postchat');
  await preview.getByRole('combobox', { name: 'Rating' }).selectOption('Good');
  await preview.getByRole('button', { name: 'Send feedback' }).click();
  await expect(window).toHaveAttribute('data-view', 'closed');
  await expect(preview.locator('ds-chat-status')).toContainText('Thanks for your feedback.');

  // Saved, the snippet carries them.
  await save(page);
  await publishTenant(page, 'pendant');
  expect(await served(page)).toContain('data-launcher-image="https://images.example/logo.svg"');
  for (const attribute of ['data-launcher-icon-fill="true"', 'data-badge-tone="brand"', 'data-welcome-team="Sarah Chen|Omar Haddad"', 'data-quick-replies="Pricing|Talk to sales"', 'data-prechat="true"', 'data-voice-call="true"', 'data-postchat="true"']) {
    expect(await served(page)).toContain(attribute);
  }
});

test('the old customisation form\'s settings are in their old places, and nothing else: no tokens, nothing disabled', async ({ page }) => {
  await onboard(page, 'oldform', 'Old Form');
  await openChatTab(page, 'oldform');

  // The old form's tabs that hold settings, in order, as a keyboard-operable tab list (Messages, Quick Share and
  // Notifications need the chat backend: not shown).
  const tabs = page.getByRole('tablist', { name: 'Customisation' }).getByRole('tab');
  await expect(tabs).toHaveText(['Appearance', 'Layout', 'Features', 'Forms', 'Code Snippet']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Layout' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Layout' })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Layout' })).toBeVisible();
  await expect(page.getByTestId('chat-widget-panel-appearance')).toBeHidden();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Code Snippet' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Appearance' })).toHaveAttribute('aria-selected', 'true');

  // The Appearance accordions, in the old order; one open at a time.
  const appearance = page.getByTestId('chat-widget-panel-appearance');
  await expect(appearance.locator('summary')).toHaveText([
    'Global Brand & Theme Controls',
    'Floating Greet Card Details',
    'Floating Bubble Button',
    'Chatbar Trigger Details',
    'Chat Window Details',
    'Welcome Dashboard Details',
  ]);
  await appearance.getByText('Chat Window Details').click();
  await expect(page.getByTestId('chat-widget-accordion-chat-window-details')).toHaveAttribute('open', '');
  await expect(page.getByTestId('chat-widget-accordion-global-brand-and-theme-controls')).not.toHaveAttribute('open', '');
  const chatWindow = page.getByTestId('chat-widget-accordion-chat-window-details');
  // The sections that hold settings, in the old order (Chat Body, the message bubbles and Widget Frame & Shadow are
  // design-system looks; Header and Agent Avatar hold only what needs the chat backend or is not carried over).
  await expect(chatWindow.locator('section h5')).toHaveText(['General Settings', 'Message Input', 'Input Action Buttons', 'Footer', 'Extras', 'End Chat Confirmation']);

  // Looks the design system's tokens control are not in the form for now (they are edited on the Design system tab):
  // no token rows, and a row with a setting keeps only the setting (Placeholder & Border Color: the placeholder).
  await expect(page.getByTestId('chat-widget-token')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'edit it on the Design system tab' })).toHaveCount(0);
  await expect(chatWindow.getByText('Placeholder & Border Color')).toBeVisible();
  await expect(chatWindow.getByTestId('chat-widget-placeholder')).toBeEnabled();
  await appearance.getByText('Global Brand & Theme Controls').click();
  await expect(page.getByTestId('chat-widget-accordion-global-brand-and-theme-controls').getByText('Widget Accent Color')).toHaveCount(0);

  // What the platform cannot do yet, or does not carry over, is not in the form: no disabled control, no badge, and
  // every row holds a setting.
  await page.getByRole('tab', { name: 'Features' }).click();
  const features = page.getByTestId('chat-widget-panel-features');
  await expect(features.getByRole('checkbox', { name: 'Enable voice call for Agents', exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Offline message' })).toHaveCount(0);
  await expect(page.getByTestId('chat-widget-panel-notifications')).toHaveCount(0);
  await expect(page.getByTestId('chat-widget-badge')).toHaveCount(0);
  await expect(page.getByRole('form', { name: 'Chat widget' }).locator('input:disabled, select:disabled, textarea:disabled')).toHaveCount(0);
  for (const row of await page.getByTestId('chat-widget-row').all()) await expect(row.locator('[name]').first()).toBeAttached();
  // The switches of the backend's features are settings already (carried in the snippet), as is the visitor's End chat.
  await expect(features.getByTestId('chat-widget-voiceCall')).toBeEnabled();
  await expect(features.getByTestId('chat-widget-endChat')).toBeEnabled();

  // The Code Snippet tab holds the snippet.
  await page.getByRole('tab', { name: 'Code Snippet' }).click();
  await expect(snippet(page)).toBeVisible();
  await expect(snippet(page)).toHaveText(BARE);
});

test('saving: the snippets carry the changed settings only, and the form shows them after a reload', async ({ page }) => {
  await onboard(page, 'vandelay', 'Vandelay');
  await openChatTab(page, 'vandelay');

  // Every field left at its default: nothing but data-system.
  await save(page);
  await page.reload();
  await expect(snippet(page)).toHaveText(BARE);

  await (await field(page, 'brand')).fill('Vandelay Industries');
  await (await field(page, 'hint')).fill('Import or export?');
  await (await field(page, 'greet')).fill('Latex salesmen standing by.');
  await (await field(page, 'presence')).selectOption('away');
  await (await field(page, 'attachments')).uncheck();
  await (await field(page, 'greetInput')).check();
  await save(page);

  await page.reload();
  const expected = [
    'data-hint="Import or export?"',
    'data-greet="Latex salesmen standing by."',
    'data-greet-input="true"',
    'data-brand="Vandelay Industries"',
    'data-presence="away"',
    'data-attachments="false"',
  ];
  await publishTenant(page, 'vandelay');
  for (const attribute of expected) expect(await served(page)).toContain(attribute);
  // Defaults stay out of the settings the live chat reads.
  for (const absent of ['data-agent-name', 'data-hint-tone', 'data-greet-delay', 'data-emoji', 'data-welcome-layout']) expect(await served(page)).not.toContain(absent);
  // The snippet is the bare tag: its only attribute is data-system, the settings are fetched.
  expect((await snippet(page).textContent())!.match(/data-/g)).toHaveLength(1);

  // The Embed card on the design tab shows the same snippet.
  const text = await snippet(page).textContent();
  await page.goto(`${host('vandelay')}/tenant-ds`);
  await expect(page.getByTestId('embed-snippet')).toHaveText(text!);

  // The form shows the saved values.
  await openChatTab(page, 'vandelay');
  await expect(await field(page, 'brand')).toHaveValue('Vandelay Industries');
  await expect(await field(page, 'presence')).toHaveValue('away');
  await expect(await field(page, 'attachments')).not.toBeChecked();
  await expect(await field(page, 'greetInput')).toBeChecked();

  // One setting set back to its default leaves the snippet.
  await (await field(page, 'presence')).selectOption('none');
  await save(page);
  await page.reload();
  expect(await served(page)).not.toContain('data-presence');
  expect(await served(page)).toContain('data-brand="Vandelay Industries"');
});

test('the welcome card: a gradient or solid background, in the design system’s colours or custom ones per mode, checked for contrast', async ({ page }) => {
  await onboard(page, 'honeydukes', 'Honeydukes');
  await openChatTab(page, 'honeydukes');
  const preview = page.getByTestId('chat-preview');
  const card = preview.locator('ds-welcome-card');
  const background = () => card.evaluate((el) => getComputedStyle(el.shadowRoot!.querySelector('.card')!).backgroundImage);
  const fill = () => card.evaluate((el) => getComputedStyle(el.shadowRoot!.querySelector('.card')!).backgroundColor);
  const contrast = page.getByTestId('chat-widget-contrast');

  // The design system's colours by default: the colour fields are hidden, and so is the contrast note.
  await (await field(page, 'welcomeFill')).selectOption('gradient');
  await expect(card).toHaveAttribute('fill', 'gradient');
  expect(await background()).toMatch(/^linear-gradient/);
  await expect(page.getByTestId('chat-widget-welcomeTop')).toBeHidden();
  await expect(contrast).toHaveCount(0);

  // Custom: the fields appear; the preview takes the light colours, then the dark ones.
  await (await field(page, 'welcomeColors')).selectOption('custom');
  await expect(contrast).toContainText('Choose a top colour');
  await (await field(page, 'welcomeTop')).fill('#0b4f8a');
  await (await field(page, 'welcomeBottom')).fill('#1d4ed8');
  await (await field(page, 'welcomeTopDark')).fill('#1e293b');
  await expect(page.getByTestId('chat-widget-welcomeTop-picker')).toHaveValue('#0b4f8a');
  await expect(card).toHaveAttribute('fill', 'gradient');
  await expect.poll(background).toContain('rgb(11, 79, 138)');
  expect(await background()).toContain('rgb(29, 78, 216)');
  await expect(contrast.locator('li')).toHaveCount(4);
  await expect(contrast.locator('li[data-ok="false"]')).toHaveCount(0);
  await page.getByTestId('chat-preview-mode-dark').click();
  await expect.poll(background).toContain('rgb(30, 41, 59)');
  expect(await background()).not.toContain('rgb(11, 79, 138)');
  await page.getByTestId('chat-preview-mode-light').click();

  // Solid: one plain colour, the top.
  await (await field(page, 'welcomeFill')).selectOption('solid');
  await expect(card).toHaveAttribute('fill', 'solid');
  await expect.poll(background).toBe('none');
  expect(await fill()).toBe('rgb(11, 79, 138)');
  await expect(contrast.locator('li')).toHaveCount(2);
  await (await field(page, 'welcomeFill')).selectOption('gradient');

  // Saved, the snippet carries them, and a reload shows them again.
  await save(page);
  await publishTenant(page, 'honeydukes');
  for (const attribute of ['data-welcome-colors="custom"', 'data-welcome-top="#0b4f8a"', 'data-welcome-bottom="#1d4ed8"', 'data-welcome-top-dark="#1e293b"']) {
    expect(await served(page)).toContain(attribute);
  }
  expect(await served(page)).not.toContain('data-welcome-fill');
  await page.reload();
  await expect(await field(page, 'welcomeTop')).toHaveValue('#0b4f8a');

  // A colour the text is not readable on: flagged live, and saving is refused with nothing changed.
  await (await field(page, 'welcomeBottom')).fill('#7ed0ff');
  await expect(contrast.locator('li[data-ok="false"]')).toHaveCount(1); // the light bottom (dark has its own top, so its bottom follows that)
  const form = page.getByRole('form', { name: 'Chat widget' });
  await form.getByRole('button', { name: 'Save chat widget' }).click();
  await expect(form.getByRole('status')).toContainText('not readable on the light bottom colour #7ed0ff');
  // No field is invalid: the status itself takes the focus, so the reason is read out.
  await expect(form.getByRole('status')).toBeFocused();
  await page.reload();
  expect(await served(page)).toContain('data-welcome-bottom="#1d4ed8"');

  // Back to the design system's colours: the custom ones are kept (hidden) but no longer apply.
  await (await field(page, 'welcomeColors')).selectOption('system');
  await expect(page.getByTestId('chat-widget-welcomeTop')).toBeHidden();
  await expect.poll(background).not.toContain('rgb(11, 79, 138)');
  await expect(page.getByTestId('chat-widget-preset-system')).toHaveAttribute('aria-pressed', 'true');

  // A preset in one click: custom colours, all four filled, readable, and saved as they are.
  await page.getByTestId('chat-widget-preset-emerald').click();
  await expect(page.getByTestId('chat-widget-preset-emerald')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('chat-widget-preset-system')).toHaveAttribute('aria-pressed', 'false');
  await expect(await field(page, 'welcomeColors')).toHaveValue('custom');
  await expect(await field(page, 'welcomeTop')).toHaveValue('#064e3b');
  await expect(await field(page, 'welcomeBottomDark')).toHaveValue('#047857');
  await expect(contrast.locator('li[data-ok="false"]')).toHaveCount(0);
  await expect.poll(background).toContain('rgb(6, 78, 59)');
  // Editing a colour afterwards makes it custom: the preset is no longer pressed.
  await (await field(page, 'welcomeBottom')).fill('#065f46');
  await expect(page.getByTestId('chat-widget-preset-emerald')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('chat-widget-preset-emerald').click();
  await save(page);
  expect(await served(page)).toContain('data-welcome-top="#064e3b"');
});

test('an invalid value is a field error, and nothing is saved', async ({ page }) => {
  await onboard(page, 'gringotts', 'Gringotts');
  await openChatTab(page, 'gringotts');
  await (await field(page, 'brand')).fill('Gringotts');
  await save(page);

  await (await field(page, 'brand')).fill('Gringotts Bank');
  await (await field(page, 'poweredByLink')).fill('http://gringotts.example');
  const form = page.getByRole('form', { name: 'Chat widget' });
  await form.getByRole('button', { name: 'Save chat widget' }).click();
  await expect(form.getByRole('status')).toHaveText('Check the highlighted fields.');
  await expect(await field(page, 'poweredByLink')).toHaveAttribute('aria-invalid', 'true');
  await expect(await field(page, 'poweredByLink')).toBeFocused();
  await expect(form).toContainText('https only, except localhost');

  // An invalid field out of view, in a closed accordion of another tab, is shown and focused.
  await (await field(page, 'poweredByLink')).fill('');
  const image = await field(page, 'launcherImage');
  await image.fill('http://gringotts.example/logo.png');
  await image.evaluate((el) => {
    el.closest('details')!.open = false;
  });
  await page.getByTestId('chat-widget-tab-snippet').click();
  await expect(image).toBeHidden();
  await form.getByRole('button', { name: 'Save chat widget' }).click();
  await expect(form.getByTestId('form-status')).toHaveText('Check the highlighted fields.');
  await expect(image).toBeVisible();
  await expect(image).toBeFocused();
  await expect(page.getByTestId('chat-widget-tab-appearance')).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await publishTenant(page, 'gringotts');
  expect(await served(page)).toContain('data-brand="Gringotts"');
  expect(await served(page)).not.toContain('Gringotts Bank');
  expect(await served(page)).not.toContain('data-powered-by-link');
});

test('reset clears the widget only: the origins, the secrets and the design system stay', async ({ page }) => {
  await onboard(page, 'nakatomi', 'Nakatomi');
  await page.goto(`${host('nakatomi')}/tenant-ds`);
  await submit(page, 'Start from a template', 'Use template', 'Draft created from the template.');
  await showStep(page, 'embed');
  const allow = page.getByRole('form', { name: 'Allow an origin' });
  await allow.getByLabel('Origin').fill('https://plaza.example.com');
  await allow.getByRole('button', { name: 'Allow origin' }).click();
  await expect(allow.getByRole('status')).toHaveText('https://plaza.example.com can now embed the chat.');
  await page.getByTestId('embed-issue-key').click();
  await expect(page.getByTestId('embed-secret')).toBeVisible();
  await page.reload();
  const keysBefore = await page.getByTestId('embed-keys').textContent();

  await openChatTab(page, 'nakatomi');
  await (await field(page, 'brand')).fill('Nakatomi');
  await (await field(page, 'hint')).fill('Yippee');
  await save(page);
  await page.reload();
  await publishTenant(page, 'nakatomi');
  expect(await served(page)).toContain('data-brand="Nakatomi"');

  await page.getByTestId('chat-widget-reset-confirm').check();
  await submit(page, 'Reset to defaults', 'Reset to defaults', 'Chat widget settings are back to the defaults. Live chats pick them up within about a minute.');
  await expect(await field(page, 'brand')).toHaveValue('Chat');
  await expect(await field(page, 'hint')).toHaveValue('');
  await page.reload();
  await expect(snippet(page)).toHaveText(bare('nakatomi'));
  await expect(await field(page, 'brand')).toHaveValue('Chat');

  await page.goto(`${host('nakatomi')}/tenant-ds`);
  await expect(page.getByTestId('embed-origins')).toContainText('https://plaza.example.com');
  await expect(page.getByTestId('embed-keys')).toHaveText(keysBefore!);
  await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
  await expect(page.getByTestId('embed-snippet')).toHaveText(bare('nakatomi'));
});

test('after a reset, the next save shows what was saved, not the defaults (no reload in between)', async ({ page }) => {
  await onboard(page, 'weyland', 'Weyland');
  await openChatTab(page, 'weyland');
  await (await field(page, 'brand')).fill('Weyland');
  await save(page);
  await page.getByTestId('chat-widget-reset-confirm').check();
  await submit(page, 'Reset to defaults', 'Reset to defaults', 'Chat widget settings are back to the defaults. Live chats pick them up within about a minute.');
  await expect(await field(page, 'brand')).toHaveValue('Chat');

  await (await field(page, 'brand')).fill('Weyland-Yutani');
  await save(page);
  // The saved settings have arrived (the snippet is rendered from them) ...
  await publishTenant(page, 'weyland');
  expect(await served(page)).toContain('data-brand="Weyland-Yutani"');
  // ... and an edit after that (React runs the effects of that render first) finds the field as saved.
  await (await field(page, 'hint')).fill('Building better worlds');
  await expect(await field(page, 'brand')).toHaveValue('Weyland-Yutani');
});

test('a saved value no longer valid is named on the page, and every other saved setting is kept', async ({ page }) => {
  await onboard(page, 'rosen', 'Rosen');
  await openChatTab(page, 'rosen');
  await (await field(page, 'brand')).fill('Rosen');
  await (await field(page, 'hint')).fill('Ask about replicants');
  await save(page);
  await expect(page.getByTestId('chat-widget-dropped')).toHaveCount(0);

  // A later release no longer has this launcher shape (or the file was edited by hand).
  const file = join(dirname(E2E_STORE_ROOT), 'studio', 'embed', 'rosen.json');
  const settings = JSON.parse(readFileSync(file, 'utf8')) as { widget: { launcher: Record<string, unknown> } };
  settings.widget.launcher.shape = 'hexagon';
  writeFileSync(file, JSON.stringify(settings));

  await page.reload();
  await expect(page.getByTestId('chat-widget-dropped')).toContainText('data-launcher-shape');
  await expect(await field(page, 'brand')).toHaveValue('Rosen');
  await expect(await field(page, 'hint')).toHaveValue('Ask about replicants');
  await expect(await field(page, 'launcherShape')).toHaveValue('circle');
});

test('a snippet is copied with the copy button in its corner, and the button says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await onboard(page, 'copier', 'Copier');
  await openChatTab(page, 'copier');
  await page.getByTestId('chat-widget-tab-snippet').click();
  const copy = page.getByTestId('chat-widget-snippet-copy');
  await expect(copy).toHaveAccessibleName('Copy: the snippet');
  await copy.click();
  await expect(copy).toHaveAccessibleName('Copied: the snippet');
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await snippet(page).textContent());
  // Back to Copy after a moment.
  await expect(copy).toHaveAccessibleName('Copy: the snippet', { timeout: 5000 });
});

test('text that looks like markup never reaches the snippet, and nothing runs', async ({ page }) => {
  await onboard(page, 'initrode', 'Initrode');
  await openChatTab(page, 'initrode');
  const hostile = {
    brand: '"><script>window.__xss=1</script>',
    consent: "a & b ' onload='window.__xss=2' </pre><img src=x onerror=window.__xss=3>",
    greet: '<img src=x onerror="window.__xss=4">',
    hint: '" data-system="evil',
  };
  for (const [key, value] of Object.entries(hostile)) await (await field(page, key)).fill(value);
  await save(page);
  await page.reload();
  await page.goto(`${host('initrode')}/tenant-ds`);
  await openChatTab(page, 'initrode');

  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await expect(page.locator('img[src=x]')).toHaveCount(0);
  // The snippet is the bare loader tag: the settings never enter a page as markup (the live chat fetches them as data).
  await expect(snippet(page).locator('*')).toHaveCount(1); // only its <code>
  expect((await snippet(page).textContent())!).toBe(BARE);
});

test('a tenant changes its own widget only: another tenant’s settings and snippet stay', async ({ page }) => {
  await onboard(page, 'massive', 'Massive Dynamic');
  await onboard(page, 'globodyne', 'Globodyne');
  await openChatTab(page, 'massive');
  await (await field(page, 'brand')).fill('Massive');
  await save(page);

  // Globodyne's form, with a forged tenant field naming Massive: the action reads the tenant from the Host only.
  await openChatTab(page, 'globodyne');
  await page.getByRole('form', { name: 'Chat widget' }).evaluate((form) => {
    for (const name of ['tenant', 'system']) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = 'massive';
      form.append(input);
    }
  });
  await (await field(page, 'brand')).fill('Globodyne');
  await save(page);
  await page.getByTestId('chat-widget-reset-confirm').check();
  await submit(page, 'Reset to defaults', 'Reset to defaults', /back to the defaults/);

  await openChatTab(page, 'massive');
  await publishTenant(page, 'massive');
  expect(await served(page)).toContain('data-brand="Massive"');
  await expect(await field(page, 'brand')).toHaveValue('Massive');
  await openChatTab(page, 'globodyne');
  await expect(snippet(page)).toHaveText(BARE); // Globodyne is not published: its snippet is still the default's

  // A host that is no tenant's has no Studio and no actions.
  // Sent to the loopback address with the Host header: Node does not resolve *.localhost on every machine.
  const port = new URL(host('massive')).port;
  const response = await page.request.get(`http://127.0.0.1:${port}/chat-widget-customisation`, { headers: { host: `unknown.localhost:${port}` } });
  expect(response.status()).toBe(404);
});

test('the Chat widget form works without JavaScript, by POST', async ({ browser, page }) => {
  await onboard(page, 'nojs-chat', 'No JS Chat');
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'light' });
  const noJs = await context.newPage();
  await noJs.goto(`${host('nojs-chat')}/chat-widget-customisation`);
  const form = noJs.getByRole('form', { name: 'Chat widget' });
  // Without script there are no tabs: every tab's fields are in the page, and the accordions are native.
  await form.getByTestId('chat-widget-brand').fill('No JS');
  await form.getByTestId('chat-widget-accordion-chat-window-details').locator('summary').click();
  await form.getByTestId('chat-widget-emoji').uncheck();
  await expect(form.getByRole('tablist')).toHaveCount(0);
  await expect(form.getByTestId('chat-widget-panel-forms')).toBeVisible();
  await form.getByRole('button', { name: 'Save chat widget' }).click();
  await expect(noJs.getByRole('form', { name: 'Chat widget' }).getByRole('status')).toHaveText(/saved/);
  expect(new URL(noJs.url()).pathname).toBe('/chat-widget-customisation');
  await noJs.goto(`${host('nojs-chat')}/chat-widget-customisation`);
  await expect(noJs.getByTestId('chat-widget-snippet')).toHaveText(BARE);
  // The saved look is what the live chat fetches (checked on the settings endpoint, not in the snippet).
  const here = new URL(noJs.url());
  const settings = await noJs.request.get(`http://127.0.0.1:${here.port}/api/embed/config?system=nojs-chat`, { headers: { host: here.host } });
  expect(settings.status()).toBe(404); // not published yet: the settings are served once the tenant embeds
  await context.close();
});

test.describe('accessibility (axe, WCAG 2.1 A/AA)', () => {
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the Chat widget tab has no violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await onboard(page, `axe-chat-${colorScheme}`, `Axe ${colorScheme}`);
      await openChatTab(page, `axe-chat-${colorScheme}`);
      await (await field(page, 'hint')).fill('Need help?');
      await (await field(page, 'greet')).fill('Hello');
      await (await field(page, 'consent')).fill('We keep chats for 30 days.');
      await (await field(page, 'poweredBy')).fill('Axe');
      // The closed widget with its hint and greeting (a new visit: the last edit opened the conversation),
      // then the welcome card and the conversation, opened as a visitor would.
      const preview = page.getByTestId('chat-preview');
      await page.getByTestId('chat-preview-replay').click();
      await expect(preview.getByTestId('chat-preview-greeting')).toHaveAttribute('open', '');
      expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations, 'closed').toEqual([]);
      await preview.getByTestId('chat-preview-launcher').click();
      await expect(preview.locator('ds-welcome-card')).toBeVisible();
      expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations, 'welcome').toEqual([]);
      await preview.getByRole('button', { name: 'Send us a message' }).click();
      await expect(preview.locator('ds-chat-composer')).toBeVisible();
      expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations, 'conversation').toEqual([]);
      // A rejected save: the field error is announced and wired to its field.
      await (await field(page, 'poweredByLink')).fill('javascript:alert(1)');
      await page.getByRole('form', { name: 'Chat widget' }).getByRole('button', { name: 'Save chat widget' }).click();
      await expect(await field(page, 'poweredByLink')).toHaveAttribute('aria-invalid', 'true');
      expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([]);
    });
  }
});
