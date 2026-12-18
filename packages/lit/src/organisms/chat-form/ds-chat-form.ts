import { css, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsButton } from '../../atoms/button/ds-button.ts';
import type { FieldValueDetail } from '../../atoms/field/ds-field-element.ts';
import { DsInput } from '../../atoms/input/ds-input.ts';
import { DsSelect, type SelectOption } from '../../atoms/select/ds-select.ts';
import { DsTextarea } from '../../atoms/textarea/ds-textarea.ts';

export type ChatFormFieldType = 'text' | 'email' | 'tel' | 'number' | 'textarea' | 'select';

export interface ChatFormField {
  name: string;
  label: string;
  type: ChatFormFieldType;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  /** For `select`: options, or plain strings (value = label). */
  options?: (SelectOption | string)[];
  rows?: number;
}

/** A pre-chat, offline or post-chat form, as data. */
export interface ChatFormSchema {
  id: string;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  fields: ChatFormField[];
}

export type ChatFormValues = Record<string, string>;

/** `detail` of `ds-field-change`. */
export interface FieldChangeDetail {
  formId: string;
  name: string;
  value: string;
}

/** `detail` of `ds-form-submit`. */
export interface FormSubmitDetail {
  formId: string;
  values: ChatFormValues;
}

function autocompleteFor(field: ChatFormField): string {
  if (field.type === 'email' || field.type === 'tel') return field.type;
  return field.name === 'name' ? 'name' : '';
}

const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

/**
 * A form built from a schema (`<ds-chat-form .schema=${prechat}>`): the pre-chat
 * details, an offline message or post-chat feedback. Each field is a design
 * system field (`ds-input`, `ds-textarea`, `ds-select`) with its own label,
 * hint and error, so errors are announced and wired with `aria-invalid` and
 * `aria-describedby`.
 *
 * On submit it checks required fields and email addresses; the first invalid
 * field gets focus. When everything is valid it fires `ds-form-submit` with the
 * trimmed values; the app sets `submitting` while it sends. `errors` shows
 * server-side errors by field name. Messages are English defaults with
 * `{label}` placeholders (`required-message`, `email-message`).
 *
 * @fires ds-field-change - On every edit; `detail` has `formId`, `name` and `value`.
 * @fires ds-form-submit - Valid submit; `detail` has `formId` and `values`.
 * @csspart form - The form.
 *
 * @tagname ds-chat-form
 */
