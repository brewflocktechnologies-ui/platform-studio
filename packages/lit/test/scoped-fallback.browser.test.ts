/**
 * Browsers without scoped registries (forced here by hiding the native API):
 * internal elements get global aliases with an unpredictable per-page suffix,
 * so a page's own tags of the same name (defined first) never collide, and
 * nothing is patched on the page (no polyfill).
 */
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from '@vitest/browser/context';
import { DsChatComposer, DsChatLauncher, DsIconButton, hasNativeScopedRegistries } from '../src';
import { mount, settle } from './fixture';

class PageIconButton extends HTMLElement {}

describe('scoped elements without native scoped registries', () => {
  it('falls back without touching the global DOM APIs', () => {
    const attachShadow = Element.prototype.attachShadow;
    const define = CustomElementRegistry.prototype.define;
    delete (CustomElementRegistry.prototype as { initialize?: unknown }).initialize;
    expect(hasNativeScopedRegistries()).toBe(false);
    customElements.define('ds-icon-button', PageIconButton); // the page, before us
    customElements.define('ds-chat-launcher', DsChatLauncher);
    customElements.define('ds-chat-composer', DsChatComposer);
    expect(Element.prototype.attachShadow).toBe(attachShadow);
    expect(CustomElementRegistry.prototype.define).toBe(define);
    expect('CustomElementRegistryPolyfill' in window).toBe(false);
  });

  it("aliases the launcher's internal icon button, isolated from the page's", async () => {
    const launcher = await mount<DsChatLauncher>('<ds-chat-launcher></ds-chat-launcher>');
    const inner = launcher.shadowRoot!.querySelector('.launcher')!;
    expect(inner).toBeInstanceOf(DsIconButton);
    expect(inner.localName).toMatch(/^ds-icon-button-[a-z0-9]{8}$/);
    expect(document.createElement('ds-icon-button')).toBeInstanceOf(PageIconButton);

    await userEvent.click(page.getByRole('button', { name: 'Chat' }));
    await settle(launcher);
    expect(launcher.open).toBe(true);
  });

  it('reuses one alias per class across components, and form-associated internals still work', async () => {
    const composer = await mount<DsChatComposer>('<ds-chat-composer></ds-chat-composer>');
    const sendButton = composer.shadowRoot!.querySelector('.send')!;
    const launcher = await mount<DsChatLauncher>('<ds-chat-launcher></ds-chat-launcher>');
    expect(launcher.shadowRoot!.querySelector('.launcher')!.localName).toBe(sendButton.localName);

    const sent = vi.fn();
    composer.addEventListener('ds-send', (e) => sent((e as CustomEvent).detail));
    await userEvent.type(page.getByRole('textbox', { name: 'Message' }), 'Hello{Enter}');
    expect(sent).toHaveBeenCalledWith({ text: 'Hello' });
  });
});
