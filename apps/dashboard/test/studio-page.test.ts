/**
 * The Studio page rendered to HTML with Next's request APIs mocked (the actions test's way): the admin host's
 * stepper with the tenants step, a tenant's stepper that starts at its design systems, another tenant named by
 * `?tenant=`, a published and a failing draft. Rendered on the server, so what is checked is the first paint.
 */
import { renderToReadableStream } from 'react-dom/server';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmbedSettingsService } from '../src/server/studio/embed-settings';
import { importInput, seedInput } from '../src/server/studio/inputs';
import { fixture, initech, tempStudio, woff2Bytes } from './helpers';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const state = vi.hoisted(() => ({ studio: undefined as unknown, embedSettings: undefined as unknown, tenants: undefined as unknown, repository: undefined as unknown, store: undefined as unknown, host: 'initech.localhost:3100' }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: state.host }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
  // The client components render on the server here: no router, no address.
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/tenant-ds',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../src/server/design-systems', () => ({
  get studio() {
    return state.studio;
  },
  get tenantRegistry() {
    return state.tenants;
  },
  get embedSettings() {
    return state.embedSettings;
  },
  get repository() {
    return state.repository;
  },
  get store() {
    return state.store;
  },
  embedRegistry: { byId: async () => undefined },
  resolvePublished: async (id: string) => ({ systemId: id, version: '1.0.0' }),
}));
vi.mock('../src/server/storage', () => ({
  get tenantRegistry() {
    return state.tenants;
  },
}));

const ADMIN_HOST = 'localhost:3100';
const { default: StudioPage } = await import('../src/app/tenant-ds/page');

async function html(element: ReactElement | Promise<ReactElement>): Promise<string> {
  const stream = await renderToReadableStream(await element);
  await stream.allReady;
  return new Response(stream).text();
}
const page = (searchParams: Record<string, string> = {}) => html(StudioPage({ searchParams: Promise.resolve(searchParams) }));

let ctx: ReturnType<typeof tempStudio>;
beforeEach(async () => {
  vi.stubEnv('STUDIO_ENABLED', '1');
  vi.stubEnv('STUDIO_ADMIN_HOST', ADMIN_HOST);
  vi.stubEnv('PLATFORM_ORIGIN', 'http://127.0.0.1:3100');
  ctx = tempStudio();
  state.studio = ctx.studio;
  state.tenants = ctx.tenants;
  state.repository = ctx.repository;
  state.store = ctx.store;
  state.embedSettings = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: true });
  state.host = 'initech.localhost:3100';
  await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
});
afterEach(() => {
  vi.unstubAllEnvs();
  ctx.cleanup();
});

const stepIds = (markup: string) => [...markup.matchAll(/data-testid="wizard-([a-z]+)"/g)].map((m) => m[1]).filter((id) => !['steps', 'back', 'next'].includes(id));
const hiddenSteps = (markup: string) => [...markup.matchAll(/data-step="([a-z]+)" hidden/g)].map((m) => m[1]);

describe('a tenant host', () => {
  it('starts at its design systems, with no Tenant step and no draft yet', async () => {
    const markup = await page();
    expect(stepIds(markup)).toEqual(['systems', 'start', 'draft', 'contrast', 'font', 'preview', 'publish', 'embed']);
    expect(hiddenSteps(markup)).not.toContain('systems');
    expect(hiddenSteps(markup)).toContain('start');
    expect(markup).toContain('No draft yet');
    expect(markup).not.toContain('Editing the design system');
  });

  it('opens the step named in the address, and sends the others hidden', async () => {
    const markup = await page({ step: 'publish' });
    expect(hiddenSteps(markup)).toContain('systems');
    expect(hiddenSteps(markup)).not.toContain('publish');
  });

  it('shows the checks of a draft, the way to publish, and a version once published', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    const drafted = await page();
    expect(drafted).toContain('The draft passes the publish gate.');
    expect(drafted).toContain('data-testid="publish"');
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    const published = await page();
    expect(published).toContain('data-testid="version-1.0.0"');
  });

  it('lists every token of the draft with its light and dark value on the Contrast step', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    const compiled = (await ctx.studio.compileDraft(tenant, tenant.id))!.result.system!;
    const markup = await page();
    const rows = markup.match(/data-testid="token-row"/g) ?? [];
    expect(rows).toHaveLength(Object.keys({ ...compiled.tokens.light, ...compiled.tokens.dark }).length);
    // A colour appears as a swatch with its value in each mode; the name is the canonical one.
    expect(markup).toContain('color.brand.background');
    expect(markup).toContain(compiled.tokens.light['color.brand.background']);
    expect(markup).toContain(compiled.tokens.dark['color.brand.foreground']);
    expect(markup).toContain('All tokens (');
  });

  it('blocks publishing for a draft that fails the contrast gate, and says which step', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, importInput('shadcn', { format: 'shadcn-css', css: fixture('shadcn-low-contrast.css') }, 'default'));
    const markup = await page();
    expect(markup).toContain('The draft does not pass the publish gate yet.');
    expect(markup).toContain('data-testid="publish-blockers"');
    expect(markup).toContain('Publishing is blocked');
  });

  it('lists a second design system once there is one, and edits it from ?system=', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.createSystem(tenant, 'night', 'Night');
    const markup = await page({ system: 'initech--night' });
    expect(markup).toContain('data-testid="system-selector"');
    expect(markup).toContain('data-testid="editing-system"');
    expect(markup).toContain('data-testid="manage-system"');
  });

  it('is a 404 for a system the tenant does not own, and for a tenant named from a tenant host', async () => {
    await expect(page({ system: 'acme--dark' })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(page({ tenant: 'acme' })).rejects.toThrow('NEXT_NOT_FOUND');
  });
});

