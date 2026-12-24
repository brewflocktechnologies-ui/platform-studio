/**
 * The golden flow for a new tenant (docs/onboarding/GOLDEN-FLOW.md), end to end with the Microsoft
 * (Fluent 2) inputs committed under docs/onboarding/microsoft/inputs: both runtimes (React and Lit) in light
 * and in dark, the tenant host in both modes with no accessibility violations, the gallery and the embed.
 * Runs on `next start` with the temp store from playwright.config.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { brandFill, showStep, startForm } from './studio-helpers';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E_EMBED_HOST_PORT, E2E_PLATFORM_ORIGIN } from '../playwright.config';
import { host, onboard, publish, rgb, submit, tokensOf } from './studio-helpers';

const INPUTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'onboarding', 'microsoft', 'inputs');
const TENANT = 'microsoft';
const ALLOWED_ORIGIN = `http://localhost:${E2E_EMBED_HOST_PORT}`;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

test.use({ colorScheme: 'light' });

const bodyBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const background = (page: Page, testId: string) => page.getByTestId(testId).first().evaluate((el) => getComputedStyle(el).backgroundColor);
/** The background of the control inside a Lit component (its visuals are on the inner part, not the host). */
const litControlBackground = (page: Page, mode: 'light' | 'dark') =>
  page
    .getByTestId(`preview-${mode}`)
    .getByTestId('preview-lit-primary')
    .evaluate((el) => getComputedStyle((el.shadowRoot as ShadowRoot).querySelector('[part="control"]') as Element).backgroundColor);

