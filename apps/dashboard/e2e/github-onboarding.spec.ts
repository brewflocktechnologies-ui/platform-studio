/**
 * The golden flow for a new tenant (docs/onboarding/GOLDEN-FLOW.md), end to end with the GitHub
 * (Primer) inputs committed under docs/onboarding/github/inputs, plus the progress registry viewer
 * (docs/onboarding/progress). Runs on `next start` with the temp store from playwright.config.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { brandFill, showStep, startForm } from './studio-helpers';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { E2E_EMBED_HOST_PORT, E2E_PLATFORM_ORIGIN } from '../playwright.config';
import { host, onboard, publish, rgb, submit, tokensOf } from './studio-helpers';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'onboarding');
const INPUTS = join(DOCS, 'github', 'inputs');
const PROGRESS = join(DOCS, 'progress');
const TENANT = 'github';
const ALLOWED_ORIGIN = `http://localhost:${E2E_EMBED_HOST_PORT}`;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

test.use({ colorScheme: 'light' });

const bodyBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const background = (page: Page, testId: string) => page.getByTestId(testId).first().evaluate((el) => getComputedStyle(el).backgroundColor);

test.describe('GitHub tenant: the golden flow', () => {
  test.describe.configure({ mode: 'serial', timeout: 90_000 });

  test('(phases 2-4) register, import the committed Primer files, pass the gate with nothing to map, publish 1.0.0', async ({ page }) => {
    await onboard(page, TENANT, 'GitHub');
    await page.goto(`${host(TENANT)}/tenant-ds`);
    await showStep(page, 'draft');
    await expect(page.getByTestId('no-draft')).toBeVisible();

    const form = (await startForm(page, 'Import DTCG tokens'));
    await form.getByLabel('Light tokens (.json)').setInputFiles(join(INPUTS, 'light.tokens.json'));
    await form.getByLabel('Dark tokens (.json)').setInputFiles(join(INPUTS, 'dark.tokens.json'));
    await submit(page, 'Import DTCG tokens', 'Import tokens', /^DTCG tokens imported/);

    // Every name in the inputs is canonical: no mapping, no errors, no warnings, and the gate passes as is.
    await expect(page.getByTestId('gate-status')).toHaveText('The draft passes the publish gate.');
    await expect(page.getByTestId('diagnostics-danger')).toHaveCount(0);
    await expect(page.getByTestId('diagnostics-warning')).toHaveCount(0);
    await expect(page.locator('[data-testid^="map-"]')).toHaveCount(0);
    await showStep(page, 'preview');
    await expect(page.getByTestId('draft-preview').getByTestId('preview-light').getByTestId('preview-react-primary')).toBeVisible();

    await publish(page, '1.0.0');
    await expect(page.getByTestId('version-1.0.0')).toContainText('Current');
    const tokens = tokensOf(TENANT, '1.0.0');
    expect(tokens.light['color.brand.background']).toBe('#1F883D');
    expect(tokens.dark['color.brand.background']).toBe('#248636');
    expect(tokens.dark['color.surface.canvas']).toBe('#0D1117');
    expect(tokens.light['radius.control']).toBe('6px');
  });

  test('(phase 6) the host renders the GitHub tokens in light and dark, with no accessibility violations', async ({ page, context }) => {
    const tokens = tokensOf(TENANT, '1.0.0');
    const scan = async (path: string) => {
      await page.goto(`${host(TENANT)}${path}`);
      expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations, path).toEqual([]);
    };

    await page.goto(`${host(TENANT)}/`);
    await expect(page.locator('html')).toHaveAttribute('data-ds-system', TENANT);
    await expect(page.locator('html')).toHaveAttribute('data-ds-mode', 'light');
    await expect(page.locator(`link[rel=stylesheet][href="/ds/${TENANT}/1.0.0/tokens.css"]`)).toHaveCount(1);
    await expect(page.getByTestId('tenant-name')).toHaveText('GitHub');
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

  test('(phase 5) the chat panel is framed only by the origins the tenant allows, and the snippet names the tenant system', async ({ page, request }) => {
    const panel = () => request.get(`${E2E_PLATFORM_ORIGIN}/embed/v1/panel.html?system=${TENANT}`);
    // No origin allowed yet: nobody may frame the panel.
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

// ---------------------------------------------------------------------------------------------
// The progress registry viewer. It is a static page that polls registry.jsonl, so the tests serve it
// from a fake origin whose registry file they control.

const VIEWER = readFileSync(join(PROGRESS, 'index.html'), 'utf8');
const SITE = 'http://progress.test';

let tick = 0;
interface Ev {
  agent: string;
  phase: number;
  status: string;
  task?: string;
  message?: string;
  run?: string;
}
const line = (e: Ev) =>
  JSON.stringify({
    ts: new Date(Date.UTC(2026, 10, 21, 9, 0, tick++)).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    runId: e.run ?? 'run-a',
    agentId: e.agent,
    role: e.agent.replace(/-\d+$/, ''),
    phase: e.phase,
    task: e.task ?? 'Work',
    status: e.status,
    ...(e.message ? { message: e.message } : {}),
  });

/**
 * Serves the viewer and a registry whose text the test can change; a missing registry is a 404.
 * `polls()` is how many times the registry has been requested so far.
 */
