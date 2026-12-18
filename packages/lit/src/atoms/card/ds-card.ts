import { css, html, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { DsElement, slotHasContent } from '../../base/ds-element.ts';

/**
 * The one Lit card (`<ds-card heading="Usage" subheading="This month">`),
 * matching the React Card contract: a token-styled surface with an optional
 * header (title, subtitle, actions) and footer.
 *
 * `heading` / `subheading` stand in for React's `title` / `subtitle`, because
 * `title` is a global HTML attribute (the tooltip).
 *
 * @slot - Body.
 * @slot actions - Controls at the inline end of the header.
 * @slot footer - Footer region below the body.
 * @csspart card - The surface.
 *
 * @tagname ds-card
 */
export class DsCard extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
        min-inline-size: 0;
      }

      .card {
        display: flex;
        flex-direction: column;
        block-size: 100%;
        min-inline-size: 0;
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-surface);
        box-shadow: var(--ds-shadow-card);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
        overflow: hidden;
      }

      .header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--ds-spacing-m);
        padding-block: var(--ds-spacing-l) 0;
        padding-inline: var(--ds-spacing-l);
      }

      .heading {
        display: flex;
        flex-direction: column;
        gap: var(--ds-spacing-xxs);
        min-inline-size: 0;
      }

      .title {
        margin: 0;
        color: var(--ds-color-foreground-1);
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }

      .subtitle {
        margin: 0;
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
      }

      .actions {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        gap: var(--ds-spacing-s);
      }

      .body {
        flex: 1 1 auto;
        min-inline-size: 0;
        padding: var(--ds-spacing-l);
      }

      .padding-none .body {
        padding: 0;
      }

      .padding-none .header {
        padding-block-end: var(--ds-spacing-m);
      }

      .footer {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: var(--ds-spacing-s);
        padding-block: var(--ds-spacing-m);
        padding-inline: var(--ds-spacing-l);
        border-block-start: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        background-color: var(--ds-color-background-2);
      }
    `,
  ];

  @property() accessor heading = '';
  @property() accessor subheading = '';
  /** Body padding. */
  @property({ reflect: true }) accessor padding: 'normal' | 'none' = 'normal';

  @state() private accessor hasActions = false;
  @state() private accessor hasFooter = false;

  protected override render(): TemplateResult {
    const hasHeading = Boolean(this.heading || this.subheading);
    const classes = { card: true, [`padding-${this.padding}`]: true };
    const title = this.heading ? html`<h3 class="title">${this.heading}</h3>` : nothing;
    const subtitle = this.subheading ? html`<p class="subtitle">${this.subheading}</p>` : nothing;
    return html`<div part="card" class=${classMap(classes)}>
      <div class="header" ?hidden=${!hasHeading && !this.hasActions}>
        ${hasHeading ? html`<div class="heading">${title}${subtitle}</div>` : nothing}
        <div class="actions" ?hidden=${!this.hasActions}>
          <slot name="actions" @slotchange=${(e: Event) => (this.hasActions = slotHasContent(e.target as HTMLSlotElement))}></slot>
        </div>
      </div>
      <div class="body"><slot></slot></div>
      <div class="footer" ?hidden=${!this.hasFooter}>
        <slot name="footer" @slotchange=${(e: Event) => (this.hasFooter = slotHasContent(e.target as HTMLSlotElement))}></slot>
      </div>
    </div>`;
  }
}
