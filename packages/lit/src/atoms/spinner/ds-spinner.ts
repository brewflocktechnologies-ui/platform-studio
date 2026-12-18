import { css, html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement } from '../../base/ds-element.ts';

export type SpinnerSize = 'small' | 'medium' | 'large';

/**
 * A loading indicator (`<ds-spinner label="Connecting">`).
 *
 * A ring in the brand colour on a neutral track. It is a status region, so the
 * `label` is announced. Under reduced motion the ring stays still.
 *
 * @csspart spinner - The ring.
 *
 * @tagname ds-spinner
 */
export class DsSpinner extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: inline-flex;
        vertical-align: middle;
      }
      .spinner {
        display: inline-block;
        inline-size: var(--ds-spacing-xxl);
        block-size: var(--ds-spacing-xxl);
        border: var(--ds-stroke-width-thick) solid var(--ds-color-stroke-2);
        border-block-start-color: var(--ds-color-brand-background);
        border-radius: var(--ds-radius-circular);
        animation: spin calc(var(--ds-motion-duration-slow) * 3) linear infinite;
      }
      .small {
        inline-size: var(--ds-spacing-l);
        block-size: var(--ds-spacing-l);
      }
      .large {
        inline-size: var(--ds-spacing-xxxl);
        block-size: var(--ds-spacing-xxxl);
      }
      @keyframes spin {
        to {
          transform: rotate(1turn);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .spinner {
          animation: none;
        }
      }
    `,
  ];

  @property({ reflect: true }) accessor size: SpinnerSize = 'medium';
  /** Announced to assistive technology. */
  @property() accessor label = 'Loading';

  protected override render(): TemplateResult {
    return html`<span role="status"
      ><span part="spinner" class="spinner ${this.size}" aria-hidden="true"></span
      ><span class="visually-hidden">${this.label}</span></span
    >`;
  }
}
