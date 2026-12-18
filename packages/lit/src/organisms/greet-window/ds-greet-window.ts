import { css, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit, slotHasContent } from '../../base/ds-element.ts';
import { attentionStyles, type AttentionMotion } from '../../base/attention.ts';
import { closeIcon } from '../../base/icons.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { registryIconOr, type IconName } from '../../base/icon-glyphs.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';
import { DsGreetInput, type GreetInputLayout } from '../../molecules/greet-input/ds-greet-input.ts';

export type GreetMediaAlign = 'start' | 'center' | 'end';
export type GreetMediaSize = 'sm' | 'md' | 'lg';
export type GreetTextAlign = 'start' | 'center' | 'end';
/** Where the first-message field sits: in the card, or as its own pill below it. */
export type GreetInputPlacement = 'inside' | 'below';
/** Where the close button sits: in the card's corner, or as a small round button above it. */
export type GreetDismissPlacement = 'inside' | 'outside';

/**
 * A greeting that pops up above the launcher ("Hi! Need help with your
 * order?"). The text is a button that opens the chat (`ds-open`); the close
 * button dismisses it (`ds-dismiss`). With `input` it adds a `ds-greet-input`, so
 * a visitor can type their first message right away (`ds-greet-submit` bubbles
 * out; `input-layout` places its send button). When to show it is the app's
 * decision; `open` shows it with a short transition (none under reduced motion).
 *
 * `media-align` places the media at the inline start, centre or end, and
 * `media-motion` plays a short motion on it when the greeting opens (a few
 * times, then still; never under reduced motion). `icon` names the registry icon
 * shown when the `media` slot is empty; `media-size` scales the icon or image.
 * `text-align` aligns the heading and text.
 *
 * The field can sit in the card or below it (`input-placement`), and can appear
 * `input-delay` seconds after the greeting opens. The close button can sit in the
 * card's corner or above it (`dismiss-placement`).
 *
 * @slot media - An image or icon above the heading (default: the `icon`).
 * @fires ds-open - The greeting was activated.
 * @fires ds-dismiss - The close button was pressed.
 * @fires ds-greet-submit - From the field: the first message (`detail.text`).
 * @fires ds-draft-change - From the field: on every edit (`detail.text`).
 * @csspart window - The card.
 *
 * @tagname ds-greet-window
 */