describe('what the page shows of a tenant that is further on', () => {
  it('lists the allowed origins, the secrets and the other systems on the Embed card', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    await ctx.studio.createSystem(tenant, 'night', 'Night');
    await ctx.studio.startDraft(tenant, 'initech--night', seedInput({ primary: '#0F766E', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish((await ctx.tenants.find(initech.host))!, 'initech--night', 'minor');
    const embed = state.embedSettings as ReturnType<typeof createEmbedSettingsService>;
    const empty = await page({ step: 'embed' });
    expect(empty).toContain('No origins yet');
    expect(empty).toContain('No active secrets.');
    await embed.addOrigin(tenant, 'https://shop.example.com');
    const { id } = await embed.issueKey(tenant);
    const markup = await page({ step: 'embed' });
    expect(markup).toContain('data-testid="embed-origins"');
    expect(markup).toContain('https://shop.example.com');
    expect(markup).toContain(`data-testid="embed-revoke-${id}"`);
    expect(markup).toContain('data-testid="embed-variants"');
    expect(markup).toContain('data-testid="embed-variant-initech--night"');
  });

  it('says which system the embed id belongs to when a variant is being edited', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    const seed = seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' });
    await ctx.studio.startDraft(tenant, tenant.id, seed);
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    await ctx.studio.createSystem(tenant, 'night', 'Night');
    await ctx.studio.startDraft(tenant, 'initech--night', seed);
    await ctx.studio.publish((await ctx.tenants.find(initech.host))!, 'initech--night', 'minor');
    const markup = await page({ system: 'initech--night', step: 'embed' });
    expect(markup).toContain('is the design system you are editing');
  });

  it('shows the font of a draft that has one', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    await ctx.studio.setFont(tenant, tenant.id, { name: 'Inter Test', fallback: 'humanist', bytes: woff2Bytes() });
    const markup = await page({ step: 'font' });
    expect(markup).toContain('data-testid="draft-font"');
    expect(markup).toContain('Inter Test');
  });

  it('lists earlier versions with a way back, and sends the old chat tab to its own page', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#0F766E', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    const markup = await page({ step: 'publish' });
    expect([...markup.matchAll(/data-testid="version-\d/g)].length).toBe(2);
    expect(markup).toContain('Not current');
    expect(markup).toContain('data-testid="make-current-1.0.0"');
    await expect(page({ tab: 'chat' })).rejects.toThrow('NEXT_REDIRECT:/chat-widget-customisation');
  });

  it('offers the mapping of a draft whose tokens are not canonical, and says how many are unmapped', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    const light = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'figma-light.tokens.json'), 'utf8'));
    await ctx.studio.startDraft(tenant, tenant.id, importInput('dtcg', { format: 'dtcg', modes: { light } }, 'default'));
    const markup = await page({ step: 'mapping' });
    expect(markup).toContain('Choose a canonical slot');
    expect(markup).toContain('not mapped to a canonical slot');
  });

  it('keeps the Studio up when the draft no longer compiles', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const compile = vi.spyOn(ctx.studio, 'compileDraft').mockRejectedValue(new Error('store unreadable'));
    const markup = await page({ step: 'draft' });
    compile.mockRestore();
    log.mockRestore();
    expect(markup).toContain('data-testid="draft-broken"');
  });
});

describe('the admin host', () => {
  beforeEach(() => {
    state.host = ADMIN_HOST;
  });

  it('opens on the tenants alone, each with a link to manage it; Platform\'s own opens the design steps here', async () => {
    const markup = await page();
    expect(stepIds(markup)).toEqual([]);
    expect(markup).toContain('data-testid="tenant-list"');
    expect(markup).toContain('href="http://initech.localhost:3100/tenant-ds"');
    expect(markup).toContain('href="/tenant-ds?step=systems"');
    expect(markup).toContain('Manage tenant');
  });

  it('shows the design steps (without a Tenant step) and the Manage all tenants button once a step is named', async () => {
    const markup = await page({ step: 'systems' });
    expect(stepIds(markup)[0]).toBe('systems');
    expect(markup).not.toContain('data-testid="tenant-list"');
    expect(markup).toContain('data-testid="manage-tenants"');
    expect(markup).toContain('Manage all tenants');
  });

  it('can still be pointed at a tenant by ?tenant=, with a warning and the embed left to its own host', async () => {
    const markup = await page({ tenant: 'initech' });
    expect(markup).toContain('data-testid="editing-tenant"');
    expect(markup).toContain('data-testid="embed-own-host"');
    expect(hiddenSteps(markup)).not.toContain('systems');
  });

  it('leads a tenant that is gone back to the admin page', async () => {
    await expect(page({ tenant: 'nobody' })).rejects.toThrow('NEXT_REDIRECT:/tenant-ds');
  });
});
