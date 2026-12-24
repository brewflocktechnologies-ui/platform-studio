/** Studio e2e helpers shared by the specs (onboarding a tenant host, submitting Studio forms, the e2e store). */
import { expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { E2E_PORT, E2E_STORE_ROOT } from '../playwright.config';

export const host = (id: string) => `http://${id}.localhost:${E2E_PORT}`;

/** Resolved tokens of a published version, straight from the e2e store. */
export function tokensOf(id: string, version: string) {
  return JSON.parse(readFileSync(join(E2E_STORE_ROOT, id, version, 'tokens.json'), 'utf8')) as Record<'light' | 'dark', Record<string, string>>;
}

/** '#RRGGBB' to 'rgb(r, g, b)' as getComputedStyle reports it. */
export function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** The Add tenant popup of the admin host, and its form. */
export async function openAddTenant(page: Page): Promise<Locator> {
  await showTenants(page);
  await page.getByTestId('tenant-add-open').click();
  return page.getByRole('form', { name: 'Add a tenant' });
}

/** The admin host opens on the tenant list; from a tenant's design steps, Manage tenants leads back to it. */
export async function showTenants(page: Page) {
  const back = page.getByTestId('manage-tenants');
  if (await back.count()) await back.click();
  await page.getByTestId('tenant-list').waitFor();
}

/** Registers `<id>.localhost` from the platform admin host's Studio. */
export async function onboard(page: Page, id: string, name: string) {
  await page.goto('/tenant-ds');
  const form = await openAddTenant(page);
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Id').fill(id);
  await form.getByLabel('Host').fill(`${id}.localhost`);
  await form.getByRole('button', { name: 'Add tenant' }).click();
  await expect(form.getByRole('status')).toHaveText(`${name} is registered on ${id}.localhost. Open its Studio there to build its design system.`);
  await expect(page.getByTestId('tenant-list')).toContainText(`${id}.localhost`);
}

/** The start form each source of the picker shows. */
const sourceOf: Record<string, string> = {
  'Start from a template': 'Template',
  'Brand basics': 'Brand basics',
  'Import DTCG tokens': 'DTCG tokens',
  'Import a design tool export': 'Design tool zip',
  'Import a shadcn theme': 'shadcn theme',
};

/** Opens a step of the admin host's layout; a tenant's Studio is one page and has none. */
export async function showStep(page: Page, id: 'systems' | 'start' | 'draft' | 'mapping' | 'contrast' | 'preview' | 'font' | 'publish' | 'embed') {
  await page.getByTestId('source-picker').waitFor({ state: 'attached' });
  const step = page.getByTestId(`wizard-${id}`);
  if (await step.count()) await step.click();
}

/** A start form, shown first through the source picker (which appears once the page hydrates). */
export async function startForm(page: Page, formName: string): Promise<Locator> {
  await showStep(page, 'start');
  await page.getByTestId('source-picker').getByText(sourceOf[formName], { exact: true }).click();
  return page.getByRole('form', { name: formName });
}

export async function submit(page: Page, formName: string, button: string, status: string | RegExp) {
  if (formName in sourceOf) {
    // A new draft moves the stepper on to the Draft step, away from the start form and its message.
    const start = await startForm(page, formName);
    await start.getByRole('button', { name: button }).click();
    await expect(page.getByTestId('wizard-draft')).toHaveAttribute('aria-current', 'step');
    return;
  }
  const form = page.getByRole('form', { name: formName });
  await form.getByRole('button', { name: button }).click();
  await expect(form.getByRole('status')).toHaveText(status);
}

export async function publish(page: Page, version: string) {
  await showStep(page, 'publish');
  await page.getByTestId('publish').click();
  await expect(page.getByRole('form', { name: 'Publish' }).getByRole('status')).toHaveText(new RegExp(`^Published ${version.replace(/\./g, '\\.')}\\.`));
}

/**
 * A field of the Studio's Chat widget tab, made visible first through the tab's own controls:
 * the form keeps every field in the page, behind its tab (the old form's layout) and, on the
 * Appearance tab, inside an accordion. Waits for the tabs (they appear once the page hydrates).
 */
export async function widgetField(page: Page, key: string): Promise<Locator> {
  await expect(page.getByRole('tablist', { name: 'Customisation' })).toBeVisible();
  const field = page.getByTestId(`chat-widget-${key}`);
  const where = await field.evaluate((el) => {
    const panel = el.closest<HTMLElement>('[role="tabpanel"]');
    const details = el.closest('details');
    return {
      tab: panel?.hidden ? panel.id.replace('chat-widget-panel-', '') : null,
      accordion: details && !details.open ? (details.dataset.testid ?? null) : null,
    };
  });
  if (where.tab) await page.getByTestId(`chat-widget-tab-${where.tab}`).click();
  if (where.accordion) await page.getByTestId(where.accordion).locator('summary').click();
  return field;
}

/**
 * The chat widget attributes the live chat reads for the snippet `snippetText` on `page`: the Studio's saved settings,
 * as the settings endpoint sends them (`/api/embed/config`), written as `data-x="value"` text. The snippet carries none.
 * The system must be published (an unpublished tenant's endpoint answers 404).
 */
export async function servedSettings(page: Page, snippetText: string): Promise<string> {
  const system = /data-system="([^"]+)"/.exec(snippetText)?.[1] ?? '';
  // Node does not resolve *.localhost everywhere: the loopback address with the tenant's Host header, as the Studio tests do.
  const here = new URL(page.url());
  const response = await page.request.get(`http://127.0.0.1:${here.port}/api/embed/config?system=${encodeURIComponent(system)}`, { headers: { host: here.host } });
  expect(response.status(), `the settings of ${system}`).toBe(200);
  const { attributes } = (await response.json()) as { attributes: Record<string, string> | null };
  return Object.entries(attributes ?? {})
    .map(([name, value]) => `${name}="${value}"`)
    .join(' ');
}

/** What the page's design tokens paint: `token` applied to `property` on a throwaway element. */
export function painted(page: import('@playwright/test').Page, property: string, token: string): Promise<string> {
  return page.evaluate(
    ([name, variable]) => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.setProperty(name, `var(${variable})`);
      const value = getComputedStyle(probe).getPropertyValue(name);
      probe.remove();
      return value;
    },
    [property, token],
  );
}

export const brandFill = (page: import('@playwright/test').Page) => painted(page, 'background-color', '--ds-color-brand-background');
