import { css, html, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement, emit } from '../../base/ds-element.ts';

export type MenuCloseReason = 'select' | 'escape' | 'outside';

/** `detail` of `ds-close`. */
export interface MenuCloseDetail {
  reason: MenuCloseReason;
}

/**
 * A popup menu of `ds-menu-item`s (`<ds-menu label="Chat options" open>`).
 *
 * The host has the `menu` role and its items are its children, so the menu
 * structure holds across shadow roots. While `open`:
 *
 * - focus moves to the first item (`focusFirst()` does it again);
 * - Arrow Down and Arrow Up move between enabled items (wrapping), Home and End
 *   jump to the first and last, and Tab leaves the menu;
 * - choosing an item (its `ds-select` bubbles out) and Escape fire `ds-close`, as
 *   does a click outside the menu.
 *
 * The app positions the menu and sets `open`; `ds-close` asks it to clear it.
 *
 * @slot - `ds-menu-item` elements.
 * @fires ds-close - The menu asks to close; `detail.reason` is `select`, `escape` or `outside`.
 * @csspart menu - The menu surface.
 *
 * @tagname ds-menu
 */
export class DsMenu extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      :host(:not([open])) {
        display: none;
      }
      .menu {
        display: flex;
        flex-direction: column;
        gap: var(--ds-spacing-xxs);
        min-inline-size: calc(var(--ds-spacing-xxxl) * 5);
        padding: var(--ds-spacing-xs);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-large);
        background-color: var(--ds-color-surface-raised);
        box-shadow: var(--ds-shadow-8);
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open = false;
  /** When the popup was last connected or opened: clicks older than this opened it. */
  #shownAt = 0;
  /** Accessible name of the menu. */
  @property() accessor label = '';

  constructor() {
    super();
    this.addEventListener('keydown', this.#onKeydown);
    this.addEventListener('ds-select', () => this.#close('select'));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.hasAttribute('role')) this.setAttribute('role', 'menu');
    this.#shownAt = performance.now();
    document.addEventListener('click', this.#onOutsideClick);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('click', this.#onOutsideClick);
  }

  /** The enabled items, in order. */
  get items(): HTMLElement[] {
    return [...this.children].filter(
      (el): el is HTMLElement => el.getAttribute('role') === 'menuitem' && !el.hasAttribute('disabled'),
    );
  }

  /** Focuses the first enabled item. */
  focusFirst(): void {
    this.#focusItem(0);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('open') && this.open) this.#shownAt = performance.now();
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('label')) {
      if (this.label) this.setAttribute('aria-label', this.label);
      else this.removeAttribute('aria-label');
    }
    // Open: focus the first item once the items have upgraded and set their roles.
    if (changed.has('open') && this.open) requestAnimationFrame(() => this.open && this.focusFirst());
  }

  #focusItem(index: number): void {
    const items = this.items;
    if (!items.length) return;
    const target = items[(index + items.length) % items.length];
    for (const item of items) item.tabIndex = item === target ? 0 : -1;
    target.focus();
  }

  #close(reason: MenuCloseReason): void {
    if (this.open) emit<MenuCloseDetail>(this, 'ds-close', { reason });
  }

  #onKeydown = (event: KeyboardEvent): void => {
    const items = this.items;
    const current = items.indexOf(event.target as HTMLElement);
    const moves: Record<string, () => number> = {
      ArrowDown: () => current + 1,
      ArrowUp: () => (current === -1 ? items.length - 1 : current - 1),
      Home: () => 0,
      End: () => items.length - 1,
    };
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.#close('escape');
    } else if (Object.hasOwn(moves, event.key)) {
      event.preventDefault();
      this.#focusItem(moves[event.key]());
    }
  };

  // An outside click closes the menu. It is handled once the click has reached its
  // target (bubble phase), so the button that toggles the menu has already closed
  // it and its click does not reopen it; the click that opened the menu (older
  // than the menu's showing) is ignored.
  #onOutsideClick = (event: MouseEvent): void => {
    if (this.open && event.timeStamp > this.#shownAt && !event.composedPath().includes(this)) this.#close('outside');
  };

  protected override render(): TemplateResult {
    return html`<div part="menu" class="menu"><slot></slot></div>`;
  }
}
