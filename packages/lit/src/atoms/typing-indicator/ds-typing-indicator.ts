import { css, html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement } from '../../base/ds-element.ts';

/**
 * "Someone is typing" indicator: three pulsing dots, plus a status message for
 * screen readers. The animation stops under `prefers-reduced-motion: reduce`.
 *
 * @tagname ds-typing-indicator
 */
export class DsTypingIndicator extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .indicator {
        display: inline-flex;
        align-items: center;
        gap: var(--ds-spacing-xs);
        padding-block: var(--ds-spacing-s);
        padding-inline: var(--ds-spacing-m);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-large);
        background-color: var(--ds-color-surface-card);
      }
      .dot {
        inline-size: var(--ds-spacing-s);
        block-size: var(--ds-spacing-s);
        border-radius: var(--ds-radius-circular);
        background-color: var(--ds-color-foreground-3);
        animation: pulse var(--ds-motion-duration-loop, 1200ms) ease-in-out infinite;
      }
      .dot:nth-child(2) {
        animation-delay: var(--ds-motion-duration-normal);
      }
      .dot:nth-child(3) {
        animation-delay: calc(var(--ds-motion-duration-normal) * 2);
      }
      @keyframes pulse {
        0%,
        80%,
        100% {
          opacity: 0.35;
        }
        40% {
          opacity: 1;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .dot {
          animation: none;
        }
      }
    `,
  ];

  /** Announced to screen readers, e.g. "Ada is typing". */
  @property() accessor label = 'Typing';

  protected override render(): TemplateResult {
    return html`<div class="indicator" part="indicator" role="status">
      <span class="visually-hidden">${this.label}</span>
      <span class="dot" aria-hidden="true"></span>
      <span class="dot" aria-hidden="true"></span>
      <span class="dot" aria-hidden="true"></span>
    </div>`;
  }
}
