import { css, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsButton } from '../../atoms/button/ds-button.ts';

/** `detail` of `ds-quick-reply`. */
export interface QuickReplyDetail {
  value: string;
}

/**
 * Suggested replies as a labelled group of small buttons.
 *
 * @fires ds-quick-reply - With the chosen `detail.value`.
 *
 * @tagname ds-quick-replies
 */
export class DsQuickReplies extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-button': DsButton };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .replies {
        display: flex;
        flex-wrap: wrap;
        gap: var(--ds-spacing-s);
      }
    `,
  ];

  /** Reply texts (attribute: a JSON array). */
  @property({ type: Array }) accessor replies: string[] = [];
  /** Accessible name of the group. */
  @property() accessor label = 'Suggested replies';

  protected override render(): TemplateResult {
    const button = this.scopedTag('ds-button');
    return html`<div class="replies" part="replies" role="group" aria-label=${this.label}>
      ${repeat(
        this.replies,
        (reply) => reply,
        (reply) => html`<${button} size="small" variant="secondary" @click=${() => this.#choose(reply)}>${reply}</${button}>`,
      )}
    </div>`;
  }

  #choose(value: string): void {
    emit<QuickReplyDetail>(this, 'ds-quick-reply', { value });
  }
}
