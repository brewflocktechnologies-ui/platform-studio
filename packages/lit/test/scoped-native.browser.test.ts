/**
 * Scoped registries, native implementation: internal elements resolve in the
 * component's own registry, so a page's global definitions (or another
 * version's internals) with the same tag names never collide.
 */
import { describe, expect, it } from 'vitest';
import { LitElement } from 'lit';
import { html } from 'lit/static-html.js';
import { DsChatLauncher, DsIconButton, ScopedElementsMixin, hasNativeScopedRegistries } from '../src';
import { mount, settle } from './fixture';

/** A page's own, unrelated `ds-icon-button`, defined globally first. */
class PageIconButton extends HTMLElement {}
customElements.define('ds-icon-button', PageIconButton);
customElements.define('ds-chat-launcher', DsChatLauncher);

class ItemV1 extends LitElement {
  override render() {
    return 'v1';
  }
}
class ItemV2 extends LitElement {
  override render() {
    return 'v2';
  }
}
class WidgetV1 extends ScopedElementsMixin(LitElement) {
  static override scopedElements = { 'x-item': ItemV1 };
  override render() {
    const item = this.scopedTag('x-item');
    return html`<${item}></${item}>`;
  }
}
class WidgetV2 extends ScopedElementsMixin(LitElement) {
  static override scopedElements = { 'x-item': ItemV2 };
  override render() {
    const item = this.scopedTag('x-item');
    return html`<${item}></${item}>`;
  }
}
customElements.define('x-widget-v1', WidgetV1);
customElements.define('x-widget-v2', WidgetV2);

describe('scoped registries (native)', () => {
  it('runs on the native implementation', () => {
    expect(hasNativeScopedRegistries()).toBe(true);
  });

  it("a page's global ds-icon-button does not replace the launcher's internal one", async () => {
    const launcher = await mount<DsChatLauncher>('<ds-chat-launcher></ds-chat-launcher>');
    const inner = launcher.shadowRoot!.querySelector('.launcher')!;
    expect(inner.localName).toBe('ds-icon-button');
    expect(inner).toBeInstanceOf(DsIconButton);
    expect(document.createElement('ds-icon-button')).toBeInstanceOf(PageIconButton);
    expect(customElements.get('ds-icon-button')).toBe(PageIconButton);
  });

  it('two widget versions scope the same internal tag to different classes', async () => {
    const wrapper = await mount<HTMLDivElement>('<div><x-widget-v1></x-widget-v1><x-widget-v2></x-widget-v2></div>');
    await settle(wrapper);
    const [v1, v2] = [...wrapper.children].map((w) => w.shadowRoot!.querySelector('x-item')!);
    expect(v1).toBeInstanceOf(ItemV1);
    expect(v2).toBeInstanceOf(ItemV2);
    expect(v1.shadowRoot!.textContent).toBe('v1');
    expect(v2.shadowRoot!.textContent).toBe('v2');
    expect(customElements.get('x-item')).toBeUndefined();
  });
});