test.describe('Microsoft tenant: the golden flow', () => {
  test.describe.configure({ mode: 'serial', timeout: 90_000 });

  test('(phases 2-4) register, import the committed Fluent 2 files, pass the gate with nothing to map, publish 1.0.0', async ({ page }) => {
    await onboard(page, TENANT, 'Microsoft');
    await page.goto(`${host(TENANT)}/tenant-ds`);
    await showStep(page, 'draft');
    await expect(page.getByTestId('no-draft')).toBeVisible();

    const form = (await startForm(page, 'Import DTCG tokens'));
    await form.getByLabel('Light tokens (.json)').setInputFiles(join(INPUTS, 'light.tokens.json'));
    await form.getByLabel('Dark tokens (.json)').setInputFiles(join(INPUTS, 'dark.tokens.json'));
    await submit(page, 'Import DTCG tokens', 'Import tokens', /^DTCG tokens imported/);

    await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
    await expect(page.getByTestId('diagnostics-danger')).toHaveCount(0);
    await expect(page.getByTestId('diagnostics-warning')).toHaveCount(0);
    await expect(page.locator('[data-testid^="map-"]')).toHaveCount(0);
    await showStep(page, 'contrast');
    await expect(page.getByTestId('contrast-light')).toBeVisible();
    await expect(page.getByTestId('contrast-dark')).toBeVisible();

    // Both runtimes, both modes, rendered with the draft's tokens before anything is published.
    await showStep(page, 'preview');
    const preview = page.getByTestId('draft-preview');
    for (const mode of ['light', 'dark'] as const) {
      await expect(preview.getByTestId(`preview-${mode}`).getByTestId('preview-react-primary')).toBeVisible();
      await expect(preview.getByTestId(`preview-${mode}`).getByTestId('preview-lit-primary')).toBeVisible();
    }

    await publish(page, '1.0.0');
    await expect(page.getByTestId('version-1.0.0')).toContainText('Current');
    const tokens = tokensOf(TENANT, '1.0.0');
    expect(tokens.light['color.brand.background']).toBe('#0F6CBD');
    expect(tokens.dark['color.brand.background']).toBe('#115EA3');
    expect(tokens.light['color.surface.canvas']).toBe('#FAFAFA');
    expect(tokens.dark['color.surface.canvas']).toBe('#1F1F1F');
    expect(tokens.light['radius.control']).toBe('4px');
    expect(tokens.light['size.control-height']).toBe('32px');
  });

  test('(phase 6) React and Lit both render the Microsoft tokens in light and dark', async ({ page }) => {
    const tokens = tokensOf(TENANT, '1.0.0');
    await page.goto(`${host(TENANT)}/tenant-ds`);
    await showStep(page, 'preview');
    const preview = page.getByTestId('draft-preview');
    for (const mode of ['light', 'dark'] as const) {
      const brand = rgb(tokens[mode]['color.brand.background']);
      await expect(preview.getByTestId(`preview-${mode}`).getByTestId('preview-react-primary')).toHaveCSS('background-color', brand);
      // The Lit control is defined in the browser by the esbuild bundle, so wait for it to upgrade.
      await expect.poll(() => litControlBackground(page, mode)).toBe(brand);
    }
  });

  test('(phase 6) the host renders the Microsoft tokens in light and dark, with no accessibility violations', async ({ page, context }) => {
    const tokens = tokensOf(TENANT, '1.0.0');
    const scan = async (path: string) => {
      await page.goto(`${host(TENANT)}${path}`);
      expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations, path).toEqual([]);
    };

    await page.goto(`${host(TENANT)}/`);
    await expect(page.locator('html')).toHaveAttribute('data-ds-system', TENANT);
    await expect(page.locator('html')).toHaveAttribute('data-ds-mode', 'light');
    await expect(page.locator(`link[rel=stylesheet][href="/ds/${TENANT}/1.0.0/tokens.css"]`)).toHaveCount(1);
    await expect(page.getByTestId('tenant-name')).toHaveText('Microsoft');
    expect(await brandFill(page)).toBe(rgb(tokens.light['color.brand.background']));
    expect(await bodyBackground(page)).toBe(rgb(tokens.light['color.surface.canvas']));
    await scan('/');

    await context.addCookies([{ name: 'ds-mode', value: 'dark', url: host(TENANT) }]);
    await page.goto(`${host(TENANT)}/`);
    await expect(page.locator('html')).toHaveAttribute('data-ds-mode', 'dark');
    expect(await brandFill(page)).toBe(rgb(tokens.dark['color.brand.background']));
    expect(await bodyBackground(page)).toBe(rgb(tokens.dark['color.surface.canvas']));
    await scan('/');
  });

  test('(phase 7) the admin themes gallery lists the Microsoft tenant with its published system and colours', async ({ page }) => {
    await page.goto('/tenant-ds/themes');
    await expect(page.getByRole('heading', { name: 'Tenant themes' })).toBeVisible();
    const card = page.getByTestId(`theme-card-${TENANT}`);
    await expect(card).toBeVisible();
    await expect(page.getByTestId(`theme-name-${TENANT}`)).toHaveText('Microsoft');
    await expect(page.getByTestId(`theme-system-${TENANT}`)).toHaveText(`${TENANT}@1.0.0`);
    await expect(page.getByTestId(`theme-status-${TENANT}`)).toHaveText('Own design system');

    await card.locator('summary').click();
    await expect(card.getByTestId(`theme-colors-${TENANT}-light`)).toContainText(tokensOf(TENANT, '1.0.0').light['color.brand.background']);
    await expect(card.getByTestId(`theme-colors-${TENANT}-dark`)).toContainText(tokensOf(TENANT, '1.0.0').dark['color.brand.background']);
    await expect(card.getByTestId('preview-light')).toBeVisible();
    await expect(card.getByTestId('preview-dark')).toBeVisible();
  });

  test('(phase 5) the chat panel is framed only by the origins the tenant allows, and the snippet names the tenant system', async ({ page, request }) => {
    const panel = () => request.get(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html?system=${TENANT}`);
    expect((await panel()).headers()['content-security-policy']).toContain("frame-ancestors 'none'");

    await page.goto(`${host(TENANT)}/tenant-ds`);
    await showStep(page, 'embed');
    const allow = page.getByRole('form', { name: 'Allow an origin' });
    await allow.getByLabel('Origin').fill(ALLOWED_ORIGIN);
    await allow.getByRole('button', { name: 'Allow origin' }).click();
    await expect(allow.getByRole('status')).toHaveText(`${ALLOWED_ORIGIN} can now embed the chat.`);

    const allowed = await panel();
    expect(allowed.headers()['content-security-policy']).toContain(`frame-ancestors ${ALLOWED_ORIGIN}`);
    expect(allowed.headers()['cache-control']).toContain('no-store');
    await showStep(page, 'embed');
    await expect(page.getByTestId('embed-snippet')).toContainText(`${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js" data-system="${TENANT}"`);
  });
});
