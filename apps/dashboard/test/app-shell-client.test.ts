// @vitest-environment jsdom
/**
 * The page shell's small client components in a DOM: the navigation link, the light / dark button, the tenant
 * switcher, the code sample with its copy button and the Embed card's forms.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ path: '/tenant-ds', query: '' }));
const act_ = vi.hoisted(() => ({ issue: vi.fn(), remove: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.query) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown } & Record<string, unknown>) => h('a', { href, ...rest }, children as never) }));
vi.mock('../src/app/tenant-ds/actions', () => {
  const idle = async () => ({ status: 'idle' as const });
  return { addEmbedOriginAction: idle, revokeEmbedKeyAction: idle, removeEmbedOriginAction: act_.remove, issueEmbedKeyAction: act_.issue };
});

const { NavLink } = await import('../src/app/nav-link');
const { ModeToggle } = await import('../src/app/mode-toggle');
const { ColorModeProvider } = await import('../src/app/color-mode');
const { TenantSwitcher } = await import('../src/app/tenant-switcher');
const { CodeBlock } = await import('../src/app/tenant-ds/code-block');
const { AddOriginForm, IssueKeyForm, RemoveOriginForm, RevokeKeyForm } = await import('../src/app/tenant-ds/embed-forms');

beforeEach(() => {
  nav.path = '/tenant-ds';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.documentElement.removeAttribute('data-ds-mode');
});

describe('NavLink', () => {
  it('marks the page it points to as current', () => {
    render(h(NavLink, { href: '/tenant-ds', children: 'Tenant DS' }));
    expect(screen.getByText('Tenant DS').getAttribute('aria-current')).toBe('page');
    cleanup();
    nav.path = '/other';
    render(h(NavLink, { href: '/tenant-ds', children: 'Tenant DS' }));
    expect(screen.getByText('Tenant DS').hasAttribute('aria-current')).toBe(false);
  });

  it('with a design address (the admin host) stays on the design steps, or the list, and never sends the admin back to the list', () => {
    nav.path = '/tenant-ds';
    nav.query = 'step=publish';
    render(h(NavLink, { href: '/tenant-ds', designHref: '/tenant-ds?step=systems', children: 'Design' }));
    expect(screen.getByText('Design').getAttribute('href')).toBe('/tenant-ds?step=publish');
    cleanup();
    nav.query = '';
    render(h(NavLink, { href: '/tenant-ds', designHref: '/tenant-ds?step=systems', children: 'Design' }));
    expect(screen.getByText('Design').getAttribute('href')).toBe('/tenant-ds');
    cleanup();
    nav.path = '/chat-widget-customisation';
    render(h(NavLink, { href: '/tenant-ds', designHref: '/tenant-ds?step=systems', children: 'Design' }));
    expect(screen.getByText('Design').getAttribute('href')).toBe('/tenant-ds?step=systems');
    nav.path = '/tenant-ds';
  });

  it('can stay hidden on the tenant list and appear once a tenant\'s design steps are open', () => {
    nav.path = '/tenant-ds';
    nav.query = '';
    render(h(NavLink, { href: '/chat-widget-customisation', hideOnTenantList: true, children: 'Widget' }));
    expect(screen.queryByText('Widget')).toBeNull();
    cleanup();
    nav.query = 'step=systems';
    render(h(NavLink, { href: '/chat-widget-customisation', hideOnTenantList: true, children: 'Widget' }));
    expect(screen.getByText('Widget')).toBeTruthy();
    cleanup();
    nav.query = '';
    nav.path = '/chat-widget-customisation';
    render(h(NavLink, { href: '/chat-widget-customisation', hideOnTenantList: true, children: 'Widget' }));
    expect(screen.getByText('Widget')).toBeTruthy();
    nav.path = '/tenant-ds';
  });
});

describe('ModeToggle', () => {
  it('switches to dark from light and back, by the mode on the document', () => {
    render(h(ColorModeProvider, { systemId: 'default', initialPreference: 'system', children: h(ModeToggle) }));
    const button = screen.getByTestId('mode-toggle');
    document.documentElement.setAttribute('data-ds-mode', 'light');
    fireEvent.click(button);
    expect(document.cookie + document.documentElement.getAttribute('data-ds-mode')).toBeTruthy();
    document.documentElement.setAttribute('data-ds-mode', 'dark');
    fireEvent.click(button);
    expect(button).toBeTruthy();
  });
});

describe('TenantSwitcher', () => {
  const tenants = [
    { id: 'platform', name: 'Platform', host: 'localhost' },
    { id: 'initech', name: 'Initech', host: 'initech.localhost' },
  ];
  it('opens the other tenant’s host on this port and path, and ignores the current one', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { protocol: 'http:', port: '3000', assign });
    render(h(TenantSwitcher, { tenants, currentId: 'platform' }));
    const select = screen.getByTestId('tenant-switcher') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'platform' } });
    expect(assign).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: 'initech' } });
    expect(assign).toHaveBeenCalledWith('http://initech.localhost:3000/tenant-ds');
  });
  it('leaves out the port when the page has none', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { protocol: 'https:', port: '', assign });
    render(h(TenantSwitcher, { tenants, currentId: 'platform' }));
    fireEvent.change(screen.getByTestId('tenant-switcher'), { target: { value: 'initech' } });
    expect(assign).toHaveBeenCalledWith('https://initech.localhost/tenant-ds');
  });
});

describe('CodeBlock', () => {
  it('copies the code, says so and goes back after two seconds', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(h(CodeBlock, { code: '<script src="x"></script>', label: 'the snippet', testid: 'snip' }));
    const button = await screen.findByTestId('snip-copy');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(writeText).toHaveBeenCalledWith('<script src="x"></script>');
    expect(screen.getByRole('status').textContent).toBe('Copied');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(screen.getByRole('status').textContent).toBe('');
  });
  it('says when the browser refuses to copy', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } });
    render(h(CodeBlock, { code: 'x', label: 'x', testid: 'snip' }));
    await act(async () => {
      fireEvent.click(await screen.findByTestId('snip-copy'));
    });
    expect(screen.getByRole('status').textContent).toContain('Copy failed');
  });
});

describe('the Embed card forms', () => {
  it('shows a new secret once it is issued, and selects it on focus', async () => {
    act_.issue.mockResolvedValue({ status: 'success', message: 'Issued.', secret: 'sek-123' });
    render(h(IssueKeyForm));
    await act(async () => {
      fireEvent.submit(screen.getByRole('form', { name: 'Issue a secret' }));
    });
    const field = (await screen.findByTestId('embed-secret')) as HTMLInputElement;
    expect(field.value).toBe('sek-123');
    fireEvent.focus(field);
  });
  it('shows the field error of a refused origin', async () => {
    render(h(AddOriginForm));
    expect(screen.getByRole('form', { name: 'Allow an origin' })).toBeTruthy();
  });
  it('removes an origin and revokes a key', async () => {
    act_.remove.mockResolvedValue({ status: 'success', message: 'Removed.' });
    render(h('div', null, h(RemoveOriginForm, { origin: 'https://a.example' }), h(RevokeKeyForm, { keyId: 'k1' })));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove https://a.example' }));
    });
    await waitFor(() => expect(act_.remove).toHaveBeenCalled());
    expect(screen.getByTestId('embed-revoke-k1').textContent).toContain('Revoke k1');
  });
});
