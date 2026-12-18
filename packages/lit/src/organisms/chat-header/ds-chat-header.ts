import { css, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsAvatar } from '../../molecules/avatar/ds-avatar.ts';
import { DsElement, emit, slotHasContent } from '../../base/ds-element.ts';
import { closeIcon } from '../../base/icons.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';
import type { Presence } from '../../atoms/status-dot/ds-status-dot.ts';

/** `detail` of `ds-expand-toggle`. */
export interface ExpandDetail {
  expanded: boolean;
}

/**
 * Conversation header: avatar, heading, an optional status line and a close
 * button.
 *
 * `presence` puts a status dot on the avatar. `expandable` adds a button that
 * asks to widen or narrow the panel (`ds-expand-toggle`; the app sets
 * `expanded`). The `actions` slot holds more buttons before close (call,
 * video, end chat, a menu button): the app decides which features show.
 *
 * @slot actions - Extra header buttons, e.g. `ds-icon-button`s.
 * @fires ds-close - When the close button is activated.
 * @fires ds-expand-toggle - The expand button was pressed; `detail.expanded` is the requested state.
 * @csspart header - The header bar.
 *
 * @tagname ds-chat-header
 */
export class DsChatHeader extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-avatar': DsAvatar, 'ds-icon-button': DsIconButton, 'ds-icon': DsIcon };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .header {
        display: flex;
        align-items: center;
        gap: var(--ds-spacing-m);
        padding-block: var(--ds-spacing-m);
        padding-inline: var(--ds-spacing-l) var(--ds-spacing-s);
        background-color: var(--ds-color-surface-raised);
        color: var(--ds-color-foreground-1);
        border-block-end: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        font-family: var(--ds-font-family-base);
      }
      .text {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        min-inline-size: 0;
      }
      .heading {
        margin: 0;
        overflow: hidden;
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .actions {
        display: flex;
        align-items: center;
        gap: var(--ds-spacing-xxs);
      }
      .status {
        margin: 0;
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
      }
    `,
  ];

  @property() accessor heading = '';
  /** Secondary line, e.g. who is answering or availability. */
  @property() accessor status = '';
  @property({ attribute: 'avatar-src' }) accessor avatarSrc = '';
  @property({ attribute: 'close-label' }) accessor closeLabel = 'Close chat';
  /** Presence dot on the avatar. Empty: none. */
  @property() accessor presence: Presence | '' = '';
  /** Shows the expand / collapse button. */
  @property({ type: Boolean }) accessor expandable = false;
  @property({ type: Boolean, reflect: true }) accessor expanded = false;
  @property({ attribute: 'expand-label' }) accessor expandLabel = 'Expand chat';
  @property({ attribute: 'collapse-label' }) accessor collapseLabel = 'Collapse chat';

  @state() private accessor hasActions = false;

  protected override render(): TemplateResult {
    const avatar = this.scopedTag('ds-avatar');
    const button = this.scopedTag('ds-icon-button');
    return html`<header class="header" part="header">
      <${avatar} decorative .name=${this.heading} .src=${this.avatarSrc} .presence=${this.presence}></${avatar}>
      <div class="text">
        <h2 class="heading">${this.heading}</h2>
        ${this.status ? html`<p class="status">${this.status}</p>` : nothing}
      </div>
      <div class="actions" ?hidden=${!this.hasActions && !this.expandable}>
        <slot name="actions" @slotchange=${(e: Event) => (this.hasActions = slotHasContent(e.target as HTMLSlotElement))}></slot>
        ${this.expandable ? this.#renderExpand() : nothing}
      </div>
      <${button} class="close" variant="subtle" .label=${this.closeLabel} @click=${this.#close}>${closeIcon}</${button}>
    </header>`;
  }

  #renderExpand(): TemplateResult {
    const button = this.scopedTag('ds-icon-button');
    const icon = this.scopedTag('ds-icon');
    return html`<${button}
      class="expand"
      variant="subtle"
      .label=${this.expanded ? this.collapseLabel : this.expandLabel}
      @click=${() => emit<ExpandDetail>(this, 'ds-expand-toggle', { expanded: !this.expanded })}
    ><${icon} name=${this.expanded ? 'minimize' : 'maximize'}></${icon}></${button}>`;
  }

  #close(): void {
    emit(this, 'ds-close', null);
  }
}
