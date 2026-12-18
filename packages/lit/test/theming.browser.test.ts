/**
 * Theming comes only from inherited canonical tokens (design system × mode),
 * and layout mirrors under dir="rtl" because styles use logical properties.
 */
import { describe, expect, it } from 'vitest';
import { applyTokens } from '@ds/engine';
import { applyEmbedTokens, EMBED_ROOT_CLASS } from '@ds/engine/embed';
import '../src/define';
import type { DsButton } from '../src';
import { mount, part, rgb, settle, systemTokens } from './fixture';

describe('theming via tokens', () => {
  it.each([
    ['default', 'light'],
    ['default', 'dark'],
    ['alt', 'light'],
    ['alt', 'dark'],
  ] as const)('%s (%s): primary button and input follow the system tokens', async (system, mode) => {
    const tokens = systemTokens(system, mode);
    const wrapper = await mount<HTMLDivElement>('<div><ds-button variant="primary">Go</ds-button><ds-input label="Name"></ds-input></div>', {
      system,
      mode,
    });
    const control = part(wrapper.querySelector('ds-button')!, 'control');
    const input = part(wrapper.querySelector('ds-input')!, 'control');
    expect(getComputedStyle(control).backgroundColor).toBe(rgb(tokens['color.brand.background']));
    expect(getComputedStyle(control).borderRadius).toBe(tokens['radius.control']);
    expect(getComputedStyle(control).fontFamily.replace(/"/g, "'")).toBe(tokens['font.family.base']);
    expect(getComputedStyle(input).backgroundColor).toBe(rgb(tokens['color.background.1']));
  });

  it('switching tokens restyles live, without re-rendering', async () => {
    const button = await mount<DsButton>('<ds-button variant="primary">Go</ds-button>');
    const control = part(button, 'control');
    applyTokens(button.parentElement!, systemTokens('alt', 'dark'));
    expect(getComputedStyle(control).backgroundColor).toBe(rgb(systemTokens('alt', 'dark')['color.brand.background']));
  });

  it('inside an embed shadow root, tokens on .ds-root beat hostile page rules', async () => {
    const hostile = document.createElement('style');
    hostile.textContent = `:root { --ds-color-brand-background: rgb(255, 0, 0); } body { font: 30px serif; color: rgb(255, 0, 0); }
      embed-host { --ds-color-brand-background: rgb(255, 0, 0); color: rgb(255, 0, 0); }`;
    document.head.append(hostile);
    try {
      const host = await mount<HTMLElement>('<embed-host></embed-host>');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<div class="${EMBED_ROOT_CLASS}"><ds-button variant="primary">Go</ds-button></div>`;
      const tokens = systemTokens('default', 'light');
      applyEmbedTokens(shadow, tokens, 'light');
      await settle(shadow);
      const control = part(shadow.querySelector('ds-button')!, 'control');
      expect(getComputedStyle(control).backgroundColor).toBe(rgb(tokens['color.brand.background']));
      expect(getComputedStyle(control).fontSize).toBe(tokens['font.size.300']);
    } finally {
      hostile.remove();
    }
  });
});

describe('RTL (logical properties)', () => {
  it('own messages sit at the inline end: the left edge in RTL', async () => {
    const wrapper = await mount<HTMLDivElement>('<div style="inline-size: 40em"><ds-message-bubble sender="own">Hi</ds-message-bubble></div>', {
      dir: 'rtl',
    });
    const bubble = part(wrapper.querySelector('ds-message-bubble')!, 'bubble');
    expect(bubble.getBoundingClientRect().left).toBeCloseTo(wrapper.getBoundingClientRect().left, 0);
    expect(getComputedStyle(bubble).borderBottomLeftRadius).toBe(systemTokens('default', 'light')['radius.small']);
  });

  it('the composer puts send at the inline end (left) and mirrors its icon', async () => {
    const composer = await mount<HTMLElement>('<ds-chat-composer></ds-chat-composer>', { dir: 'rtl' });
    const field = composer.shadowRoot!.querySelector('.message')!;
    const send = composer.shadowRoot!.querySelector('.send')!;
    expect(send.getBoundingClientRect().right).toBeLessThanOrEqual(field.getBoundingClientRect().left);
    expect(getComputedStyle(send.querySelector('svg')!).transform).toBe('matrix(-1, 0, 0, 1, 0, 0)');
  });

  it('card actions sit at the inline end and field text starts at the right', async () => {
    const wrapper = await mount<HTMLDivElement>(
      '<div style="inline-size: 40em"><ds-card heading="Title"><ds-button slot="actions">Edit</ds-button></ds-card><ds-input label="Name"></ds-input></div>',
      { dir: 'rtl' },
    );
    const card = wrapper.querySelector('ds-card')!;
    const actions = card.shadowRoot!.querySelector('.actions')!.getBoundingClientRect();
    const heading = card.shadowRoot!.querySelector('.heading')!.getBoundingClientRect();
    expect(actions.right).toBeLessThan(heading.left);
    const input = part(wrapper.querySelector('ds-input')!, 'control');
    expect(getComputedStyle(input).textAlign).toBe('start');
    expect(getComputedStyle(input).direction).toBe('rtl');
  });
});
