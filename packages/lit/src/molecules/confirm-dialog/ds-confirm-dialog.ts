import { css, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsButton } from '../../atoms/button/ds-button.ts';

/**
 * A modal confirmation (`<ds-confirm-dialog open message="End this chat?">`).
 *
 * Built on the native `<dialog>` opened with `showModal()`: focus is trapped
 * inside, the page behind is inert, and Escape cancels. Focus starts on the
 * cancel button, the safe choice. The backdrop is `color.overlay.scrim` at
 * `opacity.scrim`.
 *
 * The app sets `open`; the dialog fires `ds-confirm` or `ds-cancel` and closes
 * itself (`open` becomes false).
 *
 * @slot - Extra content under the message.
 * @fires ds-confirm - The confirm button was pressed.
 * @fires ds-cancel - Cancelled: the cancel button or Escape.
 * @csspart dialog - The dialog surface.
 *
 * @tagname ds-confirm-dialog
 */
export class DsConfirmDialog extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-button': DsButton };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: contents;
      }
      dialog {
        inline-size: min(100% - var(--ds-spacing-xxl) * 2, calc(var(--ds-spacing-xxxl) * 10));
        margin: auto;
        padding: var(--ds-spacing-xl);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-xlarge);
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        box-shadow: var(--ds-shadow-16);
        font-family: var(--ds-font-family-base);
      }
      dialog::backdrop {
        background-color: var(--ds-color-overlay-scrim);
        opacity: var(--ds-opacity-scrim);
      }
      .heading {
        margin: 0;
        margin-block-end: var(--ds-spacing-s);
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }
      .message {
        margin: 0;
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
      .actions {
        display: flex;
        justify-content: flex-end;
        gap: var(--ds-spacing-s);
        margin-block-start: var(--ds-spacing-xl);
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open = false;
  @property() accessor heading = '';
  @property() accessor message = 'Are you sure?';
  @property({ attribute: 'confirm-label' }) accessor confirmLabel = 'Confirm';
  @property({ attribute: 'cancel-label' }) accessor cancelLabel = 'Cancel';

  @query('dialog') private accessor dialog!: HTMLDialogElement | null;

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (!changed.has('open') || !this.dialog) return;
    if (this.open && !this.dialog.open) {
      this.dialog.showModal();
      // `autofocus` inside a shadow root is not honoured everywhere: focus the safe choice explicitly.
      const cancel = this.renderRoot.querySelector<DsButton>('.cancel');
      cancel?.updateComplete.then(() => cancel.focus());
    } else if (!this.open && this.dialog.open) {
      this.dialog.close();
    }
  }

  #finish(type: 'ds-confirm' | 'ds-cancel'): void {
    this.open = false;
    emit(this, type, null);
  }

  #onCancel = (event: Event): void => {
    // Escape: keep `open` in sync instead of letting the dialog close on its own.
    event.preventDefault();
    this.#finish('ds-cancel');
  };

  protected override render(): TemplateResult {
    const button = this.scopedTag('ds-button');
    return html`<dialog
      part="dialog"
      aria-labelledby=${this.heading ? 'heading' : nothing}
      aria-label=${this.heading ? nothing : this.message}
      aria-describedby="message"
      @cancel=${this.#onCancel}
    >
      ${this.heading ? html`<h2 id="heading" class="heading">${this.heading}</h2>` : nothing}
      <p id="message" class="message">${this.message}</p>
      <slot></slot>
      <div class="actions">
        <${button} class="cancel" variant="secondary" @click=${() => this.#finish('ds-cancel')}>${this.cancelLabel}</${button}>
        <${button} class="confirm" variant="primary" @click=${() => this.#finish('ds-confirm')}>${this.confirmLabel}</${button}>
      </div>
    </dialog>`;
  }
}
