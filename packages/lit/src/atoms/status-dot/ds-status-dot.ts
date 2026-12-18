import { css, html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement } from '../../base/ds-element.ts';

export type Presence = 'online' | 'away' | 'busy' | 'offline';

/**
 * A small presence dot (`<ds-status-dot status="online">`).
 *
 * The colour comes from status tokens: `online` uses `color.status.presence`,
 * `away` warning, `busy` danger and `offline` the tertiary foreground. `ring`
 * draws a card-coloured outline so the dot reads on top of an avatar. Without a
 * `label` it is decorative; with one it is an image with that name. `pulse`
 * animates it (none under reduced motion).
 *
 * @csspart dot - The dot.
 *
 * @tagname ds-status-dot
 */
export class DsStatusDot extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: inline-flex;
        vertical-align: middle;
      }
      .dot {
        position: relative;
        display: inline-block;
        inline-size: var(--ds-spacing-s);
        block-size: var(--ds-spacing-s);
        border-radius: var(--ds-radius-circular);
      }
      .ring {
        box-shadow: 0 0 0 var(--ds-stroke-width-thick) var(--ds-color-surface-card);
      }
      .online {
        background-color: var(--ds-color-status-presence);
        color: var(--ds-color-status-presence);
      }
      .away {
        background-color: var(--ds-color-status-warning-foreground);
        color: var(--ds-color-status-warning-foreground);
      }
      .busy {
        background-color: var(--ds-color-status-danger-foreground);
        color: var(--ds-color-status-danger-foreground);
      }
      .offline {
        background-color: var(--ds-color-foreground-3);
        color: var(--ds-color-foreground-3);
      }
      .pulse::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: inherit;
        border: var(--ds-stroke-width-thin) solid currentColor;
        animation: ping calc(var(--ds-motion-duration-slow) * 6) var(--ds-motion-easing-standard) infinite;
      }
      @keyframes ping {
        from {
          transform: scale(1);
          opacity: 1;
        }
        to {
          transform: scale(2.4);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .pulse::after {
          animation: none;
          opacity: 0;
        }
      }
    `,
  ];

  @property({ reflect: true }) accessor status: Presence = 'online';
  @property({ type: Boolean, reflect: true }) accessor ring = false;
  @property({ type: Boolean, reflect: true }) accessor pulse = false;
  /** Accessible name, e.g. "Online". Empty: decorative. */
  @property() accessor label = '';

  protected override render(): TemplateResult {
    const classes = ['dot', this.status, this.ring ? 'ring' : '', this.pulse ? 'pulse' : ''].filter(Boolean).join(' ');
    return html`<span
      part="dot"
      class=${classes}
      role=${this.label ? 'img' : nothing}
      aria-label=${this.label || nothing}
      aria-hidden=${this.label ? nothing : 'true'}
    ></span>`;
  }
}
