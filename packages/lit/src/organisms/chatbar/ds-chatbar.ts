import { css, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit, focusDelegatingShadowRoot, slotHasContent } from '../../base/ds-element.ts';
import { attentionStyles, type AttentionMotion } from '../../base/attention.ts';
import { brandGradient } from '../../base/brand-gradient.ts';
import { registryIconOr, type IconName } from '../../base/icon-glyphs.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsBadge, type BadgeTone } from '../../atoms/badge/ds-badge.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import type { LauncherBadgePlacement, OpenChangeDetail } from '../../molecules/chat-launcher/ds-chat-launcher.ts';

export type ChatbarLayout = 'bar' | 'card';
export type ChatbarSize = 'sm' | 'md' | 'lg';
/** The bar's outline: a `tab` docked to the page edge (top corners rounded) or a free-standing `pill`. */
export type ChatbarShape = 'tab' | 'pill';
/** The card's colours: the card `surface` with a brand button, or a `brand` fill with a card-coloured button. */
export type ChatbarTone = 'surface' | 'brand';
export type ChatbarAlign = 'start' | 'center';
/** A `solid` brand fill or the brand `gradient` (bar, and the card with `tone="brand"`). */
export type ChatbarFill = 'solid' | 'gradient';

/**
 * A chat trigger that is wider than a launcher: a brand-coloured `bar` (a tab
 * at the bottom of the page) or a `card` with a heading and a call to action.
 * Either way it is one toggle button (`aria-expanded`, `ds-open-change`). The
 * card is the first view only: once it has been opened and closed, it collapses
 * to the bar (`layout` becomes `bar`), as the chat platform's chat card did. The
 * copy comes from the app (no default tenant text); `label` is the button's
 * accessible name when the visible text is not enough. Colours, shadows and
 * sizes come from tokens; the props below choose among token-backed options.
 *
 * - `icon` names a registry icon: the bar's glyph (empty: `message-circle`) and,
 *   when set, an icon above the card's heading. The `icon` slot takes an image or
 *   SVG instead, in either layout.
 * - Bar: `shape` `tab` (default: top corners rounded, icon first, a chevron at
 *   the end) or `pill` (fully rounded, text first, the icon at the end).
 * - Card: `tone` `surface` (default) or `brand`, and `align` `start` (default)
 *   or `center`.
 * - `fill="gradient"` puts the brand gradient behind the bar, and behind the card
 *   with `tone="brand"` (through `color.brand.background-gradient-mid` to `-end`, at
 *   `gradient.brand.angle`; the contrast gate checks `color.foreground.on-brand`
 *   against every stop, but axe cannot measure text over a gradient).
 * - `size` (`sm`, `md`, `lg`), `flat` (no shadow), and `hide-on-open` (hidden
 *   while open; the panel then owns closing, so call `focus()` after it closes).
 * - `truncate` keeps the bar's text on one line, ending in an ellipsis when the
 *   bar is narrower than its text (the accessible name stays whole).
 *   `hover-zoom` grows the trigger slightly on hover (`motion.scale.hover`;
 *   none under reduced motion).
 * - `attention` moves the icon (the card's, or the bar's glyph) while the chat is
 *   closed: `pulse`, `bounce`, `float` or `wiggle`, as on the launcher. It plays
 *   three times and stops, within five seconds, pauses while the trigger is
 *   hovered or focused, and never plays under reduced motion.
 * - `unread` shows a count badge while closed, as on the launcher: at
 *   `badge-placement`, in `badge-tone`, capped at `badge-max`, or as a plain dot
 *   with `badge-dot`, optionally with `badge-pulse`. `unread-label` is what
 *   screen readers hear (`{count}` is replaced).
 *
 * @slot - The bar text, or the card heading.
 * @slot text - The card's supporting line.
 * @slot icon - An image or SVG instead of the registry icon.
 * @fires ds-open-change - After a toggle; `detail.open` is the new state.
 * @csspart control - The button.
 *
 * @tagname ds-chatbar
 */