export class DsGreetWindow extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-icon-button': DsIconButton, 'ds-icon': DsIcon, 'ds-greet-input': DsGreetInput };
  static override readonly styles = [
    DsElement.styles,
    attentionStyles,
    css`
      :host {
        display: block;
      }
      :host([dismiss-placement='outside']) {
        padding-block-start: var(--ds-size-control-height);
      }
      .window {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: var(--ds-spacing-m);
        inline-size: calc(var(--ds-spacing-xxxl) * 10);
        max-inline-size: 100%;
        padding: var(--ds-spacing-xl);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-xlarge);
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        box-shadow: var(--ds-shadow-16);
        font-family: var(--ds-font-family-base);
        transition:
          opacity var(--ds-motion-duration-slow) var(--ds-motion-easing-standard),
          transform var(--ds-motion-duration-slow) var(--ds-motion-easing-emphasized),
          visibility var(--ds-motion-duration-slow);
      }
      /* As wide as the card above it. */
      .reply {
        inline-size: calc(var(--ds-spacing-xxxl) * 10);
        max-inline-size: 100%;
        margin-block-start: var(--ds-spacing-m);
        transition:
          opacity var(--ds-motion-duration-slow) var(--ds-motion-easing-standard),
          visibility var(--ds-motion-duration-slow);
      }
      .field {
        animation: ds-greet-reveal var(--ds-motion-duration-slow) var(--ds-motion-easing-emphasized);
      }
      @keyframes ds-greet-reveal {
        from {
          opacity: 0;
          transform: translateY(var(--ds-spacing-s));
        }
      }
      :host(:not([open])) .reply {
        visibility: hidden;
        opacity: 0;
      }
      :host(:not([open])) .window {
        visibility: hidden;
        opacity: 0;
        transform: translateY(var(--ds-spacing-m));
      }
      .close {
        position: absolute;
        inset-block-start: var(--ds-spacing-xs);
        inset-inline-end: var(--ds-spacing-xs);
      }
      :host([dismiss-placement='outside']) .close {
        inset-block-start: auto;
        inset-block-end: 100%;
        inset-inline-end: 0;
        margin-block-end: var(--ds-spacing-xs);
      }
      :host([dismiss-placement='outside']) .close::part(control) {
        border-color: transparent;
        border-radius: var(--ds-radius-circular);
        background-color: var(--ds-color-foreground-1);
        color: var(--ds-color-surface-card);
        box-shadow: var(--ds-shadow-4);
      }
      :host([dismiss-placement='outside']) .close::part(control):hover {
        background-color: var(--ds-color-foreground-2);
      }
      .body {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--ds-spacing-xs);
        margin: 0;
        padding: 0;
        padding-inline-end: var(--ds-spacing-xl);
        border: 0;
        border-radius: var(--ds-radius-medium);
        background: none;
        color: inherit;
        font: inherit;
        text-align: start;
        cursor: pointer;
      }
      :host([dismiss-placement='outside']) .body {
        padding-inline-end: 0;
      }
      :host([text-align='center']) .body {
        align-items: center;
        text-align: center;
      }
      :host([text-align='end']) .body {
        align-items: flex-end;
        text-align: end;
      }
      .body:focus-visible {
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: var(--ds-stroke-width-thick);
      }
      .media {
        display: inline-flex;
        color: var(--ds-color-brand-foreground);
        font-size: var(--ds-font-size-700);
      }
      :host([media-align='start']) .media {
        align-self: flex-start;
      }
      :host([media-align='center']) .media {
        align-self: center;
      }
      :host([media-align='end']) .media {
        align-self: flex-end;
      }
      .media ::slotted(img) {
        display: block;
        max-block-size: calc(var(--ds-size-control-height) * 2);
        border-radius: var(--ds-radius-medium);
      }
      :host([media-size='sm']) .media {
        font-size: var(--ds-font-size-600);
      }
      :host([media-size='sm']) .media ::slotted(img) {
        max-block-size: calc(var(--ds-size-control-height) * 1.5);
      }
      :host([media-size='lg']) .media {
        font-size: calc(var(--ds-font-size-700) * 1.5);
      }
      :host([media-size='lg']) .media ::slotted(img) {
        max-block-size: calc(var(--ds-size-control-height) * 3);
      }
      .heading {
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }
      .text {
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
      @media (prefers-reduced-motion: reduce) {
        .window,
        .reply {
          transition: none;
        }
        .field {
          animation: none;
        }
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open = false;
  @property() accessor heading = '';
  @property() accessor text = '';
  /** Adds a first-message field. */
  @property({ type: Boolean }) accessor input = false;
  @property() accessor placeholder = 'Write your message…';
  @property({ attribute: 'dismiss-label' }) accessor dismissLabel = 'Dismiss';
  /** The first-message field's layout: send button inside the pill (`joined`) or beside it. */
  @property({ attribute: 'input-layout' }) accessor inputLayout: GreetInputLayout = 'joined';
  /** Where the media sits on the inline axis. */
  @property({ attribute: 'media-align', reflect: true }) accessor mediaAlign: GreetMediaAlign = 'start';
  /** A short motion on the media when the greeting opens (`none`: still). */
  @property({ attribute: 'media-motion' }) accessor mediaMotion: AttentionMotion = 'none';
  /** The registry icon shown when the `media` slot is empty. */
  @property() accessor icon: IconName = 'sparkles';
  /** The icon's or image's size. */
  @property({ attribute: 'media-size', reflect: true }) accessor mediaSize: GreetMediaSize = 'md';
  /** How the heading and text align. */
  @property({ attribute: 'text-align', reflect: true }) accessor textAlign: GreetTextAlign = 'start';
  /** The first-message field in the card, or as its own pill below it. */
  @property({ attribute: 'input-placement', reflect: true }) accessor inputPlacement: GreetInputPlacement = 'inside';
  /** Seconds after the greeting opens before the field appears (0: with the greeting). */
  @property({ type: Number, attribute: 'input-delay' }) accessor inputDelay = 0;
  /** The close button in the card's corner, or as a small round button above it. */
  @property({ attribute: 'dismiss-placement', reflect: true }) accessor dismissPlacement: GreetDismissPlacement = 'inside';

  @state() private accessor hasMedia = false;
  /** The field has appeared (after `input-delay`, counted from each open). */
  @state() private accessor fieldShown = false;
  #fieldTimer: ReturnType<typeof setTimeout> | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.#scheduleField();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.#fieldTimer);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('open') || changed.has('input') || changed.has('inputDelay')) this.#scheduleField(changed.has('open'));
  }

  /** Shows the field now, or after `input-delay` seconds; reopening counts the delay again. */
  #scheduleField(restart = false): void {
    clearTimeout(this.#fieldTimer);
    if (!this.input || !this.open) return;
    if (restart) this.fieldShown = false;
    if (this.fieldShown) return;
    const delay = Number.isFinite(this.inputDelay) ? Math.max(0, this.inputDelay) : 0;
    if (delay === 0) this.fieldShown = true;
    else this.#fieldTimer = setTimeout(() => (this.fieldShown = true), delay * 1000);
  }

  protected override render(): TemplateResult {
    const iconButton = this.scopedTag('ds-icon-button');
    const icon = this.scopedTag('ds-icon');
    const greet = this.scopedTag('ds-greet-input');
    const field =
      this.input && this.fieldShown ? html`<${greet} class="field" .placeholder=${this.placeholder} .layout=${this.inputLayout}></${greet}>` : nothing;
    const reply = this.inputPlacement === 'below' && field !== nothing ? html`<div class="reply">${field}</div>` : nothing;
    return html`<div part="window" class="window" role="region" aria-label=${this.heading || this.text} aria-hidden=${this.open ? 'false' : 'true'}>
      <${iconButton} class="close" variant="subtle" size="small" .label=${this.dismissLabel} @click=${() => emit(this, 'ds-dismiss', null)}
        >${closeIcon}</${iconButton}
      >
      <button class="body" type="button" @click=${() => emit(this, 'ds-open', null)}>
        <span class="media" aria-hidden="true" data-attention=${this.open ? this.mediaMotion : 'none'}>
          <slot name="media" @slotchange=${(e: Event) => (this.hasMedia = slotHasContent(e.target as HTMLSlotElement))}></slot>
          ${this.hasMedia ? nothing : html`<${icon} name=${registryIconOr(this.icon, 'sparkles')}></${icon}>`}
        </span>
        ${this.heading ? html`<span class="heading">${this.heading}</span>` : nothing}
        ${this.text ? html`<span class="text">${this.text}</span>` : nothing}
      </button>
      ${this.inputPlacement === 'inside' ? field : nothing}
    </div>
    ${reply}`;
  }
}
