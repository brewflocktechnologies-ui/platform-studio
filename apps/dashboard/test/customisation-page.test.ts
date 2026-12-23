/**
 * The Chat Widget Customisation page rendered to HTML with Next's request APIs mocked (as studio-page.test.ts):
 * the form, the live preview's first paint and the snippet, for a tenant with and without a published design system.
 */
import type { ReactElement } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmbedSettingsService } from '../src/server/studio/embed-settings';
import { seedInput } from '../src/server/studio/inputs';
import { defaultWidget } from '../src/server/studio/widget';
import { initech, tempStudio } from './helpers';

const state = vi.hoisted(() => ({ studio: undefined as unknown, embedSettings: undefined as unknown, tenants: undefined as unknown, repository: undefined as unknown, host: 'initech.localhost:3100' }));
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
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/chat-widget-customisation',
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
  publishedSystem: async () => (await import('@brewflocktechnologies-ui/design-tokens/catalog')).findSystem('default'),
  resolvePublished: async (id: string) => ({ systemId: id, version: '1.0.0' }),
}));
vi.mock('../src/server/storage', () => ({
  get tenantRegistry() {
    return state.tenants;
  },
}));

const { default: CustomisationPage } = await import('../src/app/chat-widget-customisation/page');

async function html(element: ReactElement): Promise<string> {
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return new Response(stream).text();
}
const page = async (searchParams: Record<string, string> = {}) => html(await CustomisationPage({ searchParams: Promise.resolve(searchParams) }));

let ctx: ReturnType<typeof tempStudio>;
beforeEach(async () => {
  vi.stubEnv('STUDIO_ENABLED', '1');
  vi.stubEnv('STUDIO_ADMIN_HOST', 'localhost:3100');
  vi.stubEnv('PLATFORM_ORIGIN', 'http://127.0.0.1:3100');
  ctx = tempStudio();
  state.studio = ctx.studio;
  state.tenants = ctx.tenants;
  state.repository = ctx.repository;
  state.embedSettings = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: true });
  state.host = 'initech.localhost:3100';
  await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
});
afterEach(() => {
  vi.unstubAllEnvs();
  ctx.cleanup();
});

describe('Chat Widget Customisation', () => {
  it('renders the form, the preview and the snippet with the tenant’s defaults', async () => {
    const markup = await page();
    expect(markup).toContain('data-testid="customisation-page"');
    expect(markup).toContain('aria-label="Chat widget"');
    expect(markup).toContain('on <span class="font-monospace">initech.localhost</span>');
    expect(markup).toContain('name="system" value="initech"');
  });

  it('edits the tenant’s own system once it is published', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    expect(await page()).toContain('name="system" value="initech"');
  });

  it('shows what was saved for the tenant', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    const widget = defaultWidget();
    widget.chat = { ...widget.chat, brand: 'Initech Help' };
    await (state.embedSettings as ReturnType<typeof createEmbedSettingsService>).saveWidget(tenant, widget);
    expect(await page()).toContain('Initech Help');
  });

  it('offers a picker once the tenant has a second published system, and a variant follows the default until saved', async () => {
    const tenant = (await ctx.tenants.find(initech.host))!;
    const seed = seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' });
    await ctx.studio.startDraft(tenant, tenant.id, seed);
    await ctx.studio.publish(tenant, tenant.id, 'minor');
    await ctx.studio.createSystem(tenant, 'night', 'Night');
    await ctx.studio.startDraft(tenant, 'initech--night', seed);
    await ctx.studio.publish((await ctx.tenants.find(initech.host))!, 'initech--night', 'minor');
    const own = await page();
    expect(own).toContain('data-testid="system-selector"');
    expect(own).toContain('data-testid="system-option-initech--night"');
    const variant = await page({ system: 'initech--night' });
    expect(variant).toContain('name="system" value="initech--night"');
    expect(variant).toContain('data-testid="chat-widget-follows"');
  });

  it('is a 404 on a host that is not a tenant, and for a system the tenant does not own', async () => {
    await expect(page({ system: 'acme--dark' })).rejects.toThrow('NEXT_NOT_FOUND');
    state.host = 'unknown.localhost:3100';
    await expect(page()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
