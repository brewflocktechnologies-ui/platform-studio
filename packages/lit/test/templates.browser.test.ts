// Templates: ds-chat-widget-layout.
import { describe, expect, it } from 'vitest';
import '../src/define';
import type { DsChatPanel, DsChatWidgetLayout } from '../src';
import { mount, settle, systemTokens } from './fixture';

/** A positioned stage the layout places itself in (`position="absolute"`). */
const stage = (layout: string) => `<div style="position: relative; inline-size: 400px; block-size: 480px">${layout}</div>`;
const widget = (attributes = '') => `<ds-chat-widget-layout position="absolute" ${attributes}>
  <ds-chat-panel slot="panel" label="Chat"></ds-chat-panel>
  <ds-greet-window slot="greet" heading="Hi"></ds-greet-window>
  <ds-chat-launcher slot="trigger"></ds-chat-launcher>
</ds-chat-widget-layout>`;

describe('ds-chat-widget-layout', () => {
  it('puts the trigger in the bottom inline-end corner, inset by a spacing token, mirrored in RTL', async () => {
    for (const [dir, side] of [['ltr', 'right'], ['rtl', 'left']] as const) {
      const container = await mount<HTMLDivElement>(stage(widget()), { dir });
      const box = container.getBoundingClientRect();
      const launcher = container.querySelector('ds-chat-launcher')!.getBoundingClientRect();
      const inset = parseFloat(systemTokens('default', 'light')['spacing.l']);
      expect(box.bottom - launcher.bottom, dir).toBeCloseTo(inset, 0);
      const gap = side === 'right' ? box.right - launcher.right : launcher.left - box.left;
      expect(gap, dir).toBeCloseTo(inset, 0);
    }
  });

  it('corner="start" uses the other bottom corner', async () => {
    const container = await mount<HTMLDivElement>(stage(widget('corner="start"')));
    const box = container.getBoundingClientRect();
    const launcher = container.querySelector('ds-chat-launcher')!.getBoundingClientRect();
    expect(launcher.left - box.left).toBeCloseTo(parseFloat(systemTokens('default', 'light')['spacing.l']), 0);
  });

  it('corner="top-end" puts the trigger at the top and the panel below it', async () => {
    const container = await mount<HTMLDivElement>(stage(widget('corner="top-end"')));
    const box = container.getBoundingClientRect();
    const launcher = container.querySelector('ds-chat-launcher')!.getBoundingClientRect();
    const inset = parseFloat(systemTokens('default', 'light')['spacing.l']);
    expect(launcher.top - box.top).toBeCloseTo(inset, 0);
    expect(box.right - launcher.right).toBeCloseTo(inset, 0);
    const panel = container.querySelector<DsChatPanel>('ds-chat-panel')!;
    panel.open = true;
    await settle(panel);
    expect(panel.getBoundingClientRect().top).toBeGreaterThanOrEqual(launcher.bottom);
    const start = await mount<HTMLDivElement>(stage(widget('corner="top-start"')));
    const startLauncher = start.querySelector('ds-chat-launcher')!.getBoundingClientRect();
    expect(startLauncher.left - start.getBoundingClientRect().left).toBeCloseTo(inset, 0);
  });

  it('stacks an open panel above the trigger; closed ones neither move the trigger nor take clicks', async () => {
    const container = await mount<HTMLDivElement>(stage(widget()));
    const layout = container.querySelector<DsChatWidgetLayout>('ds-chat-widget-layout')!;
    const launcherBottom = () => container.querySelector('ds-chat-launcher')!.getBoundingClientRect().bottom;
    const closedBottom = launcherBottom();
    expect(getComputedStyle(layout).pointerEvents).toBe('none');
    // An empty spot above the launcher, where the hidden panel is: the click reaches the page.
    const launcherBox = container.querySelector('ds-chat-launcher')!.getBoundingClientRect();
    const hit = document.elementFromPoint(launcherBox.left - 40, launcherBox.top - 80);
    expect(hit).toBe(container);
    const panel = container.querySelector<DsChatPanel>('ds-chat-panel')!;
    panel.open = true;
    await settle(container);
    expect(launcherBottom()).toBe(closedBottom);
    const panelBox = panel.shadowRoot!.querySelector('[part="panel"]')!.getBoundingClientRect();
    expect(panelBox.bottom).toBeLessThanOrEqual(container.querySelector('ds-chat-launcher')!.getBoundingClientRect().top);
    expect(getComputedStyle(panel).pointerEvents).toBe('auto');
  });

  it('shrinks an open panel to the space above the trigger in a short viewport', async () => {
    const container = await mount<HTMLDivElement>(stage(widget()));
    const panel = container.querySelector<DsChatPanel>('ds-chat-panel')!;
    panel.open = true;
    await settle(container);
    const box = container.getBoundingClientRect();
    const card = panel.shadowRoot!.querySelector('[part="panel"]')!.getBoundingClientRect();
    const inset = parseFloat(systemTokens('default', 'light')['spacing.l']);
    expect(card.top).toBeGreaterThanOrEqual(box.top + inset - 1);
    expect(card.height).toBeLessThan(parseFloat(systemTokens('default', 'light')['spacing.xxxl']) * 17);
  });
});
