import { css, html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement } from '../../base/ds-element.ts';

/**
 * The chat window shell (`<ds-chat-panel open label="Chat with Acme">`): a card
 * with a header, a body that scrolls, a composer and a footer, each a slot.
 * It holds no chat state: the app fills the slots (a `ds-chat-header`, a
 * `ds-message-list` or a `ds-chat-form`, a `ds-chat-composer`, a `ds-chat-footer`)
 * and puts popups (a `ds-menu`, a `ds-emoji-picker`) over the body: those of the
 * composer (attach, emoji) in `overlay`, at the bottom, and those of the header
 * (its options menu) in `header-overlay`, right under the header at the inline
 * end, below its action buttons.
 *
 * It is a labelled, non-modal `dialog` region. `open` shows it with a short
 * transition (none under reduced motion; hidden content is not focusable).
 * `expanded` makes it wider; `fill` makes it fill its container (small screens).
 *
 * @slot header - The header.
 * @slot - The body (messages, a form, a status view).
 * @slot composer - The composer.
 * @slot footer - The footer.
 * @slot overlay - Popups shown over the bottom of the body, by the composer.
 * @slot header-overlay - Popups shown over the top of the body, under the header's actions.
 * @csspart panel - The card.
 *
 * @tagname ds-chat-panel
 */
export class DsChatPanel extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      /* A flex column, so the card shrinks (down to its header and composer) when its container,
         e.g. ds-chat-widget-layout in a short viewport, caps the host's height. */
      :host {
        display: flex;
        flex-direction: column;
        min-block-size: 0;
      }
      .panel {
        position: relative;
        display: flex;
        flex: 0 1 auto;
        min-block-size: 0;
        flex-direction: column;
        inline-size: calc(var(--ds-spacing-xxxl) * 11);
        block-size: calc(var(--ds-spacing-xxxl) * 17);
        max-inline-size: 100%;
        max-block-size: 100%;
        overflow: hidden;
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-xlarge);
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        box-shadow: var(--ds-shadow-16);
        font-family: var(--ds-font-family-base);
        transform-origin: bottom right;
        transition:
          opacity var(--ds-motion-duration-slow) var(--ds-motion-easing-standard),
          transform var(--ds-motion-duration-slow) var(--ds-motion-easing-emphasized),
          visibility var(--ds-motion-duration-slow),
          inline-size var(--ds-motion-duration-normal) var(--ds-motion-easing-standard);
      }
      .panel:dir(rtl) {
        transform-origin: bottom left;
      }
      :host([expanded]) .panel {
        inline-size: calc(var(--ds-spacing-xxxl) * 15);
      }
      :host([fill]) .panel {
        inline-size: 100%;
        block-size: 100%;
        border-radius: 0;
      }
      :host(:not([open])) .panel {
        visibility: hidden;
        opacity: 0;
        transform: translateY(var(--ds-spacing-l)) scale(0.96);
      }
      .body {
        position: relative;
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        min-block-size: 0;
        background-color: var(--ds-color-surface-canvas);
      }
      .body ::slotted(:not([slot])) {
        flex: 1 1 auto;
        min-block-size: 0;
      }
      .overlay,
      .header-overlay {
        position: absolute;
        z-index: 1;
      }
      .overlay {
        inset-block-end: var(--ds-spacing-s);
        inset-inline-start: var(--ds-spacing-s);
      }
      .header-overlay {
        inset-block-start: var(--ds-spacing-xs);
        inset-inline-end: var(--ds-spacing-s);
      }
      @media (prefers-reduced-motion: reduce) {
        .panel {
          transition: none;
        }
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open = false;
  @property({ type: Boolean, reflect: true }) accessor expanded = false;
  @property({ type: Boolean, reflect: true }) accessor fill = false;
  /** Accessible name of the chat window. */
  @property() accessor label = 'Chat';

  protected override render(): TemplateResult {
    return html`<section part="panel" class="panel" role="dialog" aria-label=${this.label} aria-hidden=${this.open ? 'false' : 'true'}>
      <slot name="header"></slot>
      <div class="body">
        <slot></slot>
        <div class="header-overlay"><slot name="header-overlay"></slot></div>
        <div class="overlay"><slot name="overlay"></slot></div>
      </div>
      <slot name="composer"></slot>
      <slot name="footer"></slot>
    </section>`;
  }
}
