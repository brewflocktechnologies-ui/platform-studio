import { css, nothing, type LitElement, type TemplateResult } from 'lit';
import { property, queryAll, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit, focusDelegatingShadowRoot } from '../../base/ds-element.ts';
import type { FieldValueDetail } from '../../atoms/field/ds-field-element.ts';
import { arrowUpIcon, sendIcon } from '../../base/icons.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';
import { DsTextarea } from '../../atoms/textarea/ds-textarea.ts';

export type ComposerSendIcon = 'send' | 'arrow-up';

/** `detail` of `ds-send` and `ds-draft-change`. */
export interface SendDetail {
  text: string;
}

/**
 * Message composer: a growing textarea and a send button. Enter sends,
 * Shift+Enter inserts a newline, and Enter while an IME is composing is left
 * to the IME. Whitespace-only messages are not sent.
 *
 * Optional buttons at the inline start: `attachments` (fires `ds-attach`) and
 * `emoji` (fires `ds-emoji-toggle`; set `emoji-open` while the picker shows, for
 * `aria-expanded`). `busy` (an upload in progress) keeps typing possible but
 * holds sending. `value` is the current draft; `insertText()` adds to it (an
 * emoji from a picker).
 *
 * @fires ds-send - With the trimmed `detail.text`; the field is then cleared.
 * @fires ds-draft-change - On every edit; `detail.text` is the draft.
 * @fires ds-attach - The attach button was pressed.
 * @fires ds-emoji-toggle - The emoji button was pressed.
 * @csspart composer - The composer bar.
 *
 * @tagname ds-chat-composer
 */
export class DsChatComposer extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-textarea': DsTextarea, 'ds-icon-button': DsIconButton, 'ds-icon': DsIcon };
  static override readonly shadowRootOptions = focusDelegatingShadowRoot;
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .composer {
        display: flex;
        align-items: flex-end;
        gap: var(--ds-spacing-s);
        padding: var(--ds-spacing-m);
        background-color: var(--ds-color-surface-raised);
        border-block-start: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
      }
      .message {
        flex: 1 1 auto;
      }
      .message::part(control) {
        field-sizing: content;
        max-block-size: calc(var(--ds-line-height-300) * 5 + var(--ds-spacing-s) * 2);
        resize: none;
      }
      .tool::part(icon) {
        color: var(--ds-color-foreground-2);
      }
      .icon-svg:dir(rtl) {
        transform: scaleX(-1);
      }
    `,
  ];

  /** Accessible name of the message field. */
  @property() accessor label = 'Message';
  @property({ attribute: 'send-label' }) accessor sendLabel = 'Send';
  /** The send button's glyph: a paper plane (`send`, mirrored in right-to-left text) or an upward arrow. */
  @property({ attribute: 'send-icon' }) accessor sendIcon: ComposerSendIcon = 'send';
  @property() accessor placeholder = '';
  @property({ type: Boolean, reflect: true }) accessor disabled = false;
  /** An upload or send is in progress: typing stays possible, sending waits. */
  @property({ type: Boolean, reflect: true }) accessor busy = false;
  @property({ type: Number, attribute: 'max-length' }) accessor maxLength: number | undefined = undefined;
  /** Shows the attach button. */
  @property({ type: Boolean }) accessor attachments = false;
  @property({ attribute: 'attach-label' }) accessor attachLabel = 'Attach a file';
  /** Shows the emoji button. */
  @property({ type: Boolean }) accessor emoji = false;
  @property({ attribute: 'emoji-label' }) accessor emojiLabel = 'Add an emoji';
  /** Whether the emoji picker is showing (the emoji button's `aria-expanded`). */
  @property({ type: Boolean, attribute: 'emoji-open' }) accessor emojiOpen = false;

  @state() private accessor text = '';

  @queryAll('.message, .send') private accessor parts!: NodeListOf<LitElement>;

  /** The current draft. */
  get value(): string {
    return this.text;
  }
  set value(text: string) {
    this.text = String(text);
  }

  /** Appends `text` to the draft (at the end) and returns focus to the field. */
  insertText(text: string): void {
    const max = this.maxLength ?? Infinity;
    this.text = `${this.text}${text}`.slice(0, max);
    emit<SendDetail>(this, 'ds-draft-change', { text: this.text });
    this.updateComplete.then(() => this.focus());
  }

  /** Also waits for the inner field and button, so e.g. `focus()` after enabling lands in the field. */
  protected override async getUpdateComplete(): Promise<boolean> {
    const done = await super.getUpdateComplete();
    const inner = await Promise.all([...this.parts].map((el) => el.updateComplete));
    return done && inner.every(Boolean);
  }

  #renderTool(name: string, label: string, onClick: () => void, expanded?: boolean): TemplateResult {
    const button = this.scopedTag('ds-icon-button');
    const icon = this.scopedTag('ds-icon');
    return html`<${button}
      class="tool"
      variant="subtle"
      .label=${label}
      .expanded=${expanded}
      ?disabled=${this.disabled}
      @click=${onClick}
    ><${icon} name=${name}></${icon}></${button}>`;
  }

  protected override render(): TemplateResult {
    const textarea = this.scopedTag('ds-textarea');
    const button = this.scopedTag('ds-icon-button');
    return html`<div class="composer" part="composer" aria-busy=${this.busy ? 'true' : nothing}>
      ${this.attachments ? this.#renderTool('paperclip', this.attachLabel, () => emit(this, 'ds-attach', null)) : nothing}
      ${this.emoji ? this.#renderTool('smile', this.emojiLabel, () => emit(this, 'ds-emoji-toggle', null), this.emojiOpen) : nothing}
      <${textarea}
        class="message"
        hide-label
        rows="1"
        .label=${this.label}
        .placeholder=${this.placeholder}
        .maxlength=${this.maxLength}
        .value=${this.text}
        ?disabled=${this.disabled}
        @ds-input=${this.#onInput}
        @keydown=${this.#onKeydown}
      ></${textarea}>
      <${button}
        class="send"
        variant="primary"
        .label=${this.sendLabel}
        ?disabled=${this.disabled || this.busy || !this.text.trim()}
        @click=${this.#send}
      >${this.sendIcon === 'arrow-up' ? arrowUpIcon : sendIcon}</${button}>
    </div>`;
  }

  /** Focuses the message field. */
  override focus(options?: FocusOptions): void {
    this.renderRoot.querySelector<HTMLElement>('.message')?.focus(options);
  }

  #onInput(event: CustomEvent<FieldValueDetail>): void {
    event.stopPropagation();
    this.text = event.detail.value;
    emit<SendDetail>(this, 'ds-draft-change', { text: this.text });
  }

  #onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.#send();
  }

  #send(): void {
    const text = this.text.trim();
    if (this.disabled || this.busy || !text) return;
    emit<SendDetail>(this, 'ds-send', { text });
    this.text = '';
  }
}