export class DsChatbar extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-icon': DsIcon, 'ds-badge': DsBadge };
  static override readonly shadowRootOptions = focusDelegatingShadowRoot;
  static override readonly styles = [
    DsElement.styles,
    attentionStyles,
    css`
      :host {
        display: inline-block;
      }
      :host([hide-on-open][open]) {
        display: none;
      }
      .control {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--ds-spacing-s);
        inline-size: 100%;
        margin: 0;
        border: 0;
        font-family: var(--ds-font-family-base);
        text-align: start;
        cursor: pointer;
        transition:
          background-color var(--ds-motion-duration-fast) var(--ds-motion-easing-standard),
          transform var(--ds-motion-duration-normal) var(--ds-motion-easing-emphasized);
      }
      :host([hover-zoom]) .control:hover {
        transform: scale(var(--ds-motion-scale-hover, 1.05));
      }
      .control:focus-visible {
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: var(--ds-stroke-width-thick);
      }
      .bar {
        min-block-size: var(--ds-size-control-height);
        padding-block: var(--ds-spacing-s);
        padding-inline: var(--ds-spacing-l);
        border-start-start-radius: var(--ds-radius-large);
        border-start-end-radius: var(--ds-radius-large);
        background-color: var(--ds-color-brand-background);
        color: var(--ds-color-foreground-on-brand);
        box-shadow: var(--ds-shadow-8);
        font-size: var(--ds-font-size-300);
        font-weight: var(--ds-font-weight-semibold);
      }
      .bar:hover {
        background-color: var(--ds-color-brand-background-hover);
      }
      :host([shape='pill']) .bar {
        border-radius: var(--ds-radius-circular);
      }
      /* The pill reads text first, the icon at the end (the icon is decorative, so the order is visual only). */
      :host([shape='pill']) .bar .glyph {
        order: 1;
      }
      :host([size='sm']) .bar {
        padding-block: var(--ds-spacing-xs);
        padding-inline: var(--ds-spacing-m);
        font-size: var(--ds-font-size-200);
      }
      :host([size='lg']) .bar {
        min-block-size: calc(var(--ds-size-control-height) * 1.25);
        padding-inline: var(--ds-spacing-xl);
        font-size: var(--ds-font-size-400);
      }
      .card {
        flex-direction: column;
        align-items: stretch;
        gap: var(--ds-spacing-m);
        inline-size: calc(var(--ds-spacing-xxxl) * 8);
        padding: var(--ds-spacing-l);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-2);
        border-radius: var(--ds-radius-xlarge);
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        box-shadow: var(--ds-shadow-16);
      }
      :host([size='sm']) .card {
        inline-size: calc(var(--ds-spacing-xxxl) * 7);
        padding: var(--ds-spacing-m);
      }
      :host([size='lg']) .card {
        inline-size: calc(var(--ds-spacing-xxxl) * 10);
        padding: var(--ds-spacing-xl);
      }
      :host([tone='brand']) .card {
        border-color: transparent;
        background-color: var(--ds-color-brand-background);
        color: var(--ds-color-foreground-on-brand);
      }
      :host([tone='brand']) .card:hover {
        background-color: var(--ds-color-brand-background-hover);
      }
      :host([fill='gradient']) .bar,
      :host([fill='gradient'][tone='brand']) .card {
        background-image: ${brandGradient()};
      }
      :host([fill='gradient']) .bar:hover,
      :host([fill='gradient'][tone='brand']) .card:hover {
        background-image: none;
      }
      :host([flat]) .control {
        box-shadow: none;
      }
      :host([align='center']) .card {
        text-align: center;
      }
      .label {
        flex: 1 1 auto;
        min-inline-size: 0;
      }
      :host([truncate]:not([layout='card'])) .label {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .card .label {
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }
      :host([size='sm']) .card .label {
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
      :host([size='lg']) .card .label {
        font-size: var(--ds-font-size-500);
        line-height: var(--ds-line-height-600);
      }
      .text {
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
      :host([size='sm']) .text {
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
      }
      :host([size='lg']) .text {
        font-size: var(--ds-font-size-400);
        line-height: var(--ds-line-height-400);
      }
      :host([tone='brand']) .text {
        color: var(--ds-color-foreground-on-brand);
      }
      .cta {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--ds-spacing-s);
        min-block-size: var(--ds-size-control-height);
        padding-inline: var(--ds-spacing-control-padding-x);
        border-radius: var(--ds-radius-control);
        background-color: var(--ds-color-brand-background);
        color: var(--ds-color-foreground-on-brand);
        font-size: var(--ds-font-size-300);
        font-weight: var(--ds-font-weight-semibold);
      }
      .card:hover .cta {
        background-color: var(--ds-color-brand-background-hover);
      }
      :host([tone='brand']) .cta,
      :host([tone='brand']) .card:hover .cta {
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-brand-foreground);
      }
      .glyph {
        display: inline-flex;
        flex-shrink: 0;
        font-size: var(--ds-font-size-500);
      }
      :host([size='sm']) .bar .glyph {
        font-size: var(--ds-font-size-400);
      }
      :host([size='lg']) .bar .glyph {
        font-size: var(--ds-font-size-600);
      }
      .card .glyph {
        font-size: var(--ds-font-size-700);
      }
      :host([size='sm']) .card .glyph {
        font-size: var(--ds-font-size-600);
      }
      :host([size='lg']) .card .glyph {
        font-size: calc(var(--ds-font-size-700) * 1.5);
      }
      :host([align='center']) .card .glyph {
        align-self: center;
      }
      .glyph[hidden] {
        display: none;
      }
      /* A slotted image or SVG is as large as the registry icon would be. */
      ::slotted(img),
      ::slotted(svg) {
        display: block;
        inline-size: var(--ds-font-size-500);
        block-size: var(--ds-font-size-500);
        object-fit: contain;
      }
      :host([size='sm']:not([layout='card'])) ::slotted(img),
      :host([size='sm']:not([layout='card'])) ::slotted(svg) {
        inline-size: var(--ds-font-size-400);
        block-size: var(--ds-font-size-400);
      }
      :host([size='lg']:not([layout='card'])) ::slotted(img),
      :host([size='lg']:not([layout='card'])) ::slotted(svg) {
        inline-size: var(--ds-font-size-600);
        block-size: var(--ds-font-size-600);
      }
      :host([layout='card']) ::slotted(img),
      :host([layout='card']) ::slotted(svg) {
        inline-size: var(--ds-font-size-700);
        block-size: var(--ds-font-size-700);
      }
      :host([layout='card'][size='sm']) ::slotted(img),
      :host([layout='card'][size='sm']) ::slotted(svg) {
        inline-size: var(--ds-font-size-600);
        block-size: var(--ds-font-size-600);
      }
      :host([layout='card'][size='lg']) ::slotted(img),
      :host([layout='card'][size='lg']) ::slotted(svg) {
        inline-size: calc(var(--ds-font-size-700) * 1.5);
        block-size: calc(var(--ds-font-size-700) * 1.5);
      }
      /* Closed, the bar opens upwards: the chevron points up. */
      :host(:not([open])) .chevron {
        transform: scale(1, -1);
      }
      .badge {
        position: absolute;
        inset-block-start: calc(-1 * var(--ds-spacing-xs));
        inset-inline-end: calc(-1 * var(--ds-spacing-xs));
        pointer-events: none;
      }
      :host([badge-placement='top-start']) .badge,
      :host([badge-placement='bottom-start']) .badge {
        inset-inline-end: auto;
        inset-inline-start: calc(-1 * var(--ds-spacing-xs));
      }
      :host([badge-placement='bottom-end']) .badge,
      :host([badge-placement='bottom-start']) .badge {
        inset-block-start: auto;
        inset-block-end: calc(-1 * var(--ds-spacing-xs));
      }
      @media (prefers-reduced-motion: reduce) {
        .control {
          transition: none;
        }
        :host([hover-zoom]) .control:hover {
          transform: none;
        }
      }
    `,
  ];

  @property({ reflect: true }) accessor layout: ChatbarLayout = 'bar';
  @property({ type: Boolean, reflect: true }) accessor open = false;
  /** Accessible name; defaults to the visible text. */
  @property() accessor label = '';
  /** The card's button text. */
  @property({ attribute: 'cta-label' }) accessor ctaLabel = 'Chat now';
  @property({ type: Number }) accessor unread = 0;
  @property({ attribute: 'unread-label' }) accessor unreadLabel = '{count} unread';
  /** Registry icon: the bar's glyph (empty: `message-circle`), or an icon above the card's heading (empty: none). */
  @property() accessor icon: IconName | '' = '';
  /** Text and icon size, and the card's width. */
  @property({ reflect: true }) accessor size: ChatbarSize = 'md';
  /** The bar's outline (bar only). */
  @property({ reflect: true }) accessor shape: ChatbarShape = 'tab';
  /** The card's colours (card only). */
  @property({ reflect: true }) accessor tone: ChatbarTone = 'surface';
  /** The card's alignment (card only). */
  @property({ reflect: true }) accessor align: ChatbarAlign = 'start';
  /** The brand fill: `solid` or the brand `gradient`. */
  @property({ reflect: true }) accessor fill: ChatbarFill = 'solid';
  /** No shadow. */
  @property({ type: Boolean, reflect: true }) accessor flat = false;
  /** Hidden while open. */
  @property({ type: Boolean, reflect: true, attribute: 'hide-on-open' }) accessor hideOnOpen = false;
  /** The bar's text on one line, with an ellipsis when it does not fit (bar only). */
  @property({ type: Boolean, reflect: true }) accessor truncate = false;
  /** Grows slightly on hover (none under reduced motion). */
  @property({ type: Boolean, reflect: true, attribute: 'hover-zoom' }) accessor hoverZoom = false;
  /** A short motion on the icon while closed (three plays, none under reduced motion). */
  @property({ reflect: true }) accessor attention: AttentionMotion = 'none';
  /** Corner of the badge; logical, so `end` follows the text direction. */
  @property({ reflect: true, attribute: 'badge-placement' }) accessor badgePlacement: LauncherBadgePlacement = 'top-end';
  /** Badge colours (status tokens). */
  @property({ attribute: 'badge-tone' }) accessor badgeTone: BadgeTone = 'danger';
  /** A short pulse on the badge (none under reduced motion). */
  @property({ type: Boolean, attribute: 'badge-pulse' }) accessor badgePulse = false;
  /** Largest count shown; above it the badge reads `<max>+`. */
  @property({ type: Number, attribute: 'badge-max' }) accessor badgeMax = 99;
  /** A plain dot instead of the count (the spoken label still gives the number). */
  @property({ type: Boolean, attribute: 'badge-dot' }) accessor badgeDot = false;

  @state() private accessor hasIconSlot = false;

  protected override willUpdate(changed: PropertyValues<this>): void {
    // The card is the first view: after the chat it opened closes, the trigger stays a bar.
    if (changed.has('open') && changed.get('open') === true && !this.open && this.layout === 'card') this.layout = 'bar';
  }

  #toggle(): void {
    this.open = !this.open;
    emit<OpenChangeDetail>(this, 'ds-open-change', { open: this.open });
  }

  #renderGlyph(name: IconName | '', hidden: boolean): TemplateResult {
    const icon = this.scopedTag('ds-icon');
    return html`<span class="glyph" ?hidden=${hidden} data-attention=${this.open ? 'none' : this.attention}
      ><slot name="icon" @slotchange=${(e: Event) => (this.hasIconSlot = slotHasContent(e.target as HTMLSlotElement))}
        >${name ? html`<${icon} name=${name}></${icon}>` : nothing}</slot
      ></span
    >`;
  }

  protected override render(): TemplateResult {
    const icon = this.scopedTag('ds-icon');
    const badge = this.scopedTag('ds-badge');
    const card = this.layout === 'card';
    const glyph = registryIconOr(this.icon, '');
    const chevron = this.shape === 'pill' ? nothing : html`<${icon} name="chevron-down" class="chevron"></${icon}>`;
    const unread =
      this.unread > 0 && !this.open
        ? html`<${badge}
            class="badge"
            count=${this.unread}
            max=${this.badgeMax}
            tone=${this.badgeTone}
            ?dot=${this.badgeDot}
            ?pulse=${this.badgePulse}
            label=${this.unreadLabel.replace('{count}', String(this.unread))}
          ></${badge}>`
        : nothing;
    return html`<button
      part="control"
      class="control ${card ? 'card' : 'bar'}"
      type="button"
      aria-expanded=${String(this.open)}
      aria-label=${this.label || nothing}
      @click=${this.#toggle}
    >
      ${card
        ? html`${this.#renderGlyph(glyph, !glyph && !this.hasIconSlot)}
            <span class="label"><slot></slot></span>
            <span class="text"><slot name="text"></slot></span>
            <span class="cta" aria-hidden="true">${this.ctaLabel}<${icon} name="send"></${icon}></span>`
        : html`${this.#renderGlyph(glyph || 'message-circle', false)}
            <span class="label"><slot></slot></span>
            ${chevron}`}
      ${unread}
    </button>`;
  }
}
