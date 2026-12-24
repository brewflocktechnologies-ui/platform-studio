/**
 * Design System Studio, end to end on `next start` with a temp store (see
 * playwright.config.ts). Each test onboards its own tenant host from the
 * platform host's Studio, so the tests do not depend on each other.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { brandFill, painted, startForm, openAddTenant, showTenants, showStep } from './studio-helpers';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E_PLATFORM_ORIGIN, E2E_PORT } from '../playwright.config';
import { host, onboard, publish, rgb, submit, tokensOf } from './studio-helpers';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures');

test.describe.configure({ timeout: 90_000 });
test.use({ colorScheme: 'light' });

const background = (page: Page, testId: string) => page.getByTestId(testId).first().evaluate((el) => getComputedStyle(el).backgroundColor);

/** Tenant fields the browser accepts (all filled) but the server rejects (id and host). */
async function fillInvalidTenant(page: Page) {
  const form = page.getByRole('form', { name: 'Add a tenant' });
  await form.getByLabel('Name').fill('Squat');
  await form.getByLabel('Id').fill('Bad Id');
  await form.getByLabel('Host').fill('not a host');
}

/** The tenant's pages render `version`: its tokens.css link, and the brand fill its tokens paint. */
async function expectRendered(page: Page, id: string, version: string) {
  await page.goto(`${host(id)}/`);
  await expect(page.locator('html')).toHaveAttribute('data-ds-system', id);
  await expect(page.locator(`link[rel=stylesheet][href="/ds/${id}/${version}/tokens.css"]`)).toHaveCount(1);
  expect(await brandFill(page)).toBe(rgb(tokensOf(id, version).light['color.brand.background']));
}

