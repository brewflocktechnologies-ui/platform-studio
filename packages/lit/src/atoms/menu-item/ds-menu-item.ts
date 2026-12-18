import { css, html, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { DsElement, emit, slotHasContent } from '../../base/ds-element.ts';

/** `detail` of the `ds-select` event. */
export interface MenuSelectDetail {
  value: string;
}

/**
 * One item of a menu (`<ds-menu-item value="download">Download transcript</ds-menu-item>`).
 *
 * The host itself has the `menuitem` role (a `role` attribute, which every browser and test tool reads), so it is
 * a direct child of the menu in the accessibility tree, across shadow roots. A
 * menu manages focus with `tabindex` (roving); the item starts at `-1`. Click,
 * Enter and Space select it: it fires `ds-select` with its `value` (or its text).
 *
 * @slot - Label.
 * @slot icon - Leading icon, e.g. `<ds-icon slot="icon" name="download">`.
 * @slot end - Trailing content, e.g. a state ("On").
 * @fires ds-select - When chosen; `detail.value`.
 * @csspart item - The item's box.
 *
 * @tagname ds-menu-item
 */
export class DsMenuItem extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
        outline: none;
        cursor: pointer;
      }
      :host([disabled]) {
        cursor: not-allowed;
      }
      .item {
        display: flex;
        align-items: center;
        gap: var(--ds-spacing-s);
        min-block-size: var(--ds-size-control-height);
        padding-block: var(--ds-spacing-xs);
        padding-inline: var(--ds-spacing-m);
        border-radius: var(--ds-radius-medium);
        color: var(--ds-color-foreground-1);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
        text-align: start;
        user-select: none;
        transition: background-color var(--ds-motion-duration-fast) var(--ds-motion-easing-standard);
      }
      :host(:hover) .item,
      :host(:focus) .item {
        background-color: var(--ds-color-background-1-hover);
      }
      :host(:focus-visible) .item {
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: calc(-1 * var(--ds-focus-width));
      }
      :host([disabled]) .item {
        background-color: transparent;
        color: var(--ds-color-foreground-disabled);
      }
      .icon {
        display: inline-flex;
        flex-shrink: 0;
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-400);
      }
      .label {
        flex: 1 1 auto;
        min-inline-size: 0;
      }
      .end {
        flex-shrink: 0;
        color: var(--ds-color-foreground-3);
        font-size: var(--ds-font-size-200);
      }
      @media (prefers-reduced-motion: reduce) {
        .item {
          transition: none;
        }
      }
    `,
  ];

  /** Sent with `ds-select`. Defaults to the item's text. */
  @property() accessor value = '';
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  @state() private accessor hasIcon = false;
  @state() private accessor hasEnd = false;

  constructor() {
    super();
    this.addEventListener('click', () => this.select());
    this.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      this.select();
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.hasAttribute('role')) this.setAttribute('role', 'menuitem');
    if (!this.hasAttribute('tabindex')) this.tabIndex = -1;
  }

  /** Selects the item, as a click would. Does nothing while disabled. */
  select(): void {
    if (this.disabled) return;
    emit<MenuSelectDetail>(this, 'ds-select', { value: this.value || (this.textContent ?? '').trim() });
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (!changed.has('disabled')) return;
    if (this.disabled) this.setAttribute('aria-disabled', 'true');
    else this.removeAttribute('aria-disabled');
  }

  protected override render(): TemplateResult {
    return html`<span part="item" class="item">
      <span class="icon" aria-hidden="true" ?hidden=${!this.hasIcon}
        ><slot name="icon" @slotchange=${(e: Event) => (this.hasIcon = slotHasContent(e.target as HTMLSlotElement))}></slot
      ></span>
      <span class="label"><slot></slot></span>
      <span class="end" ?hidden=${!this.hasEnd}
        ><slot name="end" @slotchange=${(e: Event) => (this.hasEnd = slotHasContent(e.target as HTMLSlotElement))}></slot
      ></span>
    </span>`;
  }
}
