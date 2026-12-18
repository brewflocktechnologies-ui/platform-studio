/**
 * Base class and shared helpers for every `@ds/lit` component.
 *
 * Styles live only in `static styles = css\`…\``, consume canonical `--ds-*`
 * tokens (inherited from `[data-ds-system]` in apps, or from the embed's inner
 * `.ds-root`), and use logical properties so `dir="rtl"` mirrors layout.
 */
import { LitElement, css, type CSSResultGroup } from 'lit';

/** Shared resets: border-box sizing and a `hidden` that beats component `display` rules. */
export const resetStyles = css`
  :host {
    box-sizing: border-box;
  }
  :host([hidden]),
  [hidden] {
    display: none !important;
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  .visually-hidden {
    position: absolute;
    inline-size: var(--ds-stroke-width-thin);
    block-size: var(--ds-stroke-width-thin);
    margin: 0;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }
`;

export abstract class DsElement extends LitElement {
  static override readonly styles: CSSResultGroup = resetStyles;
}

/** Shadow-root options for interactive components: focusing the host focuses the inner control. */
export const focusDelegatingShadowRoot: ShadowRootInit = { ...LitElement.shadowRootOptions, delegatesFocus: true };

/** Dispatches a bubbling, composed `CustomEvent`, so it crosses shadow boundaries to the page. */
export function emit<T>(target: EventTarget, type: string, detail: T): boolean {
  return target.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true, cancelable: true }));
}

/** True when a slot has elements or non-whitespace text assigned. */
export function slotHasContent(slot: HTMLSlotElement): boolean {
  return slot
    .assignedNodes({ flatten: true })
    .some((node) => node.nodeType === Node.ELEMENT_NODE || (node.textContent ?? '').trim() !== '');
}
