import { css, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { live } from 'lit/directives/live.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit, focusDelegatingShadowRoot } from '../../base/ds-element.ts';
import { sendIcon } from '../../base/icons.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';
import type { SendDetail } from '../chat-composer/ds-chat-composer.ts';

export type GreetInputLayout = 'joined' | 'separated';

/**
 * A one-line "start the conversation" field for a greeting card
 * (`<ds-greet-input placeholder="Write your message…">`). Enter or the send
 * button fires `ds-greet-submit` with the trimmed text and clears the field.
 * Every edit fires `ds-draft-change` (as `ds-chat-composer` does), so an app can
 * carry text typed but not sent into the conversation's composer.
 *
 * `layout="joined"` puts the send button inside the pill; `"separated"` beside it.
 *
 * @fires ds-greet-submit - With `detail.text`.
 * @fires ds-draft-change - On every edit; `detail.text` is the draft.
 * @csspart field - The pill around the input.
 *
 * @tagname ds-greet-input
 */
export class DsGreetInput extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-icon-button': DsIconButton };
  static override readonly shadowRootOptions = focusDelegatingShadowRoot;
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .greet {
        display: flex;
        align-items: center;
        gap: var(--ds-spacing-s);
      }
      .field {
        display: flex;
        flex: 1 1 auto;
        align-items: center;
        gap: var(--ds-spacing-xs);
        min-inline-size: 0;
        padding-block: var(--ds-spacing-xs);
        padding-inline: var(--ds-spacing-l) var(--ds-spacing-xs);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-1);
        border-radius: var(--ds-radius-circular);
        background-color: var(--ds-color-background-1);
        box-shadow: var(--ds-shadow-8);
      }
      .separated .field {
        padding-inline-end: var(--ds-spacing-l);
      }
      .field:focus-within {
        border-color: var(--ds-color-brand-stroke);
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: var(--ds-stroke-width-thin);
      }
      input {
        flex: 1 1 auto;
        min-inline-size: 0;
        min-block-size: var(--ds-size-control-height);
        margin: 0;
        padding: 0;
        border: 0;
        background-color: transparent;
        color: var(--ds-color-foreground-1);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-300);
        outline: none;
      }
      input::placeholder {
        color: var(--ds-color-foreground-3);
        opacity: 1;
      }
      .send::part(control) {
        border-radius: var(--ds-radius-circular);
      }
      .icon-svg:dir(rtl) {
        transform: scaleX(-1);
      }
    `,
  ];

  @property() accessor placeholder = '';
  /** Accessible name of the field. */
  @property() accessor label = 'Message';
  @property({ attribute: 'send-label' }) accessor sendLabel = 'Send';
  @property({ reflect: true }) accessor layout: GreetInputLayout = 'joined';

  @state() private accessor text = '';

  #submit(): void {
    const text = this.text.trim();
    if (!text) return;
    emit<SendDetail>(this, 'ds-greet-submit', { text });
    this.text = '';
  }

  #onInput(event: Event): void {
    this.text = (event.target as HTMLInputElement).value;
    emit<SendDetail>(this, 'ds-draft-change', { text: this.text });
  }

  #onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    this.#submit();
  }

  protected override render(): TemplateResult {
    const button = this.scopedTag('ds-icon-button');
    const send = html`<${button} class="send" variant="primary" .label=${this.sendLabel} ?disabled=${!this.text.trim()} @click=${this.#submit}
      >${sendIcon}</${button}
    >`;
    const joined = this.layout === 'joined';
    return html`<div class=${classMap({ greet: true, separated: !joined })}>
      <div part="field" class="field">
        <input
          type="text"
          aria-label=${this.label}
          placeholder=${this.placeholder}
          .value=${live(this.text)}
          @input=${this.#onInput}
          @keydown=${this.#onKeydown}
        />
        ${joined ? send : ''}
      </div>
      ${joined ? '' : send}
    </div>`;
  }
}
