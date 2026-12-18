import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { DsElement, emit, focusDelegatingShadowRoot } from '../../base/ds-element.ts';
import { fieldStyles } from './field.styles.ts';

/** `detail` of the `ds-input` and `ds-change` events. */
export interface FieldValueDetail {
  value: string;
}

type TextControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * Shared behaviour of the form-associated fields (`ds-input`, `ds-select`,
 * `ds-textarea`).
 *
 * - Renders its own `<label>`, hint and error inside the shadow root (labels
 *   can't reference across shadow roots until Reference Target ships
 *   everywhere), wired with `for`, `aria-describedby` and `aria-invalid`.
 * - Joins forms through `ElementInternals`: `setFormValue`, `setValidity`
 *   mirrored from the native control (plus `error` as a custom error), and the
 *   reset / disabled / state-restore callbacks.
 * - Value semantics follow native inputs: the `value` attribute is the default
 *   value; the `value` property is the current value; form reset restores it.
 * - Re-dispatches composed `ds-input` (every edit) and `ds-change` (commit).
 */
export abstract class DsFieldElement extends DsElement {
  static readonly formAssociated = true;
  static override readonly shadowRootOptions = focusDelegatingShadowRoot;
  static override readonly styles = [DsElement.styles, fieldStyles];

  /** Visible label (also the accessible name). */
  @property() accessor label = '';
  /** Helper text under the field (hidden while an error shows). */
  @property() accessor hint = '';
  /** Error message: marks the field invalid and is announced. */
  @property() accessor error = '';
  @property({ reflect: true }) accessor name = '';
  @property() accessor placeholder = '';
  @property() accessor autocomplete: AutoFill | '' = '';
  @property({ type: Number }) accessor minlength: number | undefined = undefined;
  @property({ type: Number }) accessor maxlength: number | undefined = undefined;
  @property({ type: Boolean, reflect: true }) accessor required = false;
  @property({ type: Boolean, reflect: true }) accessor disabled = false;
  @property({ type: Boolean, reflect: true, attribute: 'readonly' }) accessor readOnly = false;
  /** Keeps the label for assistive technology but hides it visually. */
  @property({ type: Boolean, attribute: 'hide-label' }) accessor hideLabel = false;
  /** Default value (the `value` attribute), restored on form reset. */
  @property({ attribute: 'value' }) accessor defaultValue = '';

  @state() private accessor formDisabled = false;
  /** Current value once edited or set; until then the default value. */
  @state() private accessor dirtyValue: string | undefined = undefined;

  @query('.control') protected accessor control!: TextControl | null;

  protected readonly internals = this.attachInternals();

  get value(): string {
    return this.dirtyValue ?? this.defaultValue;
  }
  set value(value: string) {
    this.dirtyValue = String(value);
  }

  /** Focuses the native control explicitly (nested `delegatesFocus` is not reliable in every engine). */
  override focus(options?: FocusOptions): void {
    if (this.control) this.control.focus(options);
    else super.focus(options);
  }

  get form(): HTMLFormElement | null {
    return this.internals.form;
  }
  get validity(): ValidityState {
    return this.internals.validity;
  }
  get validationMessage(): string {
    return this.internals.validationMessage;
  }
  get willValidate(): boolean {
    return this.internals.willValidate;
  }
  checkValidity(): boolean {
    return this.internals.checkValidity();
  }
  reportValidity(): boolean {
    return this.internals.reportValidity();
  }

  formResetCallback(): void {
    this.dirtyValue = undefined;
  }
  formDisabledCallback(disabled: boolean): void {
    this.formDisabled = disabled;
  }
  formStateRestoreCallback(state: string | File | FormData | null): void {
    if (typeof state === 'string') this.value = state;
  }

  protected get isDisabled(): boolean {
    return this.disabled || this.formDisabled;
  }

  /** IDs of the hint / error the control is described by. */
  protected get describedBy(): string | undefined {
    if (this.error) return 'error';
    return this.hint ? 'hint' : undefined;
  }

  /** The native control: must have `id="control"`, `class="control"` and `part="control"`. */
  protected abstract renderControl(): TemplateResult;

  protected override render(): TemplateResult {
    const invalid = Boolean(this.error);
    return html`<div class=${classMap({ field: true, invalid, disabled: this.isDisabled })}>
      <label part="label" class=${classMap({ label: true, 'visually-hidden': this.hideLabel })} for="control"
        >${this.label}${this.required ? html`<span class="required" aria-hidden="true"> *</span>` : nothing}</label
      >
      ${this.renderControl()}
      ${this.hint && !invalid ? html`<p id="hint" class="hint" part="hint">${this.hint}</p>` : nothing}
      ${invalid ? html`<p id="error" class="error" part="error" role="alert">${this.error}</p>` : nothing}
    </div>`;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    this.internals.setFormValue(this.value);
    const control = this.control;
    if (!control) return;
    if (this.error) this.internals.setValidity({ customError: true }, this.error, control);
    else if (!control.validity.valid) this.internals.setValidity(control.validity, control.validationMessage, control);
    else this.internals.setValidity({});
  }

  protected handleInput = (event: Event): void => {
    this.value = (event.target as TextControl).value;
    emit<FieldValueDetail>(this, 'ds-input', { value: this.value });
  };

  protected handleChange = (): void => {
    emit<FieldValueDetail>(this, 'ds-change', { value: this.value });
  };
}