async function serve(page: Page, registry: { text: string | undefined }) {
  let polls = 0;
  await page.route(`${SITE}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/index.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: VIEWER });
    if (path === '/registry.jsonl') polls++;
    if (path === '/registry.jsonl' && registry.text !== undefined) return route.fulfill({ contentType: 'application/x-ndjson', body: registry.text });
    return route.fulfill({ status: 404, body: 'not found' });
  });
  return { polls: () => polls };
}

test.describe('progress registry viewer', () => {
  test.beforeEach(() => {
    tick = 0;
  });

  test('folds events into phases and an agent registry, and shows appended events on its next poll', async ({ page }) => {
    const registry = {
      text: [
        line({ agent: 'token-converter-1', phase: 1, status: 'started', task: 'Convert primer.zip' }),
        line({ agent: 'studio-operator-1', phase: 3, status: 'started' }),
        line({ agent: 'tenant-registrar-1', phase: 2, status: 'started' }),
        line({ agent: 'tenant-registrar-1', phase: 2, status: 'blocked', message: 'waiting for the admin host' }),
      ].join('\n') + '\n',
    };
    await serve(page, registry);
    await page.goto(`${SITE}/index.html`);

    await expect(page.getByTestId('source-status')).toContainText('Live: polling registry.jsonl');
    await expect(page.getByTestId('agent-token-converter-1')).toHaveAttribute('data-status', 'started');
    await expect(page.getByTestId('agent-token-converter-1')).toContainText('Convert primer.zip');
    await expect(page.getByTestId('agent-tenant-registrar-1')).toContainText('waiting for the admin host');
    await expect(page.getByTestId('phase-0')).toHaveAttribute('data-state', 'pending');
    await expect(page.getByTestId('phase-1')).toHaveAttribute('data-state', 'active');
    await expect(page.getByTestId('phase-2')).toHaveAttribute('data-state', 'blocked');
    await expect(page.getByTestId('summary')).toHaveText('3 agent(s): 2 working, 1 blocked, 0 completed, 0 failed.');
    await expect(page.getByTestId('timeline-item')).toHaveCount(4);

    registry.text += [line({ agent: 'token-converter-1', phase: 1, status: 'completed' }), line({ agent: 'studio-operator-1', phase: 3, status: 'failed', message: 'gate failed' })].join('\n') + '\n';
    await expect(page.getByTestId('phase-1')).toHaveAttribute('data-state', 'done', { timeout: 10_000 });
    await expect(page.getByTestId('phase-3')).toHaveAttribute('data-state', 'failed');
    await expect(page.getByTestId('agent-studio-operator-1')).toHaveAttribute('data-status', 'failed');
    await expect(page.getByTestId('summary')).toHaveText('3 agent(s): 0 working, 1 blocked, 1 completed, 1 failed.');
    await expect(page.getByTestId('timeline-item')).toHaveCount(6);
    // The timeline is newest first.
    await expect(page.getByTestId('timeline-item').first()).toContainText('gate failed');
  });

  test('shows event text as plain text, and skips malformed lines instead of failing', async ({ page }) => {
    const xss = '<img src=x onerror="window.__xss=1">';
    const registry = {
      text: [
        line({ agent: 'intake-analyst-1', phase: 0, status: 'started', task: '<b>bold task</b>', message: xss }),
        'this is not json',
        JSON.stringify({ agentId: 'x-1', status: 'exploded', ts: '2026-11-21T09:00:00Z' }),
        JSON.stringify({ agentId: 'y-1', status: 'started', ts: 'yesterday' }),
        '',
        line({ agent: 'intake-analyst-1', phase: 0, status: 'progress', message: 'second event' }),
      ].join('\n'),
    };
    await serve(page, registry);
    await page.goto(`${SITE}/index.html`);

    await expect(page.getByTestId('agent-intake-analyst-1')).toBeVisible();
    await expect(page.getByTestId('timeline-item')).toHaveCount(2);
    await expect(page.getByText(xss)).toBeVisible();
    await expect(page.getByText('<b>bold task</b>').first()).toBeVisible();
    await expect(page.locator('main img, main b')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(page.getByTestId('skipped-lines')).toContainText('3 line(s) skipped');
    await expect(page.getByTestId('skipped-lines')).toContainText('line 2 (not valid JSON)');
    await expect(page.getByTestId('skipped-lines')).toContainText('line 3 (unknown status)');
    await expect(page.getByTestId('skipped-lines')).toContainText('line 4 (ts is not a valid time)');
  });

  test('filters by run, and stops and resumes polling', async ({ page }) => {
    const registry = {
      text: [line({ agent: 'a-1', phase: 0, status: 'started', run: 'run-a' }), line({ agent: 'b-1', phase: 0, status: 'started', run: 'run-b' })].join('\n') + '\n',
    };
    const served = await serve(page, registry);
    await page.clock.install(); // time still runs; `runFor` moves it on without waiting
    await page.goto(`${SITE}/index.html`);
    await expect(page.getByTestId('agent-a-1')).toBeVisible();
    await expect(page.getByTestId('agent-b-1')).toBeVisible();

    await page.getByTestId('run-filter').selectOption('run-b');
    await expect(page.getByTestId('agent-a-1')).toHaveCount(0);
    await expect(page.getByTestId('agent-b-1')).toBeVisible();
    await page.getByTestId('run-filter').selectOption('');

    await page.getByRole('button', { name: 'Pause polling' }).click();
    await expect(page.getByTestId('source-status')).toContainText('Paused');
    registry.text += line({ agent: 'c-1', phase: 0, status: 'started' }) + '\n';
    const pollsBefore = served.polls();
    await page.clock.runFor(3600); // longer than one poll interval
    expect(served.polls()).toBe(pollsBefore);
    await expect(page.getByTestId('agent-c-1')).toHaveCount(0);

    await page.getByRole('button', { name: 'Resume polling' }).click();
    await expect(page.getByTestId('agent-c-1')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('source-status')).toContainText('Live');
  });

  test('says so when the registry cannot be fetched, and keeps the last good read through a failed poll', async ({ page }) => {
    const registry: { text: string | undefined } = { text: undefined };
    await serve(page, registry);
    await page.clock.install(); // time still runs; `runFor` moves it on without waiting
    await page.goto(`${SITE}/index.html`);
    await expect(page.getByTestId('source-status')).toHaveText('Cannot read registry.jsonl from here');
    await expect(page.getByTestId('banner')).toBeVisible();
    await expect(page.getByText('No agent has logged an event yet.')).toBeVisible();

    registry.text = line({ agent: 'a-1', phase: 0, status: 'started' }) + '\n';
    await expect(page.getByTestId('agent-a-1')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('banner')).toBeHidden();

    // A transient failure: the next poll fails, and the page must not blank.
    const failedPoll = page.waitForResponse((r) => new URL(r.url()).pathname === '/registry.jsonl' && r.status() === 404);
    registry.text = undefined;
    await page.clock.runFor(3600);
    await failedPoll;
    await expect(page.getByTestId('agent-a-1')).toBeVisible();
    await expect(page.getByTestId('source-status')).toContainText('Live');
  });

  test('opened from disk (file://) it falls back to loading the file, and renders the committed registry', async ({ page }) => {
    await page.goto(pathToFileURL(join(PROGRESS, 'index.html')).href);
    await expect(page.getByTestId('source-status')).toHaveText('Cannot read registry.jsonl from here');
    await expect(page.getByTestId('banner')).toContainText('file://');

    await page.getByTestId('file-input').setInputFiles(join(PROGRESS, 'registry.jsonl'));
    await expect(page.getByTestId('source-status')).toHaveText('Static: showing registry.jsonl');
    await expect(page.getByTestId('agent-token-converter-1')).toHaveAttribute('data-status', 'completed');
    await expect(page.getByTestId('phase-0')).toHaveAttribute('data-state', 'done');
    await expect(page.getByTestId('phase-1')).toHaveAttribute('data-state', 'done');
    await expect(page.getByRole('button', { name: /polling/ })).toBeHidden();
    await expect(page.getByTestId('skipped-lines')).toHaveText('');
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`has no accessibility violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const registry = {
        text: [
          line({ agent: 'intake-analyst-1', phase: 0, status: 'completed' }),
          line({ agent: 'token-converter-1', phase: 1, status: 'started' }),
          line({ agent: 'tenant-registrar-1', phase: 2, status: 'blocked', message: 'waiting' }),
          line({ agent: 'studio-operator-1', phase: 3, status: 'failed', message: 'gate failed' }),
        ].join('\n') + '\n',
      };
      await serve(page, registry);
      await page.goto(`${SITE}/index.html`);
      await expect(page.getByTestId('agent-studio-operator-1')).toBeVisible();
      expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations).toEqual([]);
    });
  }
});
