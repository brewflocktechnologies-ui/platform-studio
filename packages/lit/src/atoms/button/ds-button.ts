import { html, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { DsElement, focusDelegatingShadowRoot, slotHasContent } from '../../base/ds-element.ts';
import { buttonStyles } from './button.styles.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle';
export type ButtonSize = 'small' | 'medium';
export type ButtonType = 'button' | 'submit' | 'reset';

/**
 * The one Lit button (`<ds-button>`), matching the React Button contract:
 * `variant`, `size`, `disabled`, `full-width` and `type`.
 *
 * Form-associated: `type="submit"` submits and `type="reset"` resets the
 * owning form (`<form>` ancestor or `form` attribute), and a disabled
 * `<fieldset>` disables it. Focus is delegated to the inner native button,
 * which provides keyboard activation (Enter, Space).
 *
 * @slot - Label.
 * @slot icon - Leading decorative icon.
 * @csspart control - The native button.
 *
 * @tagname ds-button
 */
export class DsButton extends DsElement {
  static readonly formAssociated = true;
  static override readonly shadowRootOptions = focusDelegatingShadowRoot;
  static override readonly styles = [DsElement.styles, buttonStyles];

  @property({ reflect: true }) accessor variant: ButtonVariant = 'secondary';
  @property({ reflect: true }) accessor size: ButtonSize = 'medium';
  @property({ type: Boolean, reflect: true }) accessor disabled = false;
  @property({ type: Boolean, reflect: true, attribute: 'full-width' }) accessor fullWidth = false;
  @property() accessor type: ButtonType = 'button';
  /** Disclosure state (`aria-expanded`) when the button shows or hides other content. */
  @property({ attribute: false }) accessor expanded: boolean | undefined = undefined;

  @state() protected accessor hasIcon = false;
  @state() protected accessor hasLabel = false;
  @state() private accessor formDisabled = false;

  readonly #internals = this.attachInternals();

  constructor() {
    super();
    // On the host, so programmatic `click()` submits too, like a native button.
    this.addEventListener('click', this.#activate);
  }

  /** The form this button submits or resets. */
  get form(): HTMLFormElement | null {
    return this.#internals.form;
  }

  formDisabledCallback(disabled: boolean): void {
    this.formDisabled = disabled;
  }

  protected get isDisabled(): boolean {
    return this.disabled || this.formDisabled;
  }

  /** Accessible name for the inner button when it has no visible text (icon buttons). */
  protected get accessibleLabel(): string | undefined {
    return undefined;
  }

  protected get iconOnly(): boolean {
    return this.hasIcon && !this.hasLabel;
  }

  protected renderContent(): TemplateResult {
    return html`
      <span class="icon" part="icon" aria-hidden="true" ?hidden=${!this.hasIcon}>
        <slot name="icon" @slotchange=${(e: Event) => (this.hasIcon = slotHasContent(e.target as HTMLSlotElement))}></slot>
      </span>
      <span class="label" ?hidden=${!this.hasLabel}>
        <slot @slotchange=${(e: Event) => (this.hasLabel = slotHasContent(e.target as HTMLSlotElement))}></slot>
      </span>
    `;
  }

  protected override render(): TemplateResult {
    const classes = { control: true, [this.variant]: true, [this.size]: true, 'icon-only': this.iconOnly };
    return html`<button
      part="control"
      class=${classMap(classes)}
      type="button"
      ?disabled=${this.isDisabled}
      aria-label=${ifDefined(this.accessibleLabel)}
      aria-expanded=${this.expanded === undefined ? nothing : String(this.expanded)}
    >
      ${this.renderContent()}
    </button>`;
  }

  readonly #activate = (event: MouseEvent): void => {
    if (this.isDisabled) {
      event.stopImmediatePropagation();
      return;
    }
    const form = this.#internals.form;
    if (!form) return;
    if (this.type === 'submit') form.requestSubmit();
    else if (this.type === 'reset') form.reset();
  };
}
