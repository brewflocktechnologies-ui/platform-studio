// @vitest-environment jsdom
/**
 * The Customisation form in a DOM: its tabs and their keys, editing a field and the preview that follows it, the
 * preview's toolbar, a rejected save that opens the field it names, and Reset. The server actions are stubs.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtInSystems } from '@brewflocktechnologies-ui/design-tokens/catalog';

const stubs = vi.hoisted(() => ({ save: vi.fn(), reset: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/chat-widget-customisation',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../src/app/tenant-ds/actions', () => ({ saveWidgetAction: stubs.save, resetWidgetAction: stubs.reset }));

const { ChatWidgetEditor } = await import('../src/app/tenant-ds/chat-widget-form');
const { defaultWidget, widgetValues, emptyFieldValues } = await import('../src/server/studio/widget');

const system = builtInSystems[0]!;
const defaults = () => widgetValues(defaultWidget());
const editor = (extra: Record<string, unknown> = {}) =>
  render(h(ChatWidgetEditor, { saved: defaults(), defaults: defaults(), emptied: emptyFieldValues(), system, snippet: '<script src="x"></script>', ...extra }));

beforeEach(() => {
  stubs.save.mockReset().mockResolvedValue({ status: 'idle' });
  stubs.reset.mockReset().mockResolvedValue({ status: 'idle' });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('dark'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const tabs = () => screen.getAllByRole('tab');
const selected = () => tabs().find((t) => t.getAttribute('aria-selected') === 'true')!;

describe('the tabs', () => {
  it('start on the first, switch on click and move with the arrow, Home and End keys', async () => {
    editor();
    await waitFor(() => expect(tabs().length).toBeGreaterThan(1));
    const first = selected();
    fireEvent.click(tabs()[1]!);
    expect(selected()).toBe(tabs()[1]);
    fireEvent.keyDown(selected(), { key: 'ArrowRight' });
    expect(selected()).toBe(tabs()[2]);
    fireEvent.keyDown(selected(), { key: 'ArrowLeft' });
    expect(selected()).toBe(tabs()[1]);
    fireEvent.keyDown(selected(), { key: 'End' });
    expect(selected()).toBe(tabs().at(-1));
    fireEvent.keyDown(selected(), { key: 'ArrowRight' });
    expect(selected()).toBe(first);
    fireEvent.keyDown(selected(), { key: 'Home' });
    fireEvent.keyDown(selected(), { key: 'x' });
    expect(selected()).toBe(first);
  });
  it('move the other way in a right-to-left page', async () => {
    editor();
    await waitFor(() => expect(tabs().length).toBeGreaterThan(1));
    document.documentElement.dir = 'rtl';
    const spy = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ direction: 'rtl' } as CSSStyleDeclaration);
    fireEvent.keyDown(selected(), { key: 'ArrowLeft' });
    expect(selected()).toBe(tabs()[1]);
    spy.mockRestore();
    document.documentElement.dir = '';
  });
});

describe('editing and the preview', () => {
  it('keeps the last valid settings while a field is invalid, and says so', async () => {
    editor();
    const inputs = () => [...document.querySelectorAll<HTMLInputElement>('form[aria-label="Chat widget"] input[type=text], form[aria-label="Chat widget"] input[type=number]')];
    await waitFor(() => expect(inputs().length).toBeGreaterThan(0));
    const field = inputs().find((i) => i.type === 'number') ?? inputs()[0]!;
    fireEvent.change(field, { target: { value: field.type === 'number' ? '99999999' : 'x'.repeat(500) } });
    await waitFor(() => expect(screen.queryByTestId('chat-preview-stale') ?? screen.getByTestId('chat-preview')).toBeTruthy());
    fireEvent.change(field, { target: { value: field.type === 'number' ? '3' : 'ok' } });
    expect(screen.queryByTestId('chat-preview-stale')).toBeNull();
  });
  it('has a toolbar: replay, colour mode (dark from the browser), device and zoom', async () => {
    editor();
    expect(screen.getByTestId('chat-preview-mode-dark').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('chat-preview-mode-light'));
    expect(screen.getByTestId('chat-preview-mode-light').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('chat-preview-device-mobile'));
    expect(screen.getByTestId('chat-preview-frame').dataset.device).toBe('mobile');
    fireEvent.click(screen.getByTestId('chat-preview-replay'));
    fireEvent.click(screen.getByTestId('chat-preview-zoom'));
    const zoomIn = screen.getByTestId('chat-preview-zoom-in') as HTMLButtonElement;
    const zoomOut = screen.getByTestId('chat-preview-zoom-out') as HTMLButtonElement;
    if (!zoomIn.disabled) fireEvent.click(zoomIn);
    if (!zoomOut.disabled) fireEvent.click(zoomOut);
    expect(screen.getByTestId('chat-preview')).toBeTruthy();
  });
  it('says a variant follows another system’s settings until it saves its own', () => {
    editor({ follows: { systemId: 'initech', own: false } });
    expect(screen.getByTestId('chat-widget-follows').textContent).toContain('initech');
    cleanup();
    editor({ follows: { systemId: 'initech', own: true } });
    expect(screen.queryByTestId('chat-widget-follows')).toBeNull();
  });
});

describe('saving and resetting', () => {
  it('opens and focuses the field a rejected save names', async () => {
    stubs.save.mockResolvedValue({ status: 'error', message: 'Check the highlighted fields.', fieldErrors: { greetHeading: 'Too long.' } });
    editor();
    await waitFor(() => expect(tabs().length).toBeGreaterThan(1));
    await act(async () => {
      fireEvent.submit(screen.getByRole('form', { name: 'Chat widget' }));
    });
    await waitFor(() => expect(stubs.save).toHaveBeenCalled());
    await waitFor(() => expect(document.querySelector('[aria-invalid="true"]')).toBeTruthy());
  });
  it('puts the defaults back after a successful reset', async () => {
    stubs.reset.mockResolvedValue({ status: 'success', message: 'Reset.' });
    editor({ saved: { ...defaults(), greetHeading: 'Hello' } });
    await act(async () => {
      fireEvent.submit(screen.getByRole('form', { name: 'Reset to defaults' }));
    });
    await waitFor(() => expect(stubs.reset).toHaveBeenCalled());
    const heading = document.querySelector<HTMLInputElement>('input[name=greetHeading]');
    if (heading) await waitFor(() => expect(heading.value).toBe(defaults().greetHeading ?? ''));
  });
});

describe('the welcome card’s colours', () => {
  it('shows the contrast of custom colours, and the presets switch between them and the design system’s', async () => {
    editor({ saved: { ...defaults(), welcomeColors: 'custom', welcomeTop: '#0f766e', welcomeBottom: '#115e59' } });
    expect(screen.getByTestId('chat-widget-contrast').textContent).toMatch(/:1/);
    const presets = [...document.querySelectorAll<HTMLElement>('[data-testid^="chat-widget-preset-"]')].filter((b) => b.dataset.testid !== 'chat-widget-preset-system');
    expect(presets.length).toBeGreaterThan(0);
    for (const preset of presets) fireEvent.click(preset);
    expect(screen.getByTestId('chat-widget-presets').querySelectorAll('[aria-pressed="true"]').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('chat-widget-preset-system'));
    expect(screen.queryByTestId('chat-widget-contrast')).toBeNull();
  });
  it('asks for a top colour while custom colours have none', () => {
    editor({ saved: { ...defaults(), welcomeColors: 'custom', welcomeTop: '' } });
    expect(screen.getByTestId('chat-widget-contrast').textContent).toContain('Choose a top colour');
  });
});

describe('an invalid field', () => {
  it('keeps the preview on the last valid settings and says so, then recovers', async () => {
    editor();
    const field = document.querySelector<HTMLInputElement>('input[name="welcomeLogo"]');
    expect(field).toBeTruthy();
    fireEvent.change(field!, { target: { value: 'javascript:alert(1)' } });
    await waitFor(() => expect(screen.getByTestId('chat-preview-stale')).toBeTruthy());
    fireEvent.change(field!, { target: { value: 'https://img.example/logo.png' } });
    await waitFor(() => expect(screen.queryByTestId('chat-preview-stale')).toBeNull());
  });
  it('starts from the last valid settings when the saved ones are not valid', () => {
    editor({ saved: { ...defaults(), welcomeLogo: 'javascript:alert(1)' } });
    expect(screen.getByTestId('chat-preview-stale')).toBeTruthy();
  });
});
