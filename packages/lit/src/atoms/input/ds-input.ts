import { html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { DsFieldElement } from '../field/ds-field-element.ts';

export type InputType = 'text' | 'email' | 'password' | 'search' | 'tel' | 'url';

/**
 * The one Lit text input (`<ds-input label="Email">`), matching the React
 * Input contract: label, hint, error, required, disabled. Form-associated,
 * with its own label, hint and error; see `DsFieldElement`.
 *
 * @fires ds-input - On every edit; `detail.value`.
 * @fires ds-change - When the value is committed; `detail.value`.
 * @csspart control - The native input.
 *
 * @tagname ds-input
 */
export class DsInput extends DsFieldElement {
  @property() accessor type: InputType = 'text';
  @property() accessor pattern = '';
  @property() accessor inputmode = '';

  protected override renderControl(): TemplateResult {
    return html`<input
      id="control"
      class="control"
      part="control"
      type=${this.type}
      name=${this.name || nothing}
      .value=${live(this.value)}
      placeholder=${this.placeholder || nothing}
      autocomplete=${this.autocomplete || nothing}
      pattern=${this.pattern || nothing}
      inputmode=${this.inputmode || nothing}
      minlength=${ifDefined(this.minlength)}
      maxlength=${ifDefined(this.maxlength)}
      ?required=${this.required}
      ?disabled=${this.isDisabled}
      ?readonly=${this.readOnly}
      aria-invalid=${this.error ? 'true' : nothing}
      aria-describedby=${ifDefined(this.describedBy)}
      @input=${this.handleInput}
      @change=${this.handleChange}
      @keydown=${this.#onKeydown}
    />`;
  }

  /** Implicit submission, as in a native single-line input: Enter submits the owning form. */
  #onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
    this.form?.requestSubmit();
  }
}
