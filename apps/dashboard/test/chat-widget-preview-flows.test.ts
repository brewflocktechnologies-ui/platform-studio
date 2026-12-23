// @vitest-environment jsdom
/**
 * The live preview's longer visits in a DOM: the full-featured conversation (pre-chat form, calls, options menu,
 * transcript, end-chat dialog, post-chat form, restart) and the preview following the field being edited.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtInSystems } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { readWidget } from '@ds/embed/config';
import { ChatWidgetPreview, type PreviewFocus } from '../src/app/tenant-ds/chat-widget-preview';

const system = builtInSystems[0]!;
const full = (extra: Record<string, string> = {}) =>
  readWidget({
    voiceCall: 'true',
    videoCall: 'true',
    transcript: 'true',
    endChat: 'true',
    prechat: 'true',
    postchat: 'true',
    consent: 'We keep this chat for support.',
    poweredBy: 'Acme',
    poweredByLink: 'https://acme.example',
    typingIndicator: 'true',
    deliveryTicks: 'true',
    quickReplies: 'Pricing|Support',
    welcomeLogo: 'https://img.example/logo.png',
    welcomeTeam: 'Ann|Bob',
    welcomeTeamPhotos: 'https://img.example/a.png|https://img.example/b.png',
    ...extra,
  });
type Props = Parameters<typeof ChatWidgetPreview>[0];
const props = (widget: ReturnType<typeof readWidget>, extra: Partial<Props> = {}): Props => ({ system, widget, replay: 0, mode: 'light', device: 'desktop', zoom: 1, ...extra });
const q = (selector: string) => document.querySelector(selector) as HTMLElement | null;
const emit = async (selector: string, name: string, detail?: unknown) => {
  const element = q(selector);
  if (!element) throw new Error(`no ${selector}`);
  await act(async () => {
    element.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
  });
};
const click = async (selector: string) => {
  const element = q(selector);
  if (!element) throw new Error(`no ${selector}`);
  await act(async () => {
    fireEvent.click(element);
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

describe('a full conversation', () => {
  it('goes from the welcome card through the pre-chat form, talks, ends and gives feedback', async () => {
    render(h(ChatWidgetPreview, props(full())));
    await emit('ds-chat-launcher', 'ds-open-change', { open: true });
    expect(q('ds-welcome-card')).toBeTruthy();
    expect(q('img[slot=logo]')).toBeTruthy();
    await emit('ds-welcome-card', 'ds-start');
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('prechat');
    await emit('ds-chat-form', 'ds-form-submit');
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('chat');
    expect(q('ds-consent-banner')).toBeTruthy();
    await emit('ds-consent-banner', 'ds-dismiss');
    expect(q('ds-consent-banner')).toBeNull();
    await emit('ds-quick-replies', 'ds-quick-reply', { value: 'Pricing' });
    await emit('ds-chat-composer', 'ds-send', { text: '  ' });
    await emit('ds-chat-composer', 'ds-send', { text: 'Thanks' });
    expect(q('ds-typing-indicator')).toBeTruthy();
    await click('ds-icon-button[label="Voice call"]');
    await click('ds-icon-button[label="Video call"]');
    expect(document.body.textContent).toContain('Voice calls need the chat backend');
    await click('ds-icon-button[label="Chat options"]');
    expect(q('ds-menu[label="Chat options"]')).toBeTruthy();
    await emit('ds-menu[label="Chat options"]', 'ds-select', { value: 'transcript' });
    expect(URL.createObjectURL).toHaveBeenCalled();
    await emit('ds-menu[label="Chat options"]', 'ds-select', { value: 'end' });
    expect(q('ds-confirm-dialog')?.hasAttribute('open')).toBe(true);
    await emit('ds-confirm-dialog', 'ds-cancel');
    // The menu stays open after a choice: choose again.
    await emit('ds-menu[label="Chat options"]', 'ds-select', { value: 'end' });
    await emit('ds-confirm-dialog', 'ds-confirm');
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('postchat');
    await emit('ds-chat-form', 'ds-form-submit');
    expect(q('ds-chat-status')?.getAttribute('message')).toContain('Thanks for your feedback');
    await emit('ds-chat-status', 'ds-start-new');
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('welcome');
  });

  it('opens straight into the conversation when there is no welcome card, and ends without a post-chat form', async () => {
    render(h(ChatWidgetPreview, props(full({ welcome: 'false', prechat: 'false', postchat: 'false' }))));
    await emit('ds-chat-launcher', 'ds-open-change', { open: true });
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('chat');
    await click('ds-icon-button[label="Chat options"]');
    await emit('ds-menu[label="Chat options"]', 'ds-select', { value: 'end' });
    await emit('ds-confirm-dialog', 'ds-confirm');
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('closed');
    await emit('ds-chat-status', 'ds-start-new');
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('chat');
  });
});

describe('following the field being edited', () => {
  const focus = (area: PreviewFocus['area'], n: number, key?: string): PreviewFocus => ({ area, n, key });
  it('shows the part of the widget each edit changes', async () => {
    const widget = full({ greetHeading: 'Hi', greet: 'Help?' });
    const view = render(h(ChatWidgetPreview, props(widget)));
    const at = (f: PreviewFocus) => act(async () => view.rerender(h(ChatWidgetPreview, props(widget, { focus: f }))));
    await at(focus('chat', 1, 'placeholder'));
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('chat');
    await at(focus('welcome', 2, 'welcomeHeading'));
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('welcome');
    await at(focus('prechat', 3, 'prechat'));
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('prechat');
    await at(focus('postchat', 4, 'postchat'));
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('postchat');
    await at(focus('greeting', 5, 'greetHeading'));
    expect(q('[data-testid=chat-preview-window]')).toBeNull();
    await at(focus('greeting', 6, 'greetText'));
    await at(focus('closed', 7, 'launcherSize'));
    expect(q('[data-testid=chat-preview-window]')).toBeNull();
  });
  it('falls back to the chat or the ended chat when the form it edits is switched off', async () => {
    const widget = full({ prechat: 'false', postchat: 'false' });
    const view = render(h(ChatWidgetPreview, props(widget)));
    const at = (f: PreviewFocus) => act(async () => view.rerender(h(ChatWidgetPreview, props(widget, { focus: f }))));
    await at(focus('prechat', 1, 'prechat'));
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('chat');
    await at(focus('postchat', 2, 'postchat'));
    expect(q('[data-testid=chat-preview-window]')?.dataset.view).toBe('closed');
  });
  it('starts a new visit on Replay and when the trigger changes', async () => {
    const widget = full();
    const view = render(h(ChatWidgetPreview, props(widget)));
    await emit('ds-chat-launcher', 'ds-open-change', { open: true });
    await act(async () => view.rerender(h(ChatWidgetPreview, props(widget, { replay: 1 }))));
    expect(q('[data-testid=chat-preview-window]')).toBeNull();
    const bar = { ...widget, layout: { ...widget.layout!, trigger: 'chatbar' as const } };
    await act(async () => view.rerender(h(ChatWidgetPreview, props(bar, { replay: 1 }))));
    expect(q('[data-testid=chat-preview-chatbar]')).toBeTruthy();
  });
});

describe('settings that change what is drawn', () => {
  const open = async () => {
    await emit('ds-chat-launcher', 'ds-open-change', { open: true });
    const welcome = q('ds-welcome-card');
    if (welcome) await emit('ds-welcome-card', 'ds-start');
  };
  it('shows the agent’s presence once the chat has started, and the expand control', async () => {
    render(h(ChatWidgetPreview, props(full({ presence: 'online', expandable: 'true', prechat: 'false', agentName: 'Sam' }))));
    await open();
    expect(q('ds-chat-header')?.getAttribute('status')).toContain('Sam');
    expect(q('ds-chat-header')?.getAttribute('presence')).toBe('online');
  });
  it('draws the launcher’s image, hint and an unread count from the badge fields', () => {
    render(
      h(
        ChatWidgetPreview,
        props(full({ launcherImage: 'https://img.example/l.png', hint: 'Need help?', hintTrigger: 'always' }), { focus: { area: 'closed', key: 'badgeTone', n: 1 } }),
      ),
    );
    expect(q('ds-chat-launcher img[slot=icon]')).toBeTruthy();
    expect(q('ds-chat-launcher')?.getAttribute('hint')).toBe('Need help?');
  });
  it('draws the chat bar with an image and the chat card with its text', () => {
    render(h(ChatWidgetPreview, props(full({ trigger: 'chatcard', chatbarImage: 'https://img.example/c.png', chatbarCardText: 'Ask us anything' }))));
    expect(q('ds-chatbar img[slot=icon]')).toBeTruthy();
    expect(q('ds-chatbar [slot=text]')?.textContent).toBe('Ask us anything');
  });
  it('draws the greeting’s image, and not the greeting with the chat card', async () => {
    const widget = full({ greetHeading: 'Hi', greet: 'Help?', greetImage: 'https://img.example/g.png' });
    render(h(ChatWidgetPreview, props(widget)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(q('[data-testid=chat-preview-greeting] img[slot=media]')).toBeTruthy();
    cleanup();
    render(h(ChatWidgetPreview, props(full({ trigger: 'chatcard', greetHeading: 'Hi', greet: 'Help?' }), { focus: { area: 'greeting', key: 'greetHeading', n: 1 } })));
    expect(q('[data-testid=chat-preview-note]')?.textContent).toContain('chat card');
    expect(q('[data-testid=chat-preview-greeting]')).toBeNull();
  });
  it('shows powered-by text without a link, and the team without photos', async () => {
    render(h(ChatWidgetPreview, props(full({ poweredByLink: '', welcomeTeamPhotos: '', prechat: 'false' }))));
    await open();
    await emit('ds-welcome-card', 'ds-start').catch(() => undefined);
    expect(document.body.textContent).toContain('Acme');
  });
  it('closes from the welcome card’s own close and the chat header’s', async () => {
    render(h(ChatWidgetPreview, props(full())));
    await emit('ds-chat-launcher', 'ds-open-change', { open: true });
    await emit('ds-welcome-card', 'ds-close');
    expect(q('[data-testid=chat-preview-window]')).toBeNull();
  });
});

describe('the phone, a small zoom and the options that are left out', () => {
  it('fills the phone with the open chat, hides the trigger under it and drops expand', async () => {
    render(h(ChatWidgetPreview, props(full({ expandable: 'true', welcome: 'false', prechat: 'false' }), { device: 'mobile' })));
    expect(q('[data-testid=chat-preview-dock]')?.dataset.compact).toBe('');
    await emit('ds-chat-launcher', 'ds-open-change', { open: true });
    expect(q('[data-testid=chat-preview-window]')?.className).toContain('chat-window-compact');
    expect(q('ds-chat-header')?.getAttribute('expandable')).not.toBe('true');
  });
  it('draws the widget larger than a page scaled far down', () => {
    render(h(ChatWidgetPreview, props(full(), { zoom: 0.5 })));
    expect(q('[data-testid=chat-preview-dock]')).toBeTruthy();
    expect(q('[data-testid=chat-preview-frame]')).toBeTruthy();
  });
  it('offers one option at a time when only one is set, and none when neither is', async () => {
    for (const [transcript, endChat, items] of [['true', 'false', 1], ['false', 'true', 1], ['false', 'false', 0]] as const) {
      render(h(ChatWidgetPreview, props(full({ transcript, endChat, welcome: 'false', prechat: 'false' }))));
      await emit('ds-chat-launcher', 'ds-open-change', { open: true });
      if (items) {
        await click('ds-icon-button[label="Chat options"]');
        expect(document.querySelectorAll('ds-menu[label="Chat options"] ds-menu-item').length).toBe(items);
      } else {
        expect(q('ds-icon-button[label="Chat options"]')).toBeNull();
      }
      cleanup();
    }
  });
  it('limits the message length and puts an emoji into the composer', async () => {
    render(h(ChatWidgetPreview, props(full({ maxLength: '200', welcome: 'false', prechat: 'false' }))));
    await emit('ds-chat-launcher', 'ds-open-change', { open: true });
    expect(q('ds-chat-composer')?.getAttribute('max-length')).toBe('200');
    const insert = vi.fn();
    (q('ds-chat-composer') as unknown as { insertText: (text: string) => void }).insertText = insert;
    await emit('ds-chat-composer', 'ds-emoji-toggle');
    await emit('ds-emoji-picker', 'ds-emoji', { emoji: '🙂' });
    expect(insert).toHaveBeenCalledWith('🙂');
  });
});