test('(1) onboard a tenant from brand basics: live preview, publish, the host renders the new brand', async ({ page }) => {
  await onboard(page, 'initech', 'Initech');
  await page.goto(`${host('initech')}/tenant-ds`);
  await showStep(page, 'draft');
  await expect(page.getByTestId('no-draft')).toBeVisible();

  // Live preview: every change recompiles without saving.
  const wizard = (await startForm(page, 'Brand basics'));
  const preview = page.getByTestId('seed-preview').getByTestId('preview-light');
  await expect(preview.getByTestId('preview-react-primary')).toBeVisible();
  const before = await background(page, 'preview-react-primary');
  await wizard.locator('input[name=primary]').fill('#0f766e');
  await wizard.getByLabel('Corner style').selectOption('pill');
  await wizard.getByLabel('Density').selectOption('comfortable');
  await expect.poll(() => preview.getByTestId('preview-react-primary').evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('9999px');
  const fill = await preview.getByTestId('preview-react-primary').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(fill).not.toBe(before);
  // Lit renders from the same scoped tokens (custom properties inherit into its shadow root).
  await expect.poll(() => preview.locator('ds-button[variant=primary] button').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(fill);
  // Light and dark are both previewed, each in its own mode.
  await expect(page.getByTestId('seed-preview').getByTestId('preview-dark').locator('.ds-root')).toHaveAttribute('data-ds-mode', 'dark');

  await wizard.getByRole('button', { name: 'Use these basics' }).click();
  // A new draft moves the stepper on to its checks.
  await expect(page.getByTestId('wizard-draft')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
  await showStep(page, 'preview');
  await expect(page.getByTestId('draft-preview').getByTestId('preview-light').getByTestId('preview-react-primary')).toBeVisible();
  await publish(page, '1.0.0');
  await expect(page.getByTestId('version-1.0.0')).toContainText('Current');

  await expectRendered(page, 'initech', '1.0.0');
  // The draft preview showed exactly what is now published.
  expect(await brandFill(page)).toBe(fill);
  await expect(page.getByTestId('tenant-name')).toHaveText('Initech');
});

test('(2) onboard from a Figma-style DTCG export: light + dark with aliases; map the unmapped tokens, publish', async ({ page }) => {
  await onboard(page, 'hooli', 'Hooli');
  await page.goto(`${host('hooli')}/tenant-ds`);
  const form = (await startForm(page, 'Import DTCG tokens'));
  await form.getByLabel('Light tokens (.json)').setInputFiles(join(FIXTURES, 'figma-light.tokens.json'));
  await form.getByLabel('Dark tokens (.json)').setInputFiles(join(FIXTURES, 'figma-dark.tokens.json'));
  await submit(page, 'Import DTCG tokens', 'Import tokens', /^DTCG tokens imported/);

  await showStep(page, 'mapping');
  await page.getByTestId('map-brand.text-link').selectOption('color.brand.foreground');
  await page.getByTestId('map-brand.outline').selectOption('color.brand.stroke');
  await page.getByTestId('map-shape.button-radius').selectOption('radius.control');
  await submit(page, 'Map source tokens', 'Save mapping', 'Mapping saved.');
  // The choices are kept; primitives stay unmapped on purpose.
  await expect(page.getByTestId('map-brand.outline')).toHaveValue('color.brand.stroke');
  await expect(page.getByTestId('map-primitive.indigo.600')).toHaveValue('');
  await showStep(page, 'draft');
  await expect(page.getByTestId('diagnostics-danger')).toHaveCount(0);
  await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');

  await publish(page, '1.0.0');
  await expectRendered(page, 'hooli', '1.0.0');
  const tokens = tokensOf('hooli', '1.0.0');
  expect(tokens.light['color.brand.background']).toBe('#4F46E5');
  expect(tokens.dark['color.foreground.on-brand']).toBe('#1E1B4B');
  expect(await painted(page, 'border-top-left-radius', '--ds-radius-control')).toBe('6px');
});

test('(3) a shadcn import that fails the gate: publish is blocked, apply all fixes, then publish succeeds', async ({ page }) => {
  await onboard(page, 'umbrella', 'Umbrella');
  await page.goto(`${host('umbrella')}/tenant-ds`);
  const form = (await startForm(page, 'Import a shadcn theme'));
  await form.getByLabel('Theme CSS').fill(readFileSync(join(FIXTURES, 'shadcn-low-contrast.css'), 'utf8'));
  await submit(page, 'Import a shadcn theme', 'Import theme', /^shadcn theme imported/);

  await expect(page.getByTestId('gate-status')).toHaveText('The draft does not pass the publish gate yet.');
  await expect(page.getByTestId('draft').getByTestId('step-contrast')).toHaveAttribute('data-state', 'failed');
  await expect(page.getByTestId('draft').getByTestId('step-publish')).toHaveAttribute('data-state', 'blocked');
  await showStep(page, 'contrast');
  await expect(page.getByTestId('contrast-failure').first()).toContainText(':1 (needs');
  await showStep(page, 'publish');
  await expect(page.getByTestId('publish')).toBeDisabled();
  await expect(page.locator('#publish-blocked')).toContainText('Publishing is blocked');
  await expect(page.getByTestId('publish-blockers').getByRole('link', { name: /failing contrast/ })).toHaveAttribute('href', '#contrast-results');

  // The link leads into the Contrast step.
  await page.getByTestId('publish-blockers').getByRole('link', { name: /failing contrast/ }).click();
  await page.getByRole('button', { name: 'Apply all fixes' }).click();
  // The button is gone with the failures: focus moves to the contrast results, not the page body.
  await expect(page.locator('#contrast-results')).toBeFocused();
  await expect(page.getByTestId('contrast-failure')).toHaveCount(0);
  await showStep(page, 'draft');
  await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
  await showStep(page, 'publish');
  await expect(page.getByTestId('publish')).toBeEnabled();
  await publish(page, '1.0.0');
  await expectRendered(page, 'umbrella', '1.0.0');
});

test('(4) rollback moves the pointer and the pages render the previous version', async ({ page }) => {
  await onboard(page, 'stark', 'Stark');
  const studio = `${host('stark')}/tenant-ds`;
  for (const [brand, version] of [
    ['#b91c1c', '1.0.0'],
    ['#1d4ed8', '1.1.0'],
  ] as const) {
    await page.goto(studio);
    const form = (await startForm(page, 'Start from a template'));
    await form.getByLabel('Replace the brand colour').check();
    await form.locator('input[name=brand]').fill(brand);
    await submit(page, 'Start from a template', 'Use template', 'Draft created from the template.');
    await publish(page, version);
  }
  await expectRendered(page, 'stark', '1.1.0');
  expect(await brandFill(page)).toBe(rgb('#1D4ED8'));

  await page.goto(studio);
  await showStep(page, 'publish');
  await page.getByTestId('make-current-1.0.0').click();
  await expect(page.getByTestId('version-1.0.0')).toContainText('Current');
  await expect(page.locator('#versions-table')).toBeFocused();
  await expect(page.getByTestId('version-1.1.0')).toContainText('Make 1.1.0 current');
  await expectRendered(page, 'stark', '1.0.0');
  expect(await brandFill(page)).toBe(rgb('#B91C1C'));
  // The CDN pointer is not per host (Node's resolver has no *.localhost, so ask the default host).
  expect(await (await page.request.get('/ds/stark/current.json')).json()).toEqual({ version: '1.0.0' });
});

test('(5) a font upload requires the licence attestation, and the pages use the namespaced family', async ({ page }) => {
  await onboard(page, 'wayne', 'Wayne');
  await page.goto(`${host('wayne')}/tenant-ds`);
  await submit(page, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');

  // A minimal well-formed WOFF2 header: signature, TrueType flavor, length, one table, compressed size.
  const bytes = Buffer.alloc(64);
  bytes.write('wOF2', 0, 'latin1');
  bytes.writeUInt32BE(0x00010000, 4);
  bytes.writeUInt32BE(64, 8);
  bytes.writeUInt16BE(1, 12);
  bytes.writeUInt32BE(1, 20);
  await showStep(page, 'font');
  const form = page.getByRole('form', { name: 'Upload a font' });
  await form.getByLabel('Font name').fill('Brand Sans');
  await form.getByLabel('Font file (.woff2, max 2 MB)').setInputFiles({ name: 'brand-sans.woff2', mimeType: 'font/woff2', buffer: bytes });
  await form.getByRole('button', { name: 'Upload font' }).click();
  await expect(form.getByRole('status')).toHaveText('Check the highlighted fields.');
  await expect(form).toContainText('Confirm that your licence allows embedding this font on the web.');
  // Focus moves to the first invalid field; what was entered (the file too) is kept.
  await expect(form.getByRole('checkbox')).toBeFocused();
  await expect(form.getByLabel('Font name')).toHaveValue('Brand Sans');
  await expect(page.getByTestId('draft-font')).toHaveCount(0);

  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Upload font' }).click();
  await expect(form.getByRole('status')).toHaveText("Brand Sans is the draft's base font.");
  await expect(page.getByTestId('draft-font')).toContainText('ds-wayne-brand-sans');

  // Draft fonts are private: only the Studio of the tenant's own host serves them.
  const sha = /\/tenant-ds\/fonts\/([0-9a-f]{64})\.woff2/.exec((await page.locator('style').allTextContents()).join('\n'))![1];
  expect((await page.request.get(`/fonts/wayne/${sha}.woff2`)).status()).toBe(404);
  const studioFont = await page.request.get(`/tenant-ds/fonts/${sha}.woff2`, { headers: { host: `wayne.localhost:${E2E_PORT}` } });
  expect(studioFont.status()).toBe(200);
  expect(studioFont.headers()['cache-control']).toBe('private, no-store');
  expect((await page.request.get(`/tenant-ds/fonts/${sha}.woff2`, { headers: { host: `initech.localhost:${E2E_PORT}` } })).status()).toBe(404);
  await publish(page, '1.0.0');

  await page.goto(`${host('wayne')}/`);
  const face = page.getByTestId('tenant-font-face');
  await expect(face).toHaveCount(1);
  const css = (await face.textContent())!;
  expect(css).toContain('font-family:"ds-wayne-brand-sans"');
  expect(css).toContain('font-display:swap');
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?ds-wayne-brand-sans"?, system-ui/);

  const url = /url\("([^"]+)"\)/.exec(css)![1];
  expect(url).toMatch(/^\/fonts\/wayne\/[0-9a-f]{64}\.woff2$/);
  const font = await page.request.get(url);
  expect(font.status()).toBe(200);
  expect(font.headers()['content-type']).toBe('font/woff2');
  expect(font.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  expect(Buffer.from(await font.body())).toEqual(bytes);
  for (const bad of ['/fonts/wayne/..%2F..%2Fds%2Fdefault%2Fcurrent.json', '/fonts/WAYNE/x.woff2', `/fonts/wayne/${'0'.repeat(64)}.woff2`, '/fonts/wayne/brand.ttf']) {
    expect((await page.request.get(bad)).status(), bad).toBe(404);
  }
});

test.describe('(6) accessibility (axe, WCAG 2.1 A/AA)', () => {
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  const previews = ['[data-testid=draft-preview]', '[data-testid=seed-preview]'];

  /** The page, then the previews: those render the draft's own colours, which may fail on purpose. */
  async function scan(page: Page) {
    // The Lit components load with the design steps; the tenant list has none.
    if (await page.locator('script[src="/vendor/ds-lit.js"]').count()) await page.waitForFunction(() => customElements.get('ds-button') !== undefined);
    const builder = new AxeBuilder({ page }).withTags(tags);
    for (const selector of previews) builder.exclude(selector);
    expect((await builder.analyze()).violations).toEqual([]);
    for (const selector of previews) {
      if ((await page.locator(selector).count()) === 0) continue;
      const preview = await new AxeBuilder({ page }).withTags(tags).include(selector).disableRules(['color-contrast']).analyze();
      expect(preview.violations).toEqual([]);
    }
  }

  test('the platform Studio (tenants, start forms, live preview)', async ({ page }) => {
    await page.goto('/tenant-ds?step=systems');
    await startForm(page, 'Brand basics');
    await expect(page.getByTestId('seed-preview')).toBeVisible();
    await scan(page);
  });

  test('a tenant Studio with a failing draft, the mapping table and versions', async ({ page }) => {
    await onboard(page, 'oscorp', 'Oscorp');
    await page.goto(`${host('oscorp')}/tenant-ds`);
    const form = (await startForm(page, 'Import a shadcn theme'));
    await form.getByLabel('Theme CSS').fill(readFileSync(join(FIXTURES, 'shadcn-low-contrast.css'), 'utf8'));
    await submit(page, 'Import a shadcn theme', 'Import theme', /^shadcn theme imported/);
    await showStep(page, 'contrast');
    await expect(page.getByTestId('contrast-failure').first()).toBeVisible();
    await scan(page);

    await page.getByRole('button', { name: 'Apply all fixes' }).click();
    await showStep(page, 'publish');
    await expect(page.getByTestId('publish')).toBeEnabled();
    await publish(page, '1.0.0');
    const dtcg = (await startForm(page, 'Import DTCG tokens'));
    await dtcg.getByLabel('Light tokens (.json)').setInputFiles(join(FIXTURES, 'figma-light.tokens.json'));
    await submit(page, 'Import DTCG tokens', 'Import tokens', /^DTCG tokens imported/);
    await showStep(page, 'mapping');
    await expect(page.getByRole('form', { name: 'Map source tokens' })).toBeVisible();
    await showStep(page, 'publish');
    await expect(page.getByTestId('versions')).toBeVisible();
    // Success state (statuses with messages), then error states (field errors, a mapping row error).
    await scan(page);
    // Values the browser accepts but the server rejects (no file, no attestation).
    await showStep(page, 'font');
    await page.getByRole('form', { name: 'Upload a font' }).getByLabel('Font name').fill('Brand');
    await page.getByRole('form', { name: 'Upload a font' }).getByRole('button', { name: 'Upload font' }).click();
    await expect(page.getByRole('form', { name: 'Upload a font' }).getByRole('status')).toHaveText('Check the highlighted fields.');
    await showStep(page, 'mapping');
    await page.getByTestId('map-brand.outline').selectOption('color.brand.stroke');
    await page.getByTestId('map-brand.text-link').selectOption('color.brand.stroke');
    await page.getByRole('form', { name: 'Map source tokens' }).getByRole('button', { name: 'Save mapping' }).click();
    await expect(page.getByRole('form', { name: 'Map source tokens' }).getByRole('status')).toContainText('both mapped to color.brand.stroke');
    await scan(page);
  });

  test('the admin Studio after a rejected tenant (field errors)', async ({ page }) => {
    await page.goto('/tenant-ds');
    const form = await openAddTenant(page);
    await fillInvalidTenant(page);
    await form.getByRole('button', { name: 'Add tenant' }).click();
    await expect(form.getByRole('status')).toHaveText('Check the highlighted fields.');
    await expect(form.getByLabel('Id')).toBeFocused();
    await scan(page);
  });
});

test.describe('access (no fallback to the platform tenant)', () => {
  test('an unregistered host, a bare IP or a spoofed Host gets a 404 on /tenant-ds', async ({ page, request }) => {
    expect((await page.goto(`${host('unknown')}/tenant-ds`))!.status()).toBe(404);
    for (const spoof of [`unknown.localhost:${E2E_PORT}`, `127.0.0.1:${E2E_PORT}`, `192.168.0.10:${E2E_PORT}`, 'attacker.example']) {
      const res = await request.get('/tenant-ds', { headers: { host: spoof, 'x-forwarded-host': `localhost:${E2E_PORT}` } });
      expect(res.status(), spoof).toBe(404);
    }
    // An unknown host has no Studio: a 404 at the root, still rendered with the default system.
    const page404 = await request.get('/', { headers: { host: 'attacker.example' } });
    expect(page404.status()).toBe(404);
    const missing = await request.get('/no-such-page', { headers: { host: 'attacker.example' } });
    expect(await missing.text()).toMatch(/<html[^>]*data-ds-system="default"/);
  });

  test('Server Action POSTs from an unregistered host are a 404, even with a real action id', async ({ page, request }) => {
    // Capture a real action id from the admin Studio (the tenant form).
    await page.goto('/tenant-ds');
    const form = await openAddTenant(page);
    const posted = page.waitForRequest((r) => r.method() === 'POST' && Boolean(r.headers()['next-action']));
    await fillInvalidTenant(page);
    await form.getByRole('button', { name: 'Add tenant' }).click();
    const actionId = (await posted).headers()['next-action'];
    expect(actionId).toBeTruthy();
    for (const path of ['/tenant-ds', '/']) {
      for (const spoof of ['squat.localhost', `127.0.0.1:${E2E_PORT}`]) {
        const res = await request.post(path, {
          headers: { host: spoof, origin: `http://${spoof}`, 'next-action': actionId, 'content-type': 'text/plain;charset=UTF-8' },
          data: '[{"id":"squat","name":"Squat","host":"squat.localhost"}]',
        });
        expect(res.status(), `${spoof} ${path}`).toBe(404);
      }
    }
    expect(await (await request.get('/tenant-ds')).text()).not.toContain('squat.localhost');
  });

  test('a tenant host’s Studio has no tenant management (only the admin host has)', async ({ page }) => {
    await page.goto(`${host('acme')}/tenant-ds`);
    await expect(page.getByRole('heading', { name: 'Design System Studio' })).toBeVisible();
    await expect(page.getByRole('form', { name: 'Add a tenant' })).toHaveCount(0);
    await expect(page.getByTestId('embed-snippet')).toContainText('data-system="default"');
  });
});

test('forms work without JavaScript, by POST, and never put input in the URL', async ({ browser, page }) => {
  await onboard(page, 'nojs', 'No JS');
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'light' });
  const noJs = await context.newPage();
  const requests: { method: string; url: string }[] = [];
  noJs.on('request', (r) => requests.push({ method: r.method(), url: r.url() }));
  await noJs.goto(`${host('nojs')}/tenant-ds`);
  // No picker without script: every way to start is on the page.
  await expect(noJs.getByTestId('source-picker')).toHaveCount(0);
  for (const name of ['Start from a template', 'Brand basics', 'Import DTCG tokens', 'Import a design tool export', 'Import a shadcn theme']) {
    await expect(noJs.getByRole('form', { name })).toBeVisible();
  }
  const form = noJs.getByRole('form', { name: 'Start from a template' });
  // One preset: no select, `default` is submitted as a hidden field.
  await expect(form.getByLabel('Template')).toHaveCount(0);
  await form.getByRole('button', { name: 'Use template' }).click();
  await expect(noJs.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
  await expect(noJs.getByRole('form', { name: 'Start from a template' }).getByRole('status')).toHaveText('Draft created from the template.');
  expect(new URL(noJs.url()).search).toBe('');
  expect(requests.some((r) => r.method === 'POST' && new URL(r.url).pathname === '/tenant-ds')).toBe(true);
  expect(requests.every((r) => !new URL(r.url).search.includes('preset'))).toBe(true);
  await context.close();
});

test('the embed snippet uses the tenant’s own, stable system id after its first publish', async ({ page }) => {
  await onboard(page, 'cyberdyne', 'Cyberdyne');
  await page.goto(`${host('cyberdyne')}/tenant-ds`);
  await expect(page.getByTestId('embed-snippet')).toContainText('data-system="default"');
  await submit(page, 'Start from a template', 'Use template', 'Draft created from the template.');
  await publish(page, '1.0.0');
  await page.reload();
  await expect(page.getByTestId('embed-snippet')).toHaveText(
    `<script src="${E2E_PLATFORM_ORIGIN}/embed/v1/loader.js" data-system="cyberdyne" async></script>`,
  );
});

test('the admin host lists the tenants, Manage tenant opens the steps, Manage all tenants goes back; the step survives a reload', async ({ page }) => {
  // The opening page is the tenants alone, Platform's own included.
  await page.goto('/tenant-ds');
  await expect(page.getByTestId('tenant-list')).toBeVisible();
  await expect(page.getByTestId('wizard-steps')).toHaveCount(0);
  await expect(page.getByTestId('tenant-design-platform')).toBeVisible();
  await page.getByTestId('tenant-design-platform').click();
  await expect(page.getByTestId('wizard-systems')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('wizard-tenant')).toHaveCount(0);
  await expect(page.getByTestId('tenant-list')).toBeHidden();
  // The navigation never sends the admin back to the list, from the steps or from the widget page.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tenant Design System' }).click();
  await expect(page.getByTestId('wizard-systems')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('tenant-list')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Chatwidget Customisation' }).click();
  await expect(page).toHaveURL(/\/chat-widget-customisation/);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tenant Design System' }).click();
  await expect(page.getByTestId('wizard-systems')).toBeVisible();
  await expect(page.getByTestId('tenant-list')).toHaveCount(0);
  await page.getByTestId('manage-tenants').click();
  await expect(page.getByTestId('tenant-list')).toBeVisible();
  await expect(page.getByTestId('wizard-steps')).toHaveCount(0);
  await page.getByTestId('tenant-design-platform').click();
  await expect(page.getByTestId('source-picker')).toBeHidden();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('wizard-start')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('source-picker')).toBeVisible();
  await page.getByRole('button', { name: 'Previous step' }).click();
  await expect(page.getByTestId('wizard-systems')).toHaveAttribute('aria-current', 'step');
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.getByTestId('wizard-start')).toHaveAttribute('aria-current', 'step');
  await page.getByTestId('wizard-embed').click();
  await expect(page.getByTestId('source-picker')).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('wizard-embed')).toHaveAttribute('aria-current', 'step');
});

test('the admin host opens a tenant’s own Studio, which has the steps too', async ({ page }) => {
  await onboard(page, 'otherco', 'Otherco');
  await page.goto('/tenant-ds');
  await showTenants(page);
  await expect(page.getByTestId('tenant-design-otherco')).toHaveAttribute('href', /^https?:\/\/otherco\.localhost:\d+\/tenant-ds$/);
  await page.goto(`${host('otherco')}/tenant-ds`);
  // A tenant's steps start at its design systems: no Tenant step.
  await expect(page.getByTestId('wizard-systems')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('wizard-tenant')).toHaveCount(0);
  // Every Studio links to the tenant list, which is on the admin host.
  await expect(page.getByTestId('manage-tenants')).toHaveText('Manage all tenants');
  await expect(page.getByTestId('manage-tenants')).toHaveAttribute('href', `http://localhost:${E2E_PORT}/tenant-ds`);
  const wizard = await startForm(page, 'Brand basics');
  await wizard.getByRole('button', { name: 'Use these basics' }).click();
  await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
  await showStep(page, 'publish');
  await publish(page, '1.0.0');
  await expectRendered(page, 'otherco', '1.0.0');
});
