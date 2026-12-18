import { css, html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { attentionCycle } from '../../base/attention.ts';
import { DsElement } from '../../base/ds-element.ts';

export type BadgeTone = 'brand' | 'danger' | 'info' | 'success';

/**
 * A count or status badge (`<ds-badge count="3" label="3 unread messages">`).
 *
 * Shows `count` (capped at `max`, e.g. `99+`), or a plain dot with `dot`. It
 * renders nothing while `count` is 0 or less and `dot` is off. The visible text is
 * hidden from assistive technology; `label` (or the count) is read instead.
 * `pulse` draws attention with a short animation (none under reduced motion).
 *
 * @csspart badge - The visible badge.
 *
 * @tagname ds-badge
 */
export class DsBadge extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: inline-flex;
        vertical-align: middle;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-inline-size: calc(var(--ds-spacing-l) + var(--ds-spacing-xxs));
        block-size: calc(var(--ds-spacing-l) + var(--ds-spacing-xxs));
        padding-inline: var(--ds-spacing-xs);
        border: var(--ds-stroke-width-thin) solid transparent;
        border-radius: var(--ds-radius-circular);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-200);
        font-weight: var(--ds-font-weight-bold);
        line-height: 1;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dot {
        min-inline-size: var(--ds-spacing-s);
        block-size: var(--ds-spacing-s);
        padding: 0;
      }
      .brand {
        background-color: var(--ds-color-brand-background);
        color: var(--ds-color-foreground-on-brand);
      }
      .danger {
        background-color: var(--ds-color-status-danger-background);
        border-color: var(--ds-color-status-danger-border);
        color: var(--ds-color-status-danger-foreground);
      }
      .info {
        background-color: var(--ds-color-status-info-background);
        border-color: var(--ds-color-status-info-border);
        color: var(--ds-color-status-info-foreground);
      }
      .success {
        background-color: var(--ds-color-status-success-background);
        border-color: var(--ds-color-status-success-border);
        color: var(--ds-color-status-success-foreground);
      }
      .dot.danger {
        background-color: var(--ds-color-status-danger-foreground);
      }
      .dot.info {
        background-color: var(--ds-color-status-info-foreground);
      }
      .dot.success {
        background-color: var(--ds-color-status-success-foreground);
      }
      .pulse {
        /* Three times, then still: no automatic motion longer than five seconds (WCAG 2.2.2). */
        animation: pulse ${attentionCycle} var(--ds-motion-easing-standard) 3;
      }
      @keyframes pulse {
        0%,
        100% {
          transform: scale(1);
        }
        50% {
          transform: scale(var(--ds-motion-scale-pulse, 1.15));
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .pulse {
          animation: none;
        }
      }
    `,
  ];

  @property({ type: Number }) accessor count = 0;
  /** Largest number shown; above it the badge reads `<max>+`. */
  @property({ type: Number }) accessor max = 99;
  @property({ reflect: true }) accessor tone: BadgeTone = 'danger';
  /** A dot without a number (status, "something new"). */
  @property({ type: Boolean, reflect: true }) accessor dot = false;
  @property({ type: Boolean, reflect: true }) accessor pulse = false;
  /** What assistive technology reads, e.g. "3 unread messages". Defaults to the count. */
  @property() accessor label = '';

  /** The visible text: the count, capped at `max`. */
  get text(): string {
    const max = Math.max(1, Math.floor(this.max));
    return this.count > max ? `${max}+` : String(Math.max(0, Math.floor(this.count)));
  }

  protected override render(): TemplateResult | typeof nothing {
    if (!this.dot && this.count <= 0) return nothing;
    const classes = ['badge', this.tone, this.dot ? 'dot' : '', this.pulse ? 'pulse' : ''].filter(Boolean).join(' ');
    const spoken = this.label || (this.dot ? '' : this.text);
    return html`<span part="badge" class=${classes} aria-hidden="true">${this.dot ? nothing : this.text}</span>${spoken
        ? html`<span class="visually-hidden">${spoken}</span>`
        : nothing}`;
  }
}
