/**
 * Update and delete, end to end on `next start` (see playwright.config.ts): a tenant renames and deletes a design system
 * in its Studio, and the platform admin host edits and deletes the tenant itself. Deleting asks for the id typed back,
 * and removes the published files from the store. Serial: the steps build on one tenant (`vertex`), onboarded here.
 */
import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { E2E_PORT, E2E_STORE_ROOT } from '../playwright.config';
import { host, onboard, publish, submit, startForm, showStep, showTenants } from './studio-helpers';

const TENANT = 'vertex';
const VARIANT = `${TENANT}--night`;

test.describe.configure({ mode: 'serial', timeout: 90_000 });
test.use({ colorScheme: 'light' });

const published = (id: string) => existsSync(join(E2E_STORE_ROOT, id, 'current.json'));

test('a tenant renames a design system, then deletes it: the selector, the files and the page are gone', async ({ page }) => {
  await onboard(page, TENANT, 'Vertex');
  await page.goto(`${host(TENANT)}/tenant-ds`);

  // The tenant's own system is named after the tenant and removed with it: no rename or delete form here.
  await expect(page.getByTestId('manage-system')).toHaveCount(0);
  await expect(page.getByTestId('system-delete-form')).toHaveCount(0);

  await (await startForm(page, 'Brand basics')).locator('input[name=primary]').fill('#0f766e');
  await submit(page, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');
  await publish(page, '1.0.0');

  await showStep(page, 'systems');
  const create = page.getByRole('form', { name: 'New design system' });
  await create.getByTestId('new-system-name').fill('night');
  await create.getByTestId('new-system-label').fill('Night');
  await create.getByTestId('new-system-submit').click();
  await expect(page).toHaveURL(new RegExp(`/tenant-ds\\?system=${VARIANT}$`));
  // Until it is published the variant is a draft: the selector still lists it, from any system's page.
  await page.goto(`${host(TENANT)}/tenant-ds`);
  await expect(page.getByTestId(`system-option-${VARIANT}`)).toHaveText('Night (draft)');
  // Load the variant's page afresh: the client-side navigation keeps the default's form statuses ("Published 1.0.0").
  await page.goto(`${host(TENANT)}/tenant-ds?system=${VARIANT}`);
  await expect(page.getByTestId('editing-system')).toContainText(VARIANT);
  await showStep(page, 'publish');
  await expect(page.getByText('Nothing published from the Studio yet.')).toBeVisible();
  await (await startForm(page, 'Brand basics')).locator('input[name=primary]').fill('#7c3aed');
  await submit(page, 'Brand basics', 'Use these basics', 'Draft generated from your brand basics.');
  await publish(page, '1.0.0');
  expect(published(VARIANT)).toBe(true);

  // Rename: the selector shows the new label, the id does not change.
  await showStep(page, 'systems');
  const rename = page.getByTestId('system-rename-form');
  // (An empty label never reaches the server: the browser's own required check stops it.)
  await rename.getByTestId('system-rename-label').fill('x'.repeat(61));
  await rename.getByTestId('system-rename-submit').click();
  await expect(rename.getByText('Use 1–60 characters without control characters.')).toBeVisible();
  await rename.getByTestId('system-rename-label').fill('Midnight');
  await rename.getByTestId('system-rename-submit').click();
  await expect(rename.getByRole('status')).toContainText('Renamed to Midnight');
  await expect(page.getByTestId(`system-option-${VARIANT}`)).toHaveText('Midnight');

  // Delete asks for the id typed back; a wrong one deletes nothing.
  const del = page.getByTestId('system-delete-form');
  await del.getByTestId('system-delete-confirm').fill('night');
  await del.getByTestId('system-delete-submit').click();
  await expect(del.getByText(`Type ${VARIANT} to confirm.`)).toBeVisible();
  expect(published(VARIANT)).toBe(true);

  await del.getByTestId('system-delete-confirm').fill(VARIANT);
  await del.getByTestId('system-delete-submit').click();
  await expect(page).toHaveURL(/\/tenant-ds$/);
  await expect(page.getByTestId('system-selector')).toHaveCount(0);
  expect(published(VARIANT)).toBe(false);
  expect(existsSync(join(E2E_STORE_ROOT, VARIANT))).toBe(false);
  expect((await page.request.get(`/ds/${VARIANT}/current.json`)).status()).toBe(404);
  expect((await page.goto(`${host(TENANT)}/tenant-ds?system=${VARIANT}`))!.status()).toBe(404);

  // The default system is untouched, and the name can be used again.
  expect(published(TENANT)).toBe(true);
  await page.goto(`${host(TENANT)}/tenant-ds`);
  await showStep(page, 'publish');
  await expect(page.getByTestId('version-1.0.0')).toContainText('Current');
});

test('the admin host edits a tenant: name and host change, the id and its design system do not', async ({ page }) => {
  await page.goto('/tenant-ds');
  await showTenants(page);
  await page.getByTestId(`tenant-edit-open-${TENANT}`).click();
  const edit = page.getByTestId(`tenant-edit-${TENANT}`);
  await edit.getByLabel('Host').fill('initech.localhost');
  await edit.getByLabel('Name').fill('x'.repeat(81));
  await edit.getByRole('button', { name: 'Save Vertex' }).click();
  await expect(edit.getByText('Use 1–80 characters without control characters.')).toBeVisible();

  await edit.getByLabel('Name').fill('Vertex Labs');
  await edit.getByLabel('Host').fill('vertexlabs.localhost');
  await edit.getByRole('button', { name: 'Save Vertex' }).click();
  await expect(page.getByTestId('tenant-list')).toContainText('vertexlabs.localhost');
  await expect(page.getByTestId('tenant-list')).toContainText('Vertex Labs');
  await expect(page.getByTestId('tenant-list')).not.toContainText(`${TENANT}.localhost`);

  // Its Studio is on the new host now, rendering the same design system; the old host is no tenant.
  expect((await page.goto(`http://vertexlabs.localhost:${E2E_PORT}/tenant-ds`))!.status()).toBe(200);
  await expect(page.getByTestId('version-1.0.0')).toContainText('Current');
  expect((await page.goto(`${host(TENANT)}/tenant-ds`))!.status()).toBe(404);
});

test('the admin host deletes a tenant, with everything it owns, after the id is typed back; Platform cannot be deleted', async ({ page }) => {
  await page.goto('/tenant-ds');
  await showTenants(page);
  await page.getByTestId('tenant-delete-open-platform').click();
  await expect(page.getByTestId('tenant-delete-refused-platform')).toContainText('part of the platform');
  await expect(page.getByTestId('tenant-delete-platform')).toHaveCount(0);
  // Escape closes the popup.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByTestId(`tenant-delete-open-${TENANT}`).click();
  const del = page.getByTestId(`tenant-delete-${TENANT}`);
  await del.getByLabel(`Type ${TENANT} to confirm`).fill('Vertex Labs');
  await del.getByRole('button', { name: 'Delete Vertex Labs' }).click();
  await expect(del.getByText(`Type ${TENANT} to confirm.`)).toBeVisible();
  expect(published(TENANT)).toBe(true);

  await del.getByLabel(`Type ${TENANT} to confirm`).fill(TENANT);
  await del.getByRole('button', { name: 'Delete Vertex Labs' }).click();
  await expect(page.getByTestId(`tenant-delete-open-${TENANT}`)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('tenant-list')).not.toContainText('vertexlabs.localhost');

  expect(existsSync(join(E2E_STORE_ROOT, TENANT))).toBe(false);
  expect((await page.goto(`http://vertexlabs.localhost:${E2E_PORT}/tenant-ds`))!.status()).toBe(404);
  expect((await page.request.get(`/ds/${TENANT}/current.json`)).status()).toBe(404);
});
