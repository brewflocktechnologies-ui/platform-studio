// @vitest-environment jsdom
/**
 * The Studio's client components in a DOM: the stepper's moves, the address it keeps, the links that lead into
 * another step, and the tenant popups. The server actions behind the forms are stubs: only the page's own
 * behaviour is under test.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/tenant-ds',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../src/app/tenant-ds/actions', () => {
  const idle = async () => ({ status: 'idle' as const });
  return Object.fromEntries(['createTenantAction', 'updateTenantAction', 'deleteTenantAction', 'startFromTemplateAction', 'startFromSeedAction', 'importDtcgAction', 'importExportZipAction', 'inspectExportZipAction', 'importShadcnAction', 'saveMappingAction', 'applyAllFixesAction', 'applyFixAction', 'uploadFontAction', 'publishAction', 'rollbackAction', 'previewSeedAction', 'addEmbedOriginAction', 'removeEmbedOriginAction', 'issueEmbedKeyAction', 'revokeEmbedKeyAction', 'saveWidgetAction', 'resetWidgetAction', 'createSystemAction', 'renameSystemAction', 'deleteSystemAction'].map((name) => [name, idle]));
});

const { StudioWizard } = await import('../src/app/tenant-ds/studio-wizard');
const { AddTenant, TenantRowActions, WithoutScript } = await import('../src/app/tenant-ds/tenant-actions');
const { SourcePicker } = await import('../src/app/tenant-ds/start-forms');

beforeEach(() => {
  window.history.replaceState(null, '', '/tenant-ds');
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});
afterEach(cleanup);

const steps = [
  { id: 'systems', label: 'Systems', content: h('p', null, 'systems body') },
  { id: 'start', label: 'Start', content: h('p', null, 'start body') },
  { id: 'draft', label: 'Draft', mark: 'failed' as const, content: h('div', null, h('a', { href: '#deep' }, 'to deep'), h('p', null, 'draft body')) },
  { id: 'publish', label: 'Publish', mark: 'blocked' as const, content: h('p', { id: 'deep' }, 'publish body') },
];
const shown = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-step]:not([hidden])')].map((e) => e.dataset.step);

describe('StudioWizard', () => {
  it('moves with the circles, the arrows and Back / Next, and keeps the step in the address', () => {
    const { container } = render(h(StudioWizard, { steps }));
    expect(shown(container)).toEqual(['systems']);
    expect((screen.getByRole('button', { name: 'Previous step' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(shown(container)).toEqual(['start']);
    expect(window.location.search).toBe('?step=start');
    fireEvent.click(screen.getByTestId('wizard-next'));
    expect(shown(container)).toEqual(['draft']);
    fireEvent.click(screen.getByTestId('wizard-back'));
    expect(shown(container)).toEqual(['start']);
    fireEvent.click(screen.getByTestId('wizard-publish'));
    expect(shown(container)).toEqual(['publish']);
    expect((screen.getByTestId('wizard-next') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('wizard-publish').getAttribute('aria-current')).toBe('step');
  });

  it('keeps the number on every circle and says how a step stands to screen readers', () => {
    render(h(StudioWizard, { steps, initialStep: 'draft' }));
    expect(screen.getByTestId('wizard-draft').textContent).toContain('3');
    expect(screen.getByTestId('wizard-draft').textContent).toContain('failed');
    expect(screen.getByTestId('wizard-publish').textContent).toContain('4');
  });

  it('opens the step an address names, and the first one for an unknown name', () => {
    expect(shown(render(h(StudioWizard, { steps, initialStep: 'publish' })).container)).toEqual(['publish']);
    cleanup();
    expect(shown(render(h(StudioWizard, { steps, initialStep: 'nowhere' })).container)).toEqual(['systems']);
  });

  it('follows a link to a section into the step that holds it', () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => f());
    const { container } = render(h(StudioWizard, { steps, initialStep: 'draft' }));
    fireEvent.click(screen.getByText('to deep'));
    expect(shown(container)).toEqual(['publish']);
    expect(scrolled).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('moves a new draft from Start to its checks, and leaves a draft changed elsewhere alone', () => {
    const { container, rerender } = render(h(StudioWizard, { steps, initialStep: 'start', draftStamp: 'a' }));
    rerender(h(StudioWizard, { steps, initialStep: 'start', draftStamp: 'b' }));
    expect(shown(container)).toEqual(['draft']);
    fireEvent.click(screen.getByTestId('wizard-publish'));
    rerender(h(StudioWizard, { steps, initialStep: 'start', draftStamp: 'c' }));
    expect(shown(container)).toEqual(['publish']);
  });
});

describe('tenant popups', () => {
  it('Add tenant opens its form in a popup and closes it again', () => {
    render(h(AddTenant));
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    fireEvent.click(screen.getByTestId('tenant-add-open'));
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.textContent).toContain('Add a tenant');
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });

  it('a row has an edit and a delete popup; a refused delete says why instead of asking', () => {
    const { rerender } = render(h(TenantRowActions, { id: 'acme', name: 'Acme', host: 'acme.localhost' }));
    fireEvent.click(screen.getByTestId('tenant-edit-open-acme'));
    expect(screen.getByRole('dialog', { hidden: true }).textContent).toContain('Edit Acme');
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    fireEvent.click(screen.getByTestId('tenant-delete-open-acme'));
    expect(screen.getByRole('dialog', { hidden: true }).textContent).toContain('Delete Acme');
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    rerender(h(TenantRowActions, { id: 'acme', name: 'Acme', host: 'acme.localhost', refusal: 'Acme is part of the platform.' }));
    fireEvent.click(screen.getByTestId('tenant-delete-open-acme'));
    expect(screen.getByTestId('tenant-delete-refused-acme').textContent).toContain('part of the platform');
  });

  it('what stands in for script is gone once the page is interactive', () => {
    render(h(WithoutScript, null, h('p', null, 'form without script')));
    expect(screen.queryByText('form without script')).toBeNull();
  });
});

describe('SourcePicker', () => {
  it('shows one way to start at a time and keeps what was typed in the others', () => {
    const { container } = render(
      h(SourcePicker, {
        sources: [
          { id: 'one', label: 'One', heading: 'First', form: h('input', { 'aria-label': 'first field' }) },
          { id: 'two', label: 'Two', heading: 'Second', form: h('input', { 'aria-label': 'second field' }) },
        ],
      }),
    );
    const visible = () => [...container.querySelectorAll<HTMLElement>('[data-source]:not([hidden]) h3')].map((e) => e.textContent);
    expect(visible()).toEqual(['First']);
    fireEvent.change(screen.getByLabelText('first field', { selector: 'input' }), { target: { value: 'typed' } });
    fireEvent.click(screen.getByLabelText('Two'));
    expect(visible()).toEqual(['Second']);
    fireEvent.click(screen.getByLabelText('One'));
    expect((screen.getByLabelText('first field', { selector: 'input' }) as HTMLInputElement).value).toBe('typed');
  });
});
