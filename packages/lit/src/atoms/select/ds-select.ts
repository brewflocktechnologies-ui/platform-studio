import { css, html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { DsFieldElement } from '../field/ds-field-element.ts';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/**
 * A native select with the field look (`<ds-select label="Topic" .options=${…}>`).
 * Form-associated, with its own label, hint and error; see `DsFieldElement`.
 *
 * `placeholder` adds a first, empty option ("Choose a topic"); with `required`,
 * leaving it selected makes the field invalid. The chevron is an inline icon at
 * the inline end, so it moves to the left in right-to-left text.
 *
 * @fires ds-input - When the selection changes; `detail.value`.
 * @fires ds-change - When the selection is committed; `detail.value`.
 * @csspart control - The native select.
 *
 * @tagname ds-select
 */
export class DsSelect extends DsFieldElement {
  static override readonly styles = [
    DsFieldElement.styles,
    css`
      .select {
        position: relative;
        display: flex;
      }
      select.control {
        appearance: none;
        padding-inline-end: calc(var(--ds-spacing-control-padding-x) + var(--ds-spacing-l) + var(--ds-spacing-xs));
        cursor: pointer;
      }
      select.control:disabled {
        cursor: not-allowed;
      }
      .chevron {
        position: absolute;
        inset-block: 0;
        inset-inline-end: var(--ds-spacing-control-padding-x);
        display: flex;
        align-items: center;
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-400);
        pointer-events: none;
      }
      .disabled .chevron {
        color: var(--ds-color-foreground-disabled);
      }
    `,
  ];

  @property({ attribute: false }) accessor options: SelectOption[] = [];

  /**
   * Without a placeholder a native select always shows an option, so an unset value
   * is the first enabled option (what the user sees is what the form submits).
   */
  override get value(): string {
    const value = super.value;
    if (value !== '' || this.placeholder) return value;
    return this.options.find((o) => !o.disabled)?.value ?? '';
  }
  override set value(value: string) {
    super.value = value;
  }

  protected override renderControl(): TemplateResult {
    return html`<span class="select">
      <select
        id="control"
        class="control"
        part="control"
        name=${this.name || nothing}
        .value=${live(this.value)}
        autocomplete=${this.autocomplete || nothing}
        ?required=${this.required}
        ?disabled=${this.isDisabled || this.readOnly}
        aria-invalid=${this.error ? 'true' : nothing}
        aria-describedby=${ifDefined(this.describedBy)}
        @input=${this.handleInput}
        @change=${this.handleChange}
      >
        ${this.placeholder ? html`<option value="" ?selected=${this.value === ''}>${this.placeholder}</option>` : nothing}
        ${repeat(
          this.options,
          (o) => o.value,
          (o) => html`<option value=${o.value} ?disabled=${Boolean(o.disabled)} ?selected=${o.value === this.value}>${o.label}</option>`,
        )}
      </select>
      <span class="chevron" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false">
          <path d="m6 9 6 6 6-6"></path>
        </svg>
      </span>
    </span>`;
  }
}
