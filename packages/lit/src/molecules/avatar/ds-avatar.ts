import { css, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsStatusDot, type Presence } from '../../atoms/status-dot/ds-status-dot.ts';

export type AvatarSize = 'small' | 'medium' | 'large';

/** Up to two initials, one per word, safe for any script (no split surrogate pairs). */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase();
}

/**
 * Avatar (`<ds-avatar name="Ada Lovelace" src="…">`): an image, or initials
 * when there is no image (or it fails to load). Announced as an image named
 * `name`; `decorative` hides it when the name is already shown next to it.
 *
 * `presence` adds a status dot at the bottom inline-end corner (on a card-coloured
 * ring); `presence-label` (e.g. "Online") is then read after the name.
 *
 * @csspart avatar - The round image or initials.
 * @csspart presence - The status dot, when `presence` is set.
 *
 * @tagname ds-avatar
 */
export class DsAvatar extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-status-dot': DsStatusDot };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        position: relative;
        display: inline-flex;
        flex-shrink: 0;
        vertical-align: middle;
      }
      .avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        inline-size: var(--ds-size-control-height);
        block-size: var(--ds-size-control-height);
        overflow: hidden;
        border-radius: var(--ds-radius-circular);
        background-color: var(--ds-color-brand-background);
        color: var(--ds-color-foreground-on-brand);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-200);
        font-weight: var(--ds-font-weight-semibold);
        line-height: 1;
        user-select: none;
      }
      .small {
        inline-size: var(--ds-spacing-xxl);
        block-size: var(--ds-spacing-xxl);
        font-size: var(--ds-font-size-200);
      }
      .large {
        inline-size: calc(var(--ds-size-control-height) * 1.5);
        block-size: calc(var(--ds-size-control-height) * 1.5);
        font-size: var(--ds-font-size-400);
      }
      img {
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
      }
      .presence {
        position: absolute;
        inset-block-end: 0;
        inset-inline-end: 0;
        display: inline-flex;
      }
    `,
  ];

  @property() accessor name = '';
  @property() accessor src = '';
  @property({ type: Boolean, reflect: true }) accessor decorative = false;
  @property({ reflect: true }) accessor size: AvatarSize = 'medium';
  /** Shows a presence dot. Empty: none. */
  @property({ reflect: true }) accessor presence: Presence | '' = '';
  /** Read after the name, e.g. "Online". Empty: the dot is decorative. */
  @property({ attribute: 'presence-label' }) accessor presenceLabel = '';

  @state() private accessor failedSrc = '';

  protected override render(): TemplateResult {
    const hidden = this.decorative || !this.name.trim();
    const image = this.src && this.src !== this.failedSrc;
    const name = this.presence && this.presenceLabel ? `${this.name}, ${this.presenceLabel}` : this.name;
    const dot = this.scopedTag('ds-status-dot');
    return html`<span
        class="avatar ${this.size}"
        part="avatar"
        role=${hidden ? nothing : 'img'}
        aria-label=${hidden ? nothing : name}
        aria-hidden=${hidden ? 'true' : nothing}
      >
        ${image
          ? html`<img src=${this.src} alt="" @error=${() => (this.failedSrc = this.src)} />`
          : html`<span aria-hidden="true">${initialsOf(this.name)}</span>`}
      </span>
      ${this.presence
        ? html`<span class="presence" aria-hidden="true"><${dot} part="presence" status=${this.presence} ring></${dot}></span>`
        : nothing}`;
  }
}
