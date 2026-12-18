import { css, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { html } from 'lit/static-html.js';
import { DsElement, slotHasContent } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';

export type MessageSender = 'own' | 'other' | 'system';
export type MessageDelivery = '' | 'sending' | 'sent' | 'delivered' | 'read';

function deliveryGlyph(delivery: MessageDelivery): string {
  if (delivery === 'sent') return 'check';
  if (delivery === 'sending') return '';
  return 'double-check';
}

const deliveryWords: Record<Exclude<MessageDelivery, ''>, string> = {
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
};

/**
 * One chat message.
 *
 * - `sender="own"` sits at the inline end on `color.message.own.*`; `"other"`
 *   at the inline start on `color.message.other.*`; `"system"` is a centred note
 *   (joined the chat, chat ended) without a bubble.
 * - The author is always available to screen readers, and shown visually for others.
 * - `delivery` adds a tick after the time on your own messages: one for `sent`,
 *   two for `delivered`, two at full strength for `read`. The state is read out
 *   (`delivery-label` overrides the English word).
 * - The `attachment` slot shows an image or file above the text, and the `avatar`
 *   slot an avatar beside messages from others (the app decides which message of a
 *   run gets one).
 *
 * @slot - Message content.
 * @slot attachment - An image or file link above the text.
 * @slot avatar - An avatar at the inline start (others' messages).
 * @csspart bubble - The bubble (or the system note).
 *
 * @tagname ds-message-bubble
 */
export class DsMessageBubble extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-icon': DsIcon };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .row {
        display: flex;
        align-items: flex-end;
        justify-content: flex-start;
        gap: var(--ds-spacing-s);
      }
      .row.own {
        justify-content: flex-end;
      }
      .row.system {
        justify-content: center;
      }
      .bubble {
        display: flex;
        flex-direction: column;
        gap: var(--ds-spacing-xxs);
        max-inline-size: 80%;
        padding-block: var(--ds-spacing-s);
        padding-inline: var(--ds-spacing-m);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-large);
        border-end-start-radius: var(--ds-radius-small);
        background-color: var(--ds-color-message-other-background);
        color: var(--ds-color-message-other-foreground);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
        overflow-wrap: anywhere;
      }
      /* Messages keep their line breaks (Shift+Enter in the composer). */
      .text {
        white-space: pre-wrap;
      }
      .own .bubble {
        border-color: transparent;
        border-end-start-radius: var(--ds-radius-large);
        border-end-end-radius: var(--ds-radius-small);
        background-color: var(--ds-color-message-own-background);
        color: var(--ds-color-message-own-foreground);
      }
      .system .bubble {
        max-inline-size: 100%;
        padding: 0;
        border: 0;
        background-color: transparent;
        color: var(--ds-color-foreground-3);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
        text-align: center;
      }
      .author {
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-200);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-200);
      }
      .attachment ::slotted(img) {
        display: block;
        max-inline-size: 100%;
        border-radius: var(--ds-radius-medium);
      }
      .meta {
        display: inline-flex;
        align-items: center;
        align-self: flex-end;
        gap: var(--ds-spacing-xxs);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
      }
      .tick {
        font-size: var(--ds-font-size-300);
        opacity: 0.7;
      }
      .tick.read {
        opacity: 1;
      }
      .avatar {
        display: inline-flex;
        flex-shrink: 0;
      }
    `,
  ];

  @property({ reflect: true }) accessor sender: MessageSender = 'other';
  /** Who wrote the message; visually hidden for your own messages. */
  @property() accessor author = '';
  /** Display time, already formatted for the reader's locale. */
  @property() accessor time = '';
  /** Delivery state of your own message. */
  @property({ reflect: true }) accessor delivery: MessageDelivery = '';
  /** Overrides the spoken delivery state (for other languages). */
  @property({ attribute: 'delivery-label' }) accessor deliveryLabel = '';

  @state() private accessor hasAttachment = false;
  @state() private accessor hasAvatar = false;

  #renderDelivery(): TemplateResult | typeof nothing {
    if (this.sender !== 'own' || !this.delivery) return nothing;
    const icon = this.scopedTag('ds-icon');
    const word = this.deliveryLabel || deliveryWords[this.delivery];
    const glyph = deliveryGlyph(this.delivery);
    const tick = glyph
      ? html`<${icon} class=${classMap({ tick: true, read: this.delivery === 'read' })} name=${glyph}></${icon}>`
      : nothing;
    return html`${tick}<span class="visually-hidden">${word}</span>`;
  }

  protected override render(): TemplateResult {
    const own = this.sender === 'own';
    const system = this.sender === 'system';
    const showMeta = !system && (this.time || (own && this.delivery));
    const authorClass = own ? 'visually-hidden' : 'author';
    const author = this.author && !system ? html`<span class=${authorClass}>${this.author}</span>` : nothing;
    const time = this.time ? html`<span class="time">${this.time}</span>` : nothing;
    const meta = showMeta ? html`<span class="meta">${time}${this.#renderDelivery()}</span>` : nothing;
    return html`<div class=${classMap({ row: true, own, system })}>
      <span class="avatar" ?hidden=${own || system || !this.hasAvatar}
        ><slot name="avatar" @slotchange=${(e: Event) => (this.hasAvatar = slotHasContent(e.target as HTMLSlotElement))}></slot
      ></span>
      <div class="bubble" part="bubble">
        ${author}
        <div class="attachment" ?hidden=${!this.hasAttachment}>
          <slot name="attachment" @slotchange=${(e: Event) => (this.hasAttachment = slotHasContent(e.target as HTMLSlotElement))}></slot>
        </div>
        <div class="text"><slot></slot></div>
        ${meta}
      </div>
    </div>`;
  }
}
