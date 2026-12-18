import { css, html, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { DsElement, focusDelegatingShadowRoot } from '../../base/ds-element.ts';

/**
 * Scrollable conversation log (`role="log"`, `aria-live="polite"`): screen
 * readers announce appended messages without interrupting. It is focusable so
 * keyboard users can scroll it, and it follows new messages while the reader
 * is at the end (scrolling back up pauses that).
 *
 * @slot - `ds-message-bubble` elements (and e.g. a `ds-typing-indicator`).
 *
 * @tagname ds-message-list
 */
export class DsMessageList extends DsElement {
  static override readonly shadowRootOptions = focusDelegatingShadowRoot;
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
        min-block-size: 0;
      }
      .log {
        block-size: 100%;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: var(--ds-spacing-l);
        background-color: var(--ds-color-surface-canvas);
      }
      .content {
        display: flex;
        flex-direction: column;
        gap: var(--ds-spacing-s);
      }
      .log:focus-visible {
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: calc(-1 * var(--ds-focus-width));
      }
    `,
  ];

  /** Accessible name of the log. */
  @property() accessor label = 'Messages';

  @query('.log') private accessor log!: HTMLElement;
  @query('.content') private accessor content!: HTMLElement;

  #followEnd = true;
  /** Where our last automatic scroll landed; scrolling above it means the reader scrolled back. */
  #autoScrollTop = 0;
  // Messages render (and grow) after they are slotted, so follow the content size, not slot changes.
  #resize = new ResizeObserver(() => {
    // Scroll after this observation round, so scrolling never re-enters the observer (WebKit reports a loop error).
    if (this.#followEnd) requestAnimationFrame(() => this.scrollToEnd());
  });

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.#resize.observe(this.content);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#resize.disconnect();
  }

  protected override firstUpdated(): void {
    this.#resize.observe(this.content);
  }

  protected override render(): TemplateResult {
    return html`<div class="log" part="log" role="log" aria-live="polite" aria-label=${this.label} tabindex="0" @scroll=${this.#onScroll}>
      <div class="content"><slot></slot></div>
    </div>`;
  }

  /** Focuses the log itself, so keyboard users can scroll it. */
  override focus(options?: FocusOptions): void {
    this.log.focus(options);
  }

  /** Scrolls to the newest message. */
  scrollToEnd(): void {
    this.log.scrollTop = this.log.scrollHeight;
    this.#autoScrollTop = this.log.scrollTop;
  }

  #onScroll(): void {
    const { scrollTop, scrollHeight, clientHeight } = this.log;
    this.#followEnd = scrollTop >= this.#autoScrollTop || scrollHeight - scrollTop - clientHeight < 1;
  }
}
