/**
 * The Studio's zip import, end to end: a design tool's export is uploaded as one zip, converted on the server by
 * the platform's rules, imported as a DTCG draft, passes the gate, and publishes. Uses the trimmed Material export
 * under docs/onboarding/google/fixture. Runs on `next start` with the temp store from playwright.config.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipOfFolder } from '../test/zip-fixture';
import { host, onboard, publish, showStep, submit, tokensOf, startForm } from './studio-helpers';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'onboarding', 'google', 'fixture');
const FORM = 'Import a design tool export';
const upload = (buffer: Buffer) => ({ name: 'material.zip', mimeType: 'application/zip', buffer });

test.use({ colorScheme: 'light' });

test.describe('Studio: import a design tool export as one zip', () => {
  test.describe.configure({ mode: 'serial', timeout: 90_000 });

  test('choosing the zip shows its vendor and schemes; converting imports it, the gate passes, and 1.0.0 publishes', async ({ page }) => {
    await onboard(page, 'zipco', 'Zip Co');
    await page.goto(`${host('zipco')}/tenant-ds`);
    await showStep(page, 'draft');
    await expect(page.getByTestId('no-draft')).toBeVisible();

    const form = (await startForm(page, FORM));
    await form.getByLabel('Export (.zip)').setInputFiles(upload(zipOfFolder(FIXTURE)));
    await expect(page.getByTestId('zip-vendor')).toContainText('Material Theme Builder');
    await expect(form.getByTestId('step-file')).toHaveAttribute('data-state', 'passed');
    await expect(form.getByTestId('step-read')).toHaveAttribute('data-state', 'passed');
    await expect(form.getByLabel('Light scheme')).toHaveValue('light');
    await expect(form.getByLabel('Dark scheme')).toHaveValue('dark');
    // Each list holds the schemes whose surface really is of its mode.
    await expect(form.getByLabel('Light scheme').locator('option')).toHaveText(['light (#6750A4)', 'light-high-contrast (#27174E)']);
    await expect(form.getByLabel('Dark scheme').locator('option')).toHaveText(['dark (#D0BCFF)', 'dark-high-contrast (#FFF9FF)']);
    await expect(page.getByTestId('zip-warnings')).toBeEmpty();
    const scan = await new AxeBuilder({ page }).include(`form[aria-label="${FORM}"]`).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(scan.violations).toEqual([]);

    await submit(page, FORM, 'Convert and import', /converted and imported/);
    await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
    await expect(page.getByTestId('diagnostics-danger')).toHaveCount(0);
    await expect(page.locator('[data-testid^="map-"]')).toHaveCount(0);
    const draft = page.getByTestId('draft');
    for (const step of ['values', 'gaps', 'contrast']) await expect(draft.getByTestId(`step-${step}`)).toHaveAttribute('data-state', 'passed');
    await expect(draft.getByTestId('step-publish')).toHaveAttribute('data-state', 'ready');
    await expect(draft.getByTestId('value-origins')).toContainText('From your export');

    await publish(page, '1.0.0');
    const tokens = tokensOf('zipco', '1.0.0');
    expect(tokens.light['color.brand.background']).toBe('#6750A4');
    expect(tokens.dark['color.brand.background']).toBe('#D0BCFF');
  });

  test('a light and dark scheme that are not one theme are flagged before importing, and the pair can be changed', async ({ page }) => {
    await page.goto(`${host('zipco')}/tenant-ds`);
    const dark = JSON.parse(readFileSync(join(FIXTURE, 'dark', 'm3.json'), 'utf8'));
    dark.Schemes.Primary.$value.components = [0.92, 0, 0.1];
    const form = (await startForm(page, FORM));
    await form.getByLabel('Export (.zip)').setInputFiles(upload(zipOfFolder(FIXTURE, { 'dark/m3.json': JSON.stringify(dark) })));
    await expect(page.getByTestId('zip-warnings')).toContainText('their hues differ by');

    // Another pair of the same hue family clears the warning (the pair is re-checked on the server).
    await form.getByLabel('Light scheme').selectOption('light-high-contrast');
    await form.getByLabel('Dark scheme').selectOption('dark-high-contrast');
    await expect(page.getByTestId('zip-warnings')).toBeEmpty();
  });

  test('the warning comes with a recommendation: one click uses the suggested dark scheme, the warning clears, and the import goes ahead', async ({ page }) => {
    await page.goto(`${host('zipco')}/tenant-ds`);
    const original = readFileSync(join(FIXTURE, 'dark', 'm3.json'), 'utf8');
    const red = JSON.parse(original);
    red.Schemes.Primary.$value.components = [0.92, 0, 0.1];
    // `dark` is the odd one out; `purple-dt` is a real dark scheme in the light scheme's hue.
    const form = (await startForm(page, FORM));
    await form.getByLabel('Export (.zip)').setInputFiles(upload(zipOfFolder(FIXTURE, { 'dark/m3.json': JSON.stringify(red), 'purple-dt/m3.json': original })));
    await expect(page.getByTestId('zip-warnings')).toContainText('Dark schemes in this export closest to #6750A4: purple-dt (#D0BCFF)');
    await expect(page.getByTestId('zip-warnings')).not.toContainText('own dark schemes');
    await expect(page.getByTestId('zip-warnings')).toContainText('export again from Material Theme Builder with the same seed colour');

    // A hue match exists, so the export's own plain dark schemes are not offered as well.
    await expect(page.getByTestId('zip-suggestions-hue').getByRole('button')).toHaveText(['purple-dt (#D0BCFF)']);
    await expect(page.getByTestId('zip-suggestions-export')).toHaveCount(0);

    await page.getByTestId('zip-suggest-purple-dt').click();
    await expect(form.getByLabel('Dark scheme')).toHaveValue('purple-dt');
    await expect(page.getByTestId('zip-warnings')).toBeEmpty();
    await expect(page.getByTestId('zip-suggestions')).toHaveCount(0);

    await submit(page, FORM, 'Convert and import', /converted and imported/);
    await expect(page.getByTestId('form-status').filter({ hasText: 'Check before you publish' })).toHaveCount(0);
  });

  test('a file that is not an export is explained on the field, and nothing is imported', async ({ page }) => {
    await page.goto(`${host('zipco')}/tenant-ds`);
    const form = (await startForm(page, FORM));
    await form.getByLabel('Export (.zip)').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('this is not a zip') });
    await expect(form.getByText('cannot be read as a zip')).toBeVisible();
  });
});
