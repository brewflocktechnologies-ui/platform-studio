import { css, html, type TemplateResult } from 'lit';
import { DsElement } from '../../base/ds-element.ts';

/**
 * The thin footer under a chat panel (`<ds-chat-footer>Powered by <a href="…">Acme</a></ds-chat-footer>`).
 * It carries no text of its own: the product or tenant supplies the content.
 *
 * @slot - Footer content (a "powered by" line, a privacy link).
 * @csspart footer - The footer bar.
 *
 * @tagname ds-chat-footer
 */
export class DsChatFooter extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .footer {
        padding-block: var(--ds-spacing-xs);
        padding-inline: var(--ds-spacing-m);
        border-block-start: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        background-color: var(--ds-color-surface-raised);
        color: var(--ds-color-foreground-3);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
        text-align: center;
      }
      ::slotted(a) {
        color: var(--ds-color-brand-foreground);
        font-weight: var(--ds-font-weight-semibold);
      }
    `,
  ];

  protected override render(): TemplateResult {
    return html`<footer part="footer" class="footer"><slot></slot></footer>`;
  }
}
