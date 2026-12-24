// @vitest-environment jsdom
/**
 * Two older client components in a DOM: a themes-gallery card (its status, its colours and the preview it loads
 * only when opened) and the mapping form (its rows, its choices, the errors it shows).
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThemeEntry } from '../src/server/themes';
import { acme } from './helpers';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/tenant-ds',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../src/app/tenant-ds/actions', () => {
  const idle = async () => ({ status: 'idle' as const });
  return Object.fromEntries(['createTenantAction', 'updateTenantAction', 'deleteTenantAction', 'startFromTemplateAction', 'startFromSeedAction', 'importDtcgAction', 'importExportZipAction', 'inspectExportZipAction', 'importShadcnAction', 'saveMappingAction', 'applyAllFixesAction', 'applyFixAction', 'uploadFontAction', 'publishAction', 'rollbackAction', 'previewSeedAction', 'addEmbedOriginAction', 'removeEmbedOriginAction', 'issueEmbedKeyAction', 'revokeEmbedKeyAction', 'saveWidgetAction', 'resetWidgetAction', 'createSystemAction', 'renameSystemAction', 'deleteSystemAction'].map((name) => [name, idle]));
});
vi.mock('../src/app/tenant-ds/preview', () => ({ DesignSystemPreview: ({ label }: { label: string }) => h('div', { 'data-testid': 'preview-stub' }, label) }));

const { ThemeCard } = await import('../src/app/tenant-ds/themes/theme-card');
const { MappingForm } = await import('../src/app/tenant-ds/draft-forms');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const colors = {
  light: { brand: '#1D4ED8', canvas: '#FFFFFF', text: '#111111' },
  dark: { brand: '#93C5FD', canvas: '#0B1020', text: '#F5F5F5' },
};
const entry = (over: Partial<ThemeEntry> = {}): ThemeEntry => ({ tenant: acme, systemId: 'acme', key: 'acme', default: true, version: '1.0.0', own: true, colors, ...over });
const open = (key: string) => {
  const details = screen.getByTestId(`theme-card-${key}`) as HTMLDetailsElement;
  details.open = true;
  fireEvent(details, new Event('toggle'));
};

describe('ThemeCard', () => {
  it('says what the system is: own, built-in, a variant or unavailable', () => {
    render(h(ThemeCard, { entry: entry(), studioUrl: 'http://acme.localhost/tenant-ds' }));
    expect(screen.getByTestId('theme-status-acme').textContent).toBe('Own design system');
    expect(screen.getByTestId('theme-system-acme').textContent).toBe('acme@1.0.0');
    expect(screen.getByTestId('theme-colors-acme-dark')).toBeTruthy();
    cleanup();
    render(h(ThemeCard, { entry: entry({ own: false, systemId: 'default', version: undefined }), studioUrl: '/x' }));
    expect(screen.getByTestId('theme-status-acme').textContent).toBe('Built-in (not published yet)');
    cleanup();
    render(h(ThemeCard, { entry: entry({ default: false, key: 'acme--night', systemId: 'acme--night' }), studioUrl: '/x' }));
    expect(screen.getByTestId('theme-status-acme--night').textContent).toBe('Design system variant');
    cleanup();
    render(h(ThemeCard, { entry: entry({ problem: 'current.json is missing', colors: undefined, version: undefined }), studioUrl: '/x' }));
    expect(screen.getByTestId('theme-status-acme').textContent).toBe('Unavailable');
    expect(screen.getByTestId('theme-problem-acme').textContent).toContain('current.json is missing');
  });

  it('loads the preview from the published files only when opened, once', async () => {
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response(JSON.stringify({}), { status: 200 });
    });
    render(h(ThemeCard, { entry: entry(), studioUrl: '/x' }));
    expect(fetched).toEqual([]);
    open('acme');
    await waitFor(() => expect(screen.getByTestId('preview-stub').textContent).toBe('Acme Corp preview'));
    expect(fetched.sort()).toEqual(['/ds/acme/1.0.0/manifest.json', '/ds/acme/1.0.0/tokens.json']);
    open('acme');
    expect(fetched).toHaveLength(2);
  });

  it('says so when a published file cannot be fetched', async () => {
    vi.stubGlobal('fetch', async () => new Response('no', { status: 404 }));
    render(h(ThemeCard, { entry: entry(), studioUrl: '/x' }));
    open('acme');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('HTTP 404'));
  });
});

describe('MappingForm', () => {
  const rows = [
    { path: 'brand.outline', mapped: 'color.brand.stroke' },
    { path: 'primitive.indigo.600', mapped: '' },
  ];
  const groups = [{ domain: 'color', names: ['color.brand.stroke', 'color.brand.foreground'] }];

  it('lists each source token with its canonical choice, unmapped ones left open', () => {
    render(h(MappingForm, { rows, groups, fieldPrefix: 'map:' }));
    const outline = screen.getByTestId('map-brand.outline') as HTMLSelectElement;
    expect(outline.name).toBe('map:brand.outline');
    expect(outline.value).toBe('color.brand.stroke');
    expect((screen.getByTestId('map-primitive.indigo.600') as HTMLSelectElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Save mapping' })).toBeTruthy();
    expect(outline.querySelectorAll('option')).toHaveLength(3);
  });
});
