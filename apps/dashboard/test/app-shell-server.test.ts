/**
 * The root layout, the themes gallery and the last-resort error page rendered to HTML with the server's
 * lookups stubbed: what a first paint holds on the admin host, on a tenant's host and where the Studio is closed.
 */
import { renderToReadableStream } from 'react-dom/server';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const s = vi.hoisted(() => ({
  studioTenant: { id: 'initech' } as { id: string } | undefined,
  tenants: [{ id: 'platform', name: 'Platform', host: 'localhost' }, { id: 'initech', name: 'Initech', host: 'initech.localhost' }],
  fontFaces: '' as string,
  admin: true,
  host: 'localhost:3100',
  proto: undefined as string | undefined,
  themes: [] as unknown[],
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: s.host, ...(s.proto ? { 'x-forwarded-proto': s.proto } : {}) }) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  usePathname: () => '/tenant-ds',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: unknown }) => ({ type: 'a', props: { href, children }, key: null, ref: null, $$typeof: Symbol.for('react.transitional.element') }) }));
vi.mock('../src/server/design-systems', () => ({
  tenantRegistry: { all: async () => s.tenants },
  store: {},
  resolvePublished: async (id: string) => ({ systemId: id, version: '1.2.3' }),
}));
vi.mock('../src/server/published-font', () => ({ publishedFontFaces: async () => s.fontFaces }));
vi.mock('../src/server/request', () => ({
  requestTenant: async () => ({ id: 'initech', name: 'Initech Inc', host: 'initech.localhost' }),
  requestModePreference: async () => 'system',
  requestSystemId: async () => 'initech',
}));
vi.mock('../src/server/studio-access', () => ({
  findStudioTenant: async () => s.studioTenant,
  studioTenant: async () => s.studioTenant,
  isStudioAdminRequest: async () => s.admin,
}));
vi.mock('../src/server/themes', () => ({ listThemes: async () => s.themes }));
vi.mock('../src/app/tenant-ds/themes/theme-card', () => ({ ThemeCard: ({ studioUrl }: { studioUrl: string }) => ({ type: 'li', props: { 'data-url': studioUrl }, key: null, ref: null, $$typeof: Symbol.for('react.transitional.element') }) }));

const { default: RootLayout } = await import('../src/app/layout');
const { default: ThemesPage } = await import('../src/app/tenant-ds/themes/page');
const { default: GlobalError } = await import('../src/app/global-error');

async function html(element: ReactElement | Promise<ReactElement>): Promise<string> {
  const stream = await renderToReadableStream(await element);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
}
const child = { type: 'p', props: { children: 'page body' }, key: null, ref: null, $$typeof: Symbol.for('react.transitional.element') } as unknown as ReactElement;

beforeEach(() => {
  s.studioTenant = { id: 'initech' };
  s.fontFaces = '';
  s.admin = true;
  s.host = 'localhost:3100';
  s.proto = undefined;
  s.themes = [];
});

describe('the root layout', () => {
  it('themes the first paint and offers the Studio and its links (the tenant switcher is switched off)', async () => {
    const markup = await html(RootLayout({ children: child }));
    expect(markup).toContain('/ds/initech/1.2.3');
    expect(markup).toContain('data-testid="tenant-name"');
    expect(markup).toContain('Initech Inc');
    expect(markup).toContain('href="/tenant-ds"');
    // The admin host opens on the tenant list, where the widget link is not shown yet (a tenant's own host shows it).
    expect(markup).not.toContain('href="/chat-widget-customisation"');
    s.admin = false;
    expect(await html(RootLayout({ children: child }))).toContain('href="/chat-widget-customisation"');
    s.admin = true;
    expect(markup).toContain('Tenant Design System');
    expect(markup).not.toContain('data-testid="tenant-switcher"');
    expect(markup).toContain('dataset.js');
    expect(markup).toContain('page body');
    expect(markup).not.toContain('data-testid="tenant-font-face"');
  });
  it('adds the tenant’s web fonts when its version has some', async () => {
    s.fontFaces = '@font-face{font-family:X}';
    expect(await html(RootLayout({ children: child }))).toContain('data-testid="tenant-font-face"');
  });
  it('shows no Studio links where the Studio is closed, and no switcher for a single tenant', async () => {
    s.studioTenant = undefined;
    const closed = await html(RootLayout({ children: child }));
    expect(closed).not.toContain('href="/tenant-ds"');
    expect(closed).not.toContain('data-testid="tenant-switcher"');
    s.studioTenant = { id: 'initech' };
    s.tenants = [s.tenants[0]!];
    expect(await html(RootLayout({ children: child }))).not.toContain('data-testid="tenant-switcher"');
    s.tenants = [{ id: 'platform', name: 'Platform', host: 'localhost' }, { id: 'initech', name: 'Initech', host: 'initech.localhost' }];
  });
});

describe('the themes gallery', () => {
  const entry = (tenantId: string, systemId: string, isDefault: boolean) => ({ key: systemId, tenant: { id: tenantId, host: `${tenantId}.localhost` }, systemId, default: isDefault });
  it('counts tenants and extra systems and links each card to its Studio on the admin port', async () => {
    s.themes = [entry('initech', 'initech', true), entry('initech', 'initech--dark', false), entry('globex', 'globex', true)];
    s.proto = 'https';
    const markup = await html(ThemesPage());
    expect(markup).toContain('2 tenants, 1 extra design system.');
    expect(markup).toContain('data-url="https://initech.localhost:3100/tenant-ds"');
    expect(markup).toContain('data-url="https://initech.localhost:3100/tenant-ds?system=initech--dark"');
  });
  it('says tenant and systems in the singular and plural, and links without a port', async () => {
    s.themes = [entry('initech', 'initech', true), entry('initech', 'a', false), entry('initech', 'b', false)];
    s.host = 'admin.example.com';
    const markup = await html(ThemesPage());
    expect(markup).toContain('1 tenant, 2 extra design systems.');
    expect(markup).toContain('data-url="http://initech.localhost/tenant-ds"');
  });
  it('is a 404 off the admin host', async () => {
    s.admin = false;
    await expect(ThemesPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});

describe('the last-resort error page', () => {
  it('renders its own document with a retry button', async () => {
    const markup = await html(GlobalError({ reset: () => undefined }));
    expect(markup).toContain('Something went wrong');
    expect(markup).toContain('Try again');
  });
});
