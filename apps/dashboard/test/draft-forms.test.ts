// @vitest-environment jsdom
/**
 * The draft's forms in a DOM: starting another design system (and where it goes next), publishing with and without a
 * blocker, rolling back, the contrast fixes, renaming and deleting. The server actions are stubs.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stub = vi.hoisted(() => ({ push: vi.fn(), create: vi.fn(), publish: vi.fn(), generic: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: stub.push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/tenant-ds',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../src/app/tenant-ds/actions', () => ({
  createSystemAction: stub.create,
  publishAction: stub.publish,
  rollbackAction: stub.generic,
  applyFixAction: stub.generic,
  applyAllFixesAction: stub.generic,
  uploadFontAction: stub.generic,
  renameSystemAction: stub.generic,
  deleteSystemAction: stub.generic,
  createTenantAction: stub.generic,
  updateTenantAction: stub.generic,
  deleteTenantAction: stub.generic,
  saveMappingAction: stub.generic,
}));

const forms = await import('../src/app/tenant-ds/draft-forms');
const { TenantProvider } = await import('../src/app/tenant-ds/system-context');

const submit = async (name: string) => {
  await act(async () => {
    fireEvent.submit(screen.getByRole('form', { name }));
  });
};

beforeEach(() => {
  stub.push.mockReset();
  stub.create.mockReset().mockResolvedValue({ status: 'success', message: 'Created.', system: 'initech--night' });
  stub.publish.mockReset().mockResolvedValue({ status: 'success', message: 'Published.' });
  stub.generic.mockReset().mockResolvedValue({ status: 'success', message: 'Done.' });
});
afterEach(cleanup);

describe('NewSystemForm', () => {
  it('opens the new system’s Studio once it is created', async () => {
    render(h(forms.NewSystemForm, { tenantId: 'initech' }));
    await submit('New design system');
    await waitFor(() => expect(stub.push).toHaveBeenCalledWith('/tenant-ds?system=initech--night'));
  });
  it('keeps the tenant being edited in the address', async () => {
    render(h(TenantProvider, { tenantId: 'acme', children: h(forms.NewSystemForm, { tenantId: 'acme' }) }));
    await submit('New design system');
    await waitFor(() => expect(stub.push).toHaveBeenCalledWith('/tenant-ds?tenant=acme&system=initech--night'));
  });
  it('stays put and shows the field error when the name is refused', async () => {
    stub.create.mockResolvedValue({ status: 'error', message: 'Check the highlighted fields.', fieldErrors: { variant: 'Use lowercase letters.' } });
    render(h(forms.NewSystemForm, { tenantId: 'initech' }));
    await submit('New design system');
    await waitFor(() => expect(document.body.textContent).toContain('Use lowercase letters.'));
    expect(stub.push).not.toHaveBeenCalled();
  });
});

describe('PublishForm', () => {
  const bumps = [
    { bump: 'minor', label: 'Minor', version: '1.1.0' },
    { bump: 'patch', label: 'Patch', version: '1.0.1' },
  ];
  it('offers the versions and publishes', async () => {
    render(h(forms.PublishForm, { bumps }));
    expect(screen.getAllByRole('radio').length).toBe(2);
    expect((screen.getByTestId('publish') as HTMLButtonElement).disabled).toBe(false);
    await submit('Publish');
    await waitFor(() => expect(stub.publish).toHaveBeenCalled());
  });
  it('is blocked, with the links to what blocks it', () => {
    render(h(forms.PublishForm, { bumps, blocked: 'Publishing is blocked.', blockers: [{ href: '#contrast', label: 'Fix contrast' }] }));
    expect((screen.getByTestId('publish') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('publish-blockers').textContent).toContain('Fix contrast');
  });
});

describe('the other draft forms', () => {
  it('roll back, apply fixes, upload a font, rename and delete a system', async () => {
    render(
      h('div', null, h(forms.RollbackForm, { version: '1.0.0' }), h(forms.ApplyFixForm, { mode: 'light', fg: 'a', bg: 'b' }), h(forms.ApplyAllFixesForm), h(forms.FontForm), h(forms.RenameSystemForm, { label: 'Night' }), h(forms.DeleteSystemForm, { systemId: 'initech--night' })),
    );
    for (const form of document.querySelectorAll('form')) {
      await act(async () => {
        fireEvent.submit(form);
      });
    }
    await waitFor(() => expect(stub.generic.mock.calls.length).toBeGreaterThanOrEqual(5));
  });
  it('the tenant forms render for the admin', () => {
    render(h('div', null, h(forms.TenantForm), h(forms.UpdateTenantForm, { id: 'initech', name: 'Initech', host: 'initech.localhost' }), h(forms.DeleteTenantForm, { id: 'initech', name: 'Initech' })));
    expect(document.querySelectorAll('form').length).toBe(3);
  });
  it('the mapping form shows a row’s error', async () => {
    stub.generic.mockResolvedValue({ status: 'error', message: 'Check.', fieldErrors: { 'map:a.b': 'Not a canonical token.' } });
    render(h(forms.MappingForm, { rows: [{ path: 'a.b', mapped: '' }], groups: [{ domain: 'color', names: ['color.primary'] }], fieldPrefix: 'map:' }));
    await act(async () => {
      fireEvent.submit(document.querySelector('form')!);
    });
    await waitFor(() => expect(document.body.textContent).toContain('Not a canonical token.'));
  });
});