export class DsChatForm extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-input': DsInput, 'ds-textarea': DsTextarea, 'ds-select': DsSelect, 'ds-button': DsButton };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
        overflow-y: auto;
      }
      form {
        display: flex;
        flex-direction: column;
        gap: var(--ds-spacing-l);
        padding: var(--ds-spacing-xxl);
        color: var(--ds-color-foreground-1);
        font-family: var(--ds-font-family-base);
      }
      .title {
        margin: 0;
        font-size: var(--ds-font-size-500);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }
      .subtitle {
        margin: 0;
        margin-block-start: calc(-1 * var(--ds-spacing-s));
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
    `,
  ];

  @property({ attribute: false }) accessor schema: ChatFormSchema | undefined = undefined;
  /** Initial values by field name. */
  @property({ attribute: false }) accessor values: ChatFormValues = {};
  /** Errors by field name (e.g. from the server); they replace local checks for that field. */
  @property({ attribute: false }) accessor errors: Record<string, string> = {};
  @property({ type: Boolean, reflect: true }) accessor submitting = false;
  @property({ type: Boolean, reflect: true }) accessor disabled = false;
  @property({ attribute: 'submit-label' }) accessor submitLabel = 'Start chat';
  @property({ attribute: 'submitting-label' }) accessor submittingLabel = 'Sending…';
  @property({ attribute: 'required-message' }) accessor requiredMessage = '{label} is required';
  @property({ attribute: 'email-message' }) accessor emailMessage = 'Enter a valid email address';

  @state() private accessor current: ChatFormValues = {};
  @state() private accessor localErrors: Record<string, string> = {};

  /** The current values (initial values plus edits). */
  get formValues(): ChatFormValues {
    return { ...this.values, ...this.current };
  }

  /** Clears edits and errors (back to `values`). */
  reset(): void {
    this.current = {};
    this.localErrors = {};
  }

  #id(): string {
    return this.schema?.id ?? '';
  }

  #onInput(name: string, event: CustomEvent<FieldValueDetail>): void {
    event.stopPropagation();
    this.current = { ...this.current, [name]: event.detail.value };
    if (this.localErrors[name]) {
      const { [name]: _, ...rest } = this.localErrors;
      this.localErrors = rest;
    }
    emit<FieldChangeDetail>(this, 'ds-field-change', { formId: this.#id(), name, value: event.detail.value });
  }

  #validate(values: ChatFormValues): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const field of this.schema?.fields ?? []) {
      const value = values[field.name] ?? '';
      if (field.required && !value) errors[field.name] = this.requiredMessage.replace('{label}', field.label);
      else if (field.type === 'email' && value && !EMAIL.test(value)) errors[field.name] = this.emailMessage.replace('{label}', field.label);
    }
    return errors;
  }

  #onSubmit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (this.submitting || this.disabled || !this.schema) return;
    const values = Object.fromEntries(this.schema.fields.map((f) => [f.name, (this.formValues[f.name] ?? '').trim()]));
    this.localErrors = this.#validate(values);
    const invalid = Object.keys(this.localErrors);
    if (invalid.length) {
      await this.updateComplete;
      this.renderRoot.querySelector<HTMLElement>(`[name="${CSS.escape(invalid[0])}"]`)?.focus();
      return;
    }
    emit<FormSubmitDetail>(this, 'ds-form-submit', { formId: this.#id(), values });
  };

  #renderField(field: ChatFormField): TemplateResult {
    const error = this.errors[field.name] || this.localErrors[field.name] || '';
    const value = this.formValues[field.name] ?? '';
    const common = { label: field.label, hint: field.hint ?? '', error, placeholder: field.placeholder ?? '' };
    const onInput = (e: CustomEvent<FieldValueDetail>) => this.#onInput(field.name, e);
    if (field.type === 'select') {
      const tag = this.scopedTag('ds-select');
      const options = (field.options ?? []).map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
      return html`<${tag} name=${field.name} .label=${common.label} .hint=${common.hint} .error=${common.error}
        .placeholder=${common.placeholder} .options=${options} .value=${value} ?required=${Boolean(field.required)}
        ?disabled=${this.disabled || this.submitting} @ds-input=${onInput}></${tag}>`;
    }
    if (field.type === 'textarea') {
      const tag = this.scopedTag('ds-textarea');
      return html`<${tag} name=${field.name} .label=${common.label} .hint=${common.hint} .error=${common.error}
        .placeholder=${common.placeholder} .value=${value} rows=${field.rows ?? 3} ?required=${Boolean(field.required)}
        ?disabled=${this.disabled || this.submitting} @ds-input=${onInput}></${tag}>`;
    }
    const tag = this.scopedTag('ds-input');
    const autocomplete = autocompleteFor(field);
    return html`<${tag} name=${field.name} type=${field.type === 'number' ? 'text' : field.type}
      inputmode=${field.type === 'number' ? 'numeric' : nothing} autocomplete=${autocomplete || nothing}
      .label=${common.label} .hint=${common.hint} .error=${common.error} .placeholder=${common.placeholder} .value=${value}
      ?required=${Boolean(field.required)} ?disabled=${this.disabled || this.submitting} @ds-input=${onInput}></${tag}>`;
  }

  protected override render(): TemplateResult {
    const button = this.scopedTag('ds-button');
    const schema = this.schema;
    if (!schema) return html``;
    return html`<form part="form" novalidate aria-labelledby=${schema.title ? 'title' : nothing} @submit=${this.#onSubmit}>
      ${schema.title ? html`<h3 id="title" class="title">${schema.title}</h3>` : nothing}
      ${schema.subtitle ? html`<p class="subtitle">${schema.subtitle}</p>` : nothing}
      ${repeat(schema.fields, (f) => f.name, (f) => this.#renderField(f))}
      <${button} type="submit" variant="primary" full-width ?disabled=${this.disabled || this.submitting}>
        ${this.submitting ? this.submittingLabel : (schema.submitLabel ?? this.submitLabel)}
      </${button}>
    </form>`;
  }
}
