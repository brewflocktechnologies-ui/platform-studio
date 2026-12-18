import { css, html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement } from '../../base/ds-element.ts';

export type WidgetCorner = 'end' | 'start' | 'top-end' | 'top-start';
export type WidgetPosition = 'fixed' | 'absolute';

/**
 * Lays out a chat widget in a corner of the page (`<ds-chat-widget-layout>`):
 * the trigger at the bottom, and above it the greeting and the panel, stacked
 * with a token gap and kept clear of the edges by a token inset.
 *
 * - `corner="end"` (default) is the bottom inline-end corner: bottom right in
 *   left-to-right text, bottom left in right-to-left text. `"start"` is the other.
 *   `"top-end"` and `"top-start"` are the top corners: the trigger is at the top,
 *   and the greeting and the panel open below it.
 * - `position="fixed"` (default) pins it to the viewport; `"absolute"` places it in
 *   the nearest positioned ancestor (previews, Storybook).
 *
 * The layout itself takes no clicks: only its slotted content does, so the page
 * under its empty area stays usable. Hidden panels and greetings
 * (`visibility: hidden`) take no clicks either. It holds no state: the app opens
 * and closes what it slots in.
 *
 * @slot trigger - A `ds-chat-launcher` or a `ds-chatbar`.
 * @slot greet - A `ds-greet-window`.
 * @slot panel - A `ds-chat-panel`.
 * @csspart stack - The column of greeting / panel and trigger.
 *
 * @tagname ds-chat-widget-layout
 */
export class DsChatWidgetLayout extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      /* The layout is a column as tall as the viewport (or the positioned container), minus the
         inset: that height is definite, so a panel taller than the space shrinks to fit it. It takes
         no clicks itself; only open slotted content does. */
      :host {
        position: fixed;
        inset-block-end: var(--ds-spacing-l);
        inset-inline-end: var(--ds-spacing-l);
        z-index: 2147483000;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        block-size: calc(100% - var(--ds-spacing-l) * 2);
        pointer-events: none;
      }
      :host([position='absolute']) {
        position: absolute;
      }
      :host([corner='start']),
      :host([corner='top-start']) {
        inset-inline-end: auto;
        inset-inline-start: var(--ds-spacing-l);
      }
      :host([corner='top-end']),
      :host([corner='top-start']) {
        inset-block-end: auto;
        inset-block-start: var(--ds-spacing-l);
        justify-content: flex-start;
      }
      .stack {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: var(--ds-spacing-m);
        min-block-size: 0;
      }
      :host([corner='start']) .stack,
      :host([corner='top-start']) .stack {
        align-items: flex-start;
      }
      :host([corner='top-end']) .stack,
      :host([corner='top-start']) .stack {
        flex-direction: column-reverse;
      }
      /* Panel and greeting share one cell above the trigger, aligned to its bottom: whichever is
         open shows there, and a hidden one (still rendered, so its transition plays) pushes nothing. */
      .above {
        display: grid;
        grid-template-rows: minmax(0, 1fr);
        justify-items: end;
        align-items: end;
        min-block-size: 0;
      }
      :host([corner='start']) .above,
      :host([corner='top-start']) .above {
        justify-items: start;
      }
      :host([corner='top-end']) .above,
      :host([corner='top-start']) .above {
        align-items: start;
      }
      ::slotted([slot='panel']),
      ::slotted([slot='greet']) {
        grid-area: 1 / 1;
        min-block-size: 0;
        max-block-size: 100%;
      }
      ::slotted([slot='trigger']) {
        flex-shrink: 0;
      }
      ::slotted(*) {
        pointer-events: auto;
      }
      /* A closed panel or greeting is invisible: its box must not catch clicks meant for the page. */
      ::slotted([slot='panel']:not([open])),
      ::slotted([slot='greet']:not([open])) {
        pointer-events: none;
      }
    `,
  ];

  @property({ reflect: true }) accessor corner: WidgetCorner = 'end';
  @property({ reflect: true }) accessor position: WidgetPosition = 'fixed';

  protected override render(): TemplateResult {
    return html`<div part="stack" class="stack">
      <div class="above"><slot name="panel"></slot><slot name="greet"></slot></div>
      <slot name="trigger"></slot>
    </div>`;
  }
}
