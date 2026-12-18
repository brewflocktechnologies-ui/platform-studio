import { css, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsButton } from '../../atoms/button/ds-button.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsSpinner } from '../../atoms/spinner/ds-spinner.ts';

export type ChatState = 'connecting' | 'queued' | 'sent' | 'closed';

const defaults: Record<ChatState, { heading: string; message: string }> = {
  connecting: { heading: 'Connecting…', message: '' },
  queued: { heading: 'You are in the queue', message: 'An agent will be with you shortly.' },
  sent: { heading: 'Message sent', message: 'We will get back to you by email.' },
  closed: { heading: 'This chat has ended', message: 'Thanks for chatting with us.' },
};

/**
 * The body of a chat panel when there is no conversation to show
 * (`<ds-chat-status state="queued" position="3">`):
 *
 * - `connecting`: a spinner (announced);
 * - `queued`: the place in line, large, in the brand colour (announced as it changes);
 * - `sent`: a confirmation after an offline message;
 * - `closed`: the chat ended, with a "Start a new chat" button (`ds-start-new`).
 *
 * `heading` and `message` override the English defaults; the default slot adds
 * content (e.g. the details that were sent).
 *
 * @slot - Extra content under the message.
 * @fires ds-start-new - The "Start a new chat" button was pressed (`closed`).
 * @csspart status - The status block.
 *
 * @tagname ds-chat-status
 */
export class DsChatStatus extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-spinner': DsSpinner, 'ds-icon': DsIcon, 'ds-button': DsButton };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: flex;
        align-items: center;
        justify-content: center;
        min-block-size: 0;
      }
      .status {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ds-spacing-s);
        max-inline-size: calc(var(--ds-spacing-xxxl) * 9);
        padding: var(--ds-spacing-xxl);
        color: var(--ds-color-foreground-1);
        font-family: var(--ds-font-family-base);
        text-align: center;
      }
      .position {
        margin: 0;
        color: var(--ds-color-brand-foreground);
        font-size: calc(var(--ds-font-size-700) * 1.5);
        font-weight: var(--ds-font-weight-bold);
        line-height: 1;
        font-variant-numeric: tabular-nums;
      }
      .badge {
        display: inline-flex;
        padding: var(--ds-spacing-m);
        border-radius: var(--ds-radius-circular);
        font-size: var(--ds-font-size-600);
      }
      .sent .badge {
        background-color: var(--ds-color-status-success-background);
        color: var(--ds-color-status-success-foreground);
      }
      .closed .badge {
        background-color: var(--ds-color-status-info-background);
        color: var(--ds-color-status-info-foreground);
      }
      .heading {
        margin: 0;
        font-size: var(--ds-font-size-500);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }
      .message {
        margin: 0;
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
    `,
  ];

  @property({ reflect: true }) accessor state: ChatState = 'connecting';
  /** Place in the queue (`queued`). */
  @property({ type: Number }) accessor position = 0;
  @property({ attribute: 'position-label' }) accessor positionLabel = 'Your place in line';
  @property() accessor heading = '';
  @property() accessor message = '';
  @property({ attribute: 'start-new-label' }) accessor startNewLabel = 'Start a new chat';

  /** Focuses the "Start a new chat" button (`closed`), e.g. when the panel showing it opens. */
  override focus(options?: FocusOptions): void {
    this.renderRoot.querySelector<HTMLElement>('.start-new')?.focus(options);
  }

  protected override render(): TemplateResult {
    const spinner = this.scopedTag('ds-spinner');
    const icon = this.scopedTag('ds-icon');
    const button = this.scopedTag('ds-button');
    const heading = this.heading || defaults[this.state].heading;
    const message = this.message || defaults[this.state].message;
    const live = this.state === 'connecting' || this.state === 'queued';
    const badgeIcon = this.state === 'sent' ? 'check' : 'message-square';
    const badge =
      this.state === 'sent' || this.state === 'closed'
        ? html`<span class="badge"><${icon} name=${badgeIcon}></${icon}></span>`
        : nothing;
    return html`<div part="status" class="status ${this.state}" role=${live ? 'status' : nothing}>
      ${this.state === 'connecting' ? html`<${spinner} size="large" .label=${heading}></${spinner}>` : nothing}
      ${this.state === 'queued' && this.position > 0
        ? html`<p class="position"><span class="visually-hidden">${this.positionLabel}: </span>${this.position}</p>`
        : nothing}
      ${badge}
      ${this.state === 'connecting' ? nothing : html`<h3 class="heading">${heading}</h3>`}
      ${message ? html`<p class="message">${message}</p>` : nothing}
      <slot></slot>
      ${this.state === 'closed'
        ? html`<${button} class="start-new" variant="primary" @click=${() => emit(this, 'ds-start-new', null)}>${this.startNewLabel}</${button}>`
        : nothing}
    </div>`;
  }
}
