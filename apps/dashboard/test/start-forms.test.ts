// @vitest-environment jsdom
/**
 * The ways to start a draft in a DOM: the brand-basics form with its live preview, the zip form with what the
 * server says about the chosen file, and the plain forms. The server actions are stubs.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stubs = vi.hoisted(() => ({ previewSeedAction: vi.fn(), inspectExportZipAction: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/tenant-ds',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../src/app/tenant-ds/actions', () => {
  const idle = async () => ({ status: 'idle' as const });
  return { ...Object.fromEntries(['createTenantAction', 'updateTenantAction', 'deleteTenantAction', 'startFromTemplateAction', 'startFromSeedAction', 'importDtcgAction', 'importExportZipAction', 'inspectExportZipAction', 'importShadcnAction', 'saveMappingAction', 'applyAllFixesAction', 'applyFixAction', 'uploadFontAction', 'publishAction', 'rollbackAction', 'previewSeedAction', 'addEmbedOriginAction', 'removeEmbedOriginAction', 'issueEmbedKeyAction', 'revokeEmbedKeyAction', 'saveWidgetAction', 'resetWidgetAction', 'createSystemAction', 'renameSystemAction', 'deleteSystemAction'].map((name) => [name, idle])), ...stubs };
});
vi.mock('../src/app/tenant-ds/preview', () => ({ DesignSystemPreview: ({ label }: { label: string }) => h('div', { 'data-testid': 'preview-stub' }, label) }));

const { DtcgImportForm, ExportZipForm, SeedWizard, ShadcnImportForm, TemplateForm } = await import('../src/app/tenant-ds/start-forms');

const presets = [
  { value: 'default', label: 'Default' },
  { value: 'github', label: 'GitHub' },
];
const colors = { primary: '#1D4ED8', secondary: '#7C3AED', neutral: '#64748B' };

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  stubs.previewSeedAction.mockReset().mockResolvedValue({ errors: [] });
  stubs.inspectExportZipAction.mockReset().mockResolvedValue({ schemes: [], warnings: [] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('SeedWizard', () => {
  it('asks for a preview on mount and again after a change, and shows what it answers', async () => {
    stubs.previewSeedAction.mockResolvedValueOnce({ errors: ['Use a six-digit colour.'] });
    render(h(SeedWizard, { colors }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(stubs.previewSeedAction).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('seed-preview-status').textContent).toContain('Use a six-digit colour.');
    stubs.previewSeedAction.mockResolvedValue({ errors: [], system: { manifest: {}, tokens: {} } });
    fireEvent.change(screen.getByRole('form', { name: 'Brand basics' }).querySelector('input[name=primary]')!, { target: { value: '#0f766e' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(stubs.previewSeedAction).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.getByTestId('seed-preview')).toBeTruthy());
  });
});

describe('ExportZipForm', () => {
  const zip = () => new File([new Uint8Array([80, 75, 3, 4])], 'export.zip', { type: 'application/zip' });
  // jsdom builds a form's data from its own file list, which a test cannot fill: hand the form the file directly.
  const choose = async (file: File | undefined) => {
    const Real = FormData;
    vi.stubGlobal(
      'FormData',
      class extends Real {
        constructor(form?: HTMLFormElement) {
          super(form);
          this.set('zip', file ?? new File([], ''));
        }
      },
    );
    await act(async () => {
      fireEvent.change(screen.getByTestId('zip-file'));
    });
  };

  it('shows what the server found in the chosen file, its schemes, warnings and the suggested dark schemes', async () => {
    stubs.inspectExportZipAction.mockResolvedValue({
      vendor: { id: 'material', label: 'Material 3' },
      schemes: [
        { folder: 'light', primary: '#6750A4', mode: 'light' },
        { folder: 'dark', primary: '#D0BCFF', mode: 'dark' },
        { folder: 'dark-blue', primary: '#A8C7FA', mode: 'dark' },
      ],
      light: 'light',
      dark: 'dark',
      warnings: ['The dark scheme is a different hue.'],
      suggestions: [
        { folder: 'dark-blue', primary: '#A8C7FA', distance: 3, group: 'hue' },
        { folder: 'dark', primary: '#D0BCFF', distance: 9, group: 'export' },
      ],
    });
    render(h(ExportZipForm, { presets }));
    await choose(zip());
    await waitFor(() => expect(screen.getByTestId('zip-vendor').textContent).toContain('Material 3'));
    expect(screen.getByTestId('zip-warnings').textContent).toContain('different hue');
    expect(screen.getByTestId('zip-suggestions-hue')).toBeTruthy();
    expect(screen.getByTestId('zip-suggestions-export')).toBeTruthy();
    stubs.inspectExportZipAction.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByTestId('zip-suggest-dark-blue'));
    });
    expect(stubs.inspectExportZipAction).toHaveBeenCalled();
    const sent = stubs.inspectExportZipAction.mock.calls[0]![0] as FormData;
    expect(sent.get('dark')).toBe('dark-blue');
  });

  it('changing a scheme asks the server again, and clearing the file clears what was shown', async () => {
    stubs.inspectExportZipAction.mockResolvedValue({
      vendor: { id: 'material', label: 'Material 3' },
      schemes: [
        { folder: 'light', primary: '#6750A4', mode: 'light' },
        { folder: 'dark', primary: '#D0BCFF', mode: 'dark' },
      ],
      light: 'light',
      dark: 'dark',
      warnings: [],
    });
    render(h(ExportZipForm, { presets }));
    await choose(zip());
    await waitFor(() => expect(screen.getByLabelText('Light scheme')).toBeTruthy());
    stubs.inspectExportZipAction.mockClear();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Light scheme'), { target: { value: 'light' } });
      fireEvent.change(screen.getByLabelText('Dark scheme'), { target: { value: 'dark' } });
    });
    expect(stubs.inspectExportZipAction).toHaveBeenCalled();
    await choose(undefined);
    await waitFor(() => expect(screen.queryByTestId('zip-vendor')).toBeNull());
  });

  it('shows the reason a zip cannot be used', async () => {
    stubs.inspectExportZipAction.mockResolvedValue({ error: 'This is not a zip file.', stage: 'file', schemes: [], warnings: [] });
    render(h(ExportZipForm, { presets }));
    await choose(zip());
    await waitFor(() => expect(screen.getByRole('form', { name: 'Import a design tool export' }).textContent).toContain('This is not a zip file.'));
  });
});

describe('DtcgImportForm', () => {
  it('asks for a resolver and its files instead of one file per mode when that is chosen', () => {
    render(h(DtcgImportForm, { presets }));
    expect(screen.getByLabelText('Light tokens (.json)')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('A Resolver document and the files it references'));
    expect(screen.getByLabelText('Resolver document (.json)')).toBeTruthy();
    expect(screen.queryByLabelText('Light tokens (.json)')).toBeNull();
  });
});

describe('the zip form’s checks', () => {
  it('lists the size of a zip it could open, and a rejected one with its reason', async () => {
    const choose = async () => {
      const input = screen.getByTestId('zip-file') as HTMLInputElement;
      const Real = FormData;
      vi.stubGlobal('FormData', class extends Real { constructor(form?: HTMLFormElement) { super(form); this.set('zip', new File([new Uint8Array([80, 75, 3, 4])], 'export.zip')); } });
      await act(async () => {
        fireEvent.change(input);
      });
    };
    stubs.inspectExportZipAction.mockResolvedValue({ vendor: { id: 'fluent', label: 'Fluent 2' }, file: { bytes: 2048, files: 3, maxBytes: 2 * 1024 * 1024, maxFiles: 500 }, schemes: [], warnings: [] });
    render(h(ExportZipForm, { presets }));
    await choose();
    await waitFor(() => expect(screen.getByTestId('zip-steps').textContent).toContain('Read export'));
    cleanup();
    stubs.inspectExportZipAction.mockResolvedValue({ error: 'Too large.', stage: 'upload', schemes: [], warnings: [] });
    render(h(ExportZipForm, { presets }));
    await choose();
    await waitFor(() => expect(screen.getByRole('form', { name: 'Import a design tool export' }).textContent).toContain('Too large.'));
  });
});

describe('the plain start forms', () => {
  it('offer a preset to fill gaps from and their own inputs', () => {
    render(h(TemplateForm, { presets, colors }));
    expect(screen.getByRole('form', { name: 'Start from a template' })).toBeTruthy();
    cleanup();
    render(h(DtcgImportForm, { presets }));
    expect(screen.getByLabelText('Light tokens (.json)')).toBeTruthy();
    cleanup();
    render(h(ShadcnImportForm, { presets }));
    expect(screen.getByLabelText('Theme CSS')).toBeTruthy();
  });
});
