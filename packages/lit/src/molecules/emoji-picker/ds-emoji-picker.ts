import { css, html, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { DsElement, emit } from '../../base/ds-element.ts';

/** `detail` of `ds-emoji`. */
export interface EmojiDetail {
  emoji: string;
}

/** The default set: common reactions in a chat. */
export const defaultEmojis = ['😀', '😂', '😊', '😍', '🤔', '😢', '😮', '👍', '👎', '🙏', '👏', '🎉'];

/**
 * A small grid of emoji (`<ds-emoji-picker open>`). Each button is named by its
 * emoji, which screen readers read out. Arrow keys move through the grid (left
 * and right follow the text direction), Home and End jump to the ends, and
 * Escape or a click outside fire `ds-close`.
 *
 * @fires ds-emoji - An emoji was chosen; `detail.emoji`.
 * @fires ds-close - The picker asks to close (Escape or outside click).
 * @csspart picker - The picker surface.
 *
 * @tagname ds-emoji-picker
 */
export class DsEmojiPicker extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      :host(:not([open])) {
        display: none;
      }
      .picker {
        display: grid;
        grid-template-columns: repeat(6, auto);
        gap: var(--ds-spacing-xxs);
        inline-size: max-content;
        padding: var(--ds-spacing-s);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-large);
        background-color: var(--ds-color-surface-raised);
        box-shadow: var(--ds-shadow-8);
      }
      .c8 {
        grid-template-columns: repeat(8, auto);
      }
      button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        inline-size: var(--ds-size-control-height);
        block-size: var(--ds-size-control-height);
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: var(--ds-radius-medium);
        background-color: transparent;
        font-size: var(--ds-font-size-500);
        line-height: 1;
        cursor: pointer;
      }
      button:hover,
      button:focus-visible {
        background-color: var(--ds-color-background-1-hover);
      }
      button:focus-visible {
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: calc(-1 * var(--ds-focus-width));
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open = false;
  /** When the popup was last connected or opened: clicks older than this opened it. */
  #shownAt = 0;
  @property({ attribute: false }) accessor emojis: string[] = defaultEmojis;
  /** Accessible name of the group. */
  @property() accessor label = 'Emoji';
  /** Grid columns: 6 or 8. */
  @property({ type: Number }) accessor columns: 6 | 8 = 6;

  @state() private accessor active = 0;

  override connectedCallback(): void {
    super.connectedCallback();
    this.#shownAt = performance.now();
    document.addEventListener('click', this.#onOutsideClick);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('click', this.#onOutsideClick);
  }

  /** Focuses the first emoji. */
  focusFirst(): void {
    this.#focus(0);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('open') && this.open) this.#shownAt = performance.now();
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('open') && this.open) this.updateComplete.then(() => this.focusFirst());
  }

  #buttons(): HTMLButtonElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('button')];
  }

  #focus(index: number): void {
    const buttons = this.#buttons();
    if (!buttons.length) return;
    this.active = Math.min(Math.max(index, 0), buttons.length - 1);
    this.updateComplete.then(() => this.#buttons()[this.active]?.focus());
  }

  #onKeydown = (event: KeyboardEvent): void => {
    const rtl = getComputedStyle(this).direction === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: this.columns, ArrowUp: -this.columns } as Record<string, number>;
    const last = this.emojis.length - 1;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (this.open) emit(this, 'ds-close', null);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      this.#focus(event.key === 'Home' ? 0 : last);
    } else if (Object.hasOwn(step, event.key)) {
      event.preventDefault();
      const next = this.active + step[event.key];
      if (next >= 0 && next <= last) this.#focus(next);
    }
  };

  // As in `ds-menu`: an outside click, handled after its target (so the toggle
  // button's click does not reopen the picker), ignoring the click that opened it.
  #onOutsideClick = (event: MouseEvent): void => {
    if (this.open && event.timeStamp > this.#shownAt && !event.composedPath().includes(this)) emit(this, 'ds-close', null);
  };

  protected override render(): TemplateResult {
    return html`<div part="picker" class="picker ${this.columns === 8 ? 'c8' : ''}" role="group" aria-label=${this.label} @keydown=${this.#onKeydown}>
      ${repeat(
        this.emojis,
        (emoji) => emoji,
        (emoji, i) => html`<button
          type="button"
          tabindex=${i === this.active ? 0 : -1}
          @focus=${() => (this.active = i)}
          @click=${() => emit<EmojiDetail>(this, 'ds-emoji', { emoji })}
        >
          ${emoji}
        </button>`,
      )}
    </div>`;
  }
}
