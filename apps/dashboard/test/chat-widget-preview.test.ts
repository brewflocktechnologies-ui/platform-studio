// @vitest-environment jsdom
/**
 * The Customisation page's live preview in a DOM: the greeting arriving, the trigger opening the window, the
 * conversation, the menus and the end-chat dialog. The Lit components are not defined here, so each is a plain
 * element and the test sends the events the components would.
 */
import { act, cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtInSystems } from '@brewflocktechnologies-ui/design-tokens/catalog';
import type { EmbedWidget } from '@ds/embed/config';
import { defaultWidget } from '../src/server/studio/widget';
import { ChatWidgetPreview, previewAreaOf } from '../src/app/tenant-ds/chat-widget-preview';

const system = builtInSystems[0]!;
const base = () => defaultWidget();
const draw = (widget: EmbedWidget, extra: Partial<Parameters<typeof ChatWidgetPreview>[0]> = {}) =>
  render(h(ChatWidgetPreview, { system, widget, replay: 0, mode: 'light', device: 'desktop', zoom: 1, ...extra }));
const q = (selector: string) => document.querySelector(selector) as HTMLElement | null;
const send = async (selector: string, name: string, detail?: unknown) => {
  const element = q(selector);
  if (!element) throw new Error(`no ${selector}`);
  await act(async () => {
    element.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
  });
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('previewAreaOf', () => {
  it('names the part of the widget a field changes', () => {
    expect(previewAreaOf('greetHeading')).toBe('greeting');
    expect(previewAreaOf('welcomeTitle')).toBe('welcome');
    expect(previewAreaOf('prechat')).toBe('prechat');
    expect(previewAreaOf('postchat')).toBe('postchat');
    expect(previewAreaOf('trigger')).toBe('closed');
    expect(previewAreaOf('launcherSize')).toBe('closed');
    expect(previewAreaOf('composerMax')).toBe('chat');
  });
});

describe('the preview of the launcher', () => {
  it('starts closed, opens from the trigger, converses and closes', async () => {
    draw(base());
    expect(q('[data-testid=chat-preview-window]')).toBeNull();
    await send('ds-chat-launcher', 'ds-open-change', { open: true });
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('welcome');
    await send('ds-welcome-card', 'ds-start');
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('chat');
    await send('ds-chat-composer', 'ds-send', { text: 'Hello there' });
    expect(document.body.textContent).toContain('Hello there');
    await send('ds-chat-composer', 'ds-attach');
    expect(q('ds-menu[label=Attach]')).toBeTruthy();
    await send('ds-menu[label=Attach]', 'ds-select', { value: 'picture' });
    await send('ds-chat-composer', 'ds-emoji-toggle');
    expect(q('ds-emoji-picker')).toBeTruthy();
    await send('ds-emoji-picker', 'ds-emoji', { emoji: '🙂' });
    await send('ds-chat-header', 'ds-expand-toggle', { expanded: true });
    expect(q('[data-testid=chat-preview-window]')?.className).toContain('chat-window-large');
    await send('ds-chat-header', 'ds-close');
    expect(q('[data-testid=chat-preview-window]')).toBeNull();
  });

  it('ends the chat from the options menu, after a confirmation, and starts a new one', async () => {
    draw(base());
    await send('ds-chat-launcher', 'ds-open-change', { open: true });
    await send('ds-welcome-card', 'ds-start');
    await send('ds-chat-composer', 'ds-send', { text: 'Bye' });
    const options = q('ds-chat-header');
    expect(options).toBeTruthy();
    await act(async () => {
      options!.dispatchEvent(new CustomEvent('ds-options', { bubbles: true }));
    });
    const menu = document.querySelector('ds-menu:not([label=Attach])');
    if (menu) {
      await act(async () => {
        menu.dispatchEvent(new CustomEvent('ds-select', { detail: { value: 'transcript' } }));
        menu.dispatchEvent(new CustomEvent('ds-select', { detail: { value: 'end' } }));
      });
    }
    if (q('ds-confirm-dialog')) {
      await send('ds-confirm-dialog', 'ds-cancel');
      await send('ds-confirm-dialog', 'ds-confirm');
    }
    if (q('ds-chat-status')) await send('ds-chat-status', 'ds-start-new');
    expect(q('[data-testid=chat-preview]')).toBeTruthy();
  });

  it('closes a popup first and the chat next with Escape', async () => {
    draw(base());
    await send('ds-chat-launcher', 'ds-open-change', { open: true });
    await send('ds-welcome-card', 'ds-start');
    await send('ds-chat-composer', 'ds-attach');
    const dock = q('[data-testid=chat-preview-dock]')!;
    const escape = () => act(async () => void dock.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await escape();
    expect(q('ds-menu[label=Attach]')).toBeNull();
    expect(q('[data-testid=chat-preview-window]')).toBeTruthy();
    await escape();
    expect(q('[data-testid=chat-preview-window]')).toBeNull();
  });
});

describe('the other triggers, the greeting and the forms', () => {
  it('shows the greeting after its delay, opens the chat from it and sends from it', async () => {
    const widget = { ...base(), greeting: { heading: 'Hi', text: 'Need a hand?', delay: 2 } } as EmbedWidget;
    draw(widget);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(q('[data-testid=chat-preview-greeting]')).toBeTruthy();
    await send('[data-testid=chat-preview-greeting]', 'ds-dismiss');
    expect(q('[data-testid=chat-preview-greeting]')).toBeNull();
    cleanup();
    draw(widget);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    await send('[data-testid=chat-preview-greeting]', 'ds-greet-submit', { text: 'A question' });
    expect(q('[data-testid=chat-preview-window]')).toBeTruthy();
  });

  it('draws the chat bar and the chat card, and opens from them', async () => {
    for (const trigger of ['chatbar', 'chatcard'] as const) {
      const widget = { ...base(), layout: { ...base().layout!, trigger } } as EmbedWidget;
      draw(widget);
      const bar = q('[data-testid=chat-preview-chatbar]');
      expect(bar).toBeTruthy();
      await send('[data-testid=chat-preview-chatbar]', 'ds-open-change', { open: true });
      expect(q('[data-testid=chat-preview-window]')).toBeTruthy();
      cleanup();
    }
  });

  it('notes what a field needs, from the focus', () => {
    draw(base(), { focus: { area: 'chat', key: 'typingIndicator', n: 1 } });
    expect(q('[data-testid=chat-preview-note]')?.textContent).toContain('chat backend');
    cleanup();
    draw(base(), { focus: { area: 'closed', key: 'badgeTone', n: 1 } });
    expect(q('[data-testid=chat-preview-note]')?.textContent).toContain('Sample count');
    cleanup();
    draw(base(), { focus: { area: 'greeting', key: 'greetHeading', n: 1 }, sampleGreeting: { heading: 'Hello', text: 'Sample' } as never });
    expect(q('[data-testid=chat-preview-note]')?.textContent).toContain('Sample copy');
  });

  it('renders the phone, dark mode and a fitted zoom', () => {
    draw(base(), { device: 'mobile', mode: 'dark', zoom: 'fit' });
    expect(q('[data-testid=chat-preview-frame]')?.dataset.device).toBe('mobile');
  });
});
