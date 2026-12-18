import { html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { DsFieldElement } from '../field/ds-field-element.ts';

/**
 * Multi-line text field (`<ds-textarea label="Message">`): the same label,
 * hint, error and form behaviour as `ds-input`; see `DsFieldElement`.
 *
 * @fires ds-input - On every edit; `detail.value`.
 * @fires ds-change - When the value is committed; `detail.value`.
 * @csspart control - The native textarea.
 *
 * @tagname ds-textarea
 */
export class DsTextarea extends DsFieldElement {
  @property({ type: Number }) accessor rows = 3;

  protected override renderControl(): TemplateResult {
    return html`<textarea
      id="control"
      class="control"
      part="control"
      name=${this.name || nothing}
      rows=${this.rows}
      .value=${live(this.value)}
      placeholder=${this.placeholder || nothing}
      autocomplete=${this.autocomplete || nothing}
      minlength=${ifDefined(this.minlength)}
      maxlength=${ifDefined(this.maxlength)}
      ?required=${this.required}
      ?disabled=${this.isDisabled}
      ?readonly=${this.readOnly}
      aria-invalid=${this.error ? 'true' : nothing}
      aria-describedby=${ifDefined(this.describedBy)}
      @input=${this.handleInput}
      @change=${this.handleChange}
    ></textarea>`;
  }
}
