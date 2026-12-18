import { css, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit, slotHasContent } from '../../base/ds-element.ts';
import { closeIcon } from '../../base/icons.ts';
import { registryIconOr, type IconName } from '../../base/icon-glyphs.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsButton } from '../../atoms/button/ds-button.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';
import {
  DsWelcomeHero,
  type HeroAvatar,
  type WelcomeHeroAlign,
  type WelcomeHeroHeadingSize,
} from '../../molecules/welcome-hero/ds-welcome-hero.ts';

/**
 * `card`: the logo on the brand gradient, then a translucent glass panel holding the hero text and a card with a
 * heading, the reply time and a button.
 * `plain`: the hero and one large card-coloured start button on the brand fill.
 * `boxed`: the logo on the brand fill, then one glass panel over the gradient holding the hero and a large card-coloured start button.
 */
export type WelcomeCardLayout = 'card' | 'plain' | 'boxed';
/** `gradient`: the layered brand gradient. `solid`: one plain `color.brand.background` fill, without the gradient, sheens or wave. */
export type WelcomeCardFill = 'gradient' | 'solid';

/**
 * The first screen of a chat panel before a conversation starts: a hero on the
 * brand gradient, a "Start a conversation" card with the expected reply time,
 * and a close button. `focus()` focuses the start
 * button, the card's main action.
 *
 * `layout` picks how the start action sits on the card (see `WelcomeCardLayout`):
 * `plain` and `boxed` put the start label and the reply time inside one large
 * button and leave out `start-heading`. `align`, `icon`, `heading-size` and
 * `clamp` go to the hero.
 *
 * `fill="solid"` is one plain `color.brand.background`. The default,
 * `fill="gradient"`, is one fixed layout whose colours come from the design
 * system (a host may override those tokens on the element, per mode): a top-to-bottom gradient from `color.brand.background` to
 * `color.brand.background-gradient-end` (flat until a system authors the end),
 * a diagonal sheen at the top, a curved wave in
 * `color.brand.background-pressed` and a sheen at the bottom, the sheens in
 * `color.foreground.on-brand` fading to transparent. Text on it is
 * `color.foreground.on-brand`, which the contrast gate checks against both
 * gradient colours.
 *
 * @slot logo - A logo for the hero.
 * @slot footer - Under the card, e.g. a "powered by" line.
 * @fires ds-start - The start button was pressed.
 * @fires ds-close - The close button was pressed.
 * @csspart card - The welcome card.
 *
 * @tagname ds-welcome-card
 */
export class DsWelcomeCard extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = {
    'ds-welcome-hero': DsWelcomeHero,
    'ds-button': DsButton,
    'ds-icon-button': DsIconButton,
    'ds-icon': DsIcon,
  };
  static override readonly styles = [
    DsElement.styles,
    css`
      /* The card fills whatever height its container gives the host (a panel body, a flex column). */
      :host {
        display: flex;
        flex-direction: column;
      }
      /*
       * Layer 1: the base gradient, top to bottom. The colour hint at 61 % keeps the brand colour for longer, so the
       * middle is about 62 % brand and 38 % end, without a third colour.
       */
      .card {
        position: relative;
        isolation: isolate;
        overflow: hidden;
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        background-color: var(--ds-color-brand-background);
        background-image: linear-gradient(
          180deg,
          var(--ds-color-brand-background) 0%,
          61%,
          var(--ds-color-brand-background-gradient-end) 100%
        );
        color: var(--ds-color-foreground-on-brand);
        font-family: var(--ds-font-family-base);
      }
      /*
       * The layers are faint on purpose: each one tints what is behind the on-brand text towards that text (or, the
       * wave, towards the pressed brand colour), so together they lower its contrast. At these strengths the small text
       * (the description, the footer) keeps 4.5:1 wherever the brand colours alone have about 5:1 (the Studio checks
       * custom colours with that margin, in the dashboard's studio/welcome-colors.ts).
       *
       * The sheens and the wave are drawn on boxes of one fixed shape (the design's 340 × 540), as wide as the card: one
       * at its top, one at its bottom. So the layout looks the same on any card, a tall panel, a short preview or a phone;
       * a card shorter than the shape crops the boxes, a taller one leaves the base gradient between them.
       */
      .decor {
        position: absolute;
        z-index: 0;
        inset-inline: 0;
        aspect-ratio: 340 / 540;
        pointer-events: none;
      }
      /* Layer 2: a diagonal sheen at the top (on-brand fading to transparent). */
      .decor-top {
        inset-block-start: 0;
      }
      .decor-top::before {
        content: '';
        position: absolute;
        inset: 0;
        background-image: linear-gradient(116deg, transparent 55%, var(--ds-color-foreground-on-brand) 55.3%, transparent 112%);
        opacity: 0.06;
      }
      /* Layer 4: a lighter diagonal cut at the bottom. */
      .decor-bottom {
        inset-block-end: 0;
        background-image: linear-gradient(62deg, transparent 74%, var(--ds-color-foreground-on-brand) 74.3%, transparent 120%);
        opacity: 0.05;
      }
      /* Layer 3: a curved wave in the pressed brand colour sweeping across the top (sized on the top box). */
      .wave {
        position: absolute;
        z-index: 0;
        inset-block-start: -18%;
        inset-inline-start: -25%;
        inline-size: 160%;
        block-size: 72%;
        border-radius: 50%;
        background-image: radial-gradient(circle at 60% 75%, var(--ds-color-brand-background-pressed) 0%, transparent 74%);
        opacity: 0.17;
        transform: rotate(-12deg);
        pointer-events: none;
      }
      /* solid: one plain brand fill, none of the gradient layers. */
      :host([fill='solid']) .card {
        background-image: none;
      }
      :host([fill='solid']) .decor {
        display: none;
      }
      /* The content sits above the layers. */
      .top,
      .middle,
      .bottom {
        position: relative;
        z-index: 1;
      }
      /*
       * Layer 5 (the card and boxed layouts): a translucent glass panel holding the hero text and the start card (card)
       * or the start button (boxed), a little lighter towards the bottom, with a highlight along its top edge. The
       * gradient, its sheens and the wave show through it.
       */
      .glass {
        position: relative;
        isolation: isolate;
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        justify-content: space-between;
        gap: var(--ds-spacing-xl);
        padding-block: var(--ds-spacing-xxl) var(--ds-spacing-xl);
        padding-inline: var(--ds-spacing-xl);
        border-radius: var(--ds-radius-xlarge);
      }
      .glass::before {
        content: '';
        position: absolute;
        inset: 0;
        z-index: -1;
        border-radius: inherit;
        background-image: linear-gradient(180deg, transparent -78%, var(--ds-color-foreground-on-brand) 100%);
        box-shadow: inset 0 var(--ds-stroke-width-thin) 0 var(--ds-color-foreground-on-brand);
        opacity: 0.1;
        pointer-events: none;
      }
      .glass .start {
        box-shadow: var(--ds-shadow-8);
      }
      .top {
        padding-block-start: var(--ds-spacing-xxl);
        padding-inline: var(--ds-spacing-xxl);
      }
      .middle {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        padding-block-start: var(--ds-spacing-xl);
        padding-inline: var(--ds-spacing-xxl);
      }
      .bottom {
        padding-block-end: var(--ds-spacing-xxl);
        padding-inline: var(--ds-spacing-xxl);
      }
      .close {
        position: absolute;
        z-index: 2;
        inset-block-start: var(--ds-spacing-s);
        inset-inline-end: var(--ds-spacing-s);
      }
      .close::part(control) {
        color: var(--ds-color-foreground-on-brand);
      }
      .close::part(control):hover {
        background-color: transparent;
      }
      .start {
        display: flex;
        flex-direction: column;
        gap: var(--ds-spacing-s);
        margin-block-start: auto;
        padding: var(--ds-spacing-l);
        border-radius: var(--ds-radius-large);
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        box-shadow: var(--ds-shadow-8);
      }
      .start-heading {
        margin: 0;
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-semibold);
        line-height: var(--ds-line-height-400);
      }
      .reply-time {
        margin: 0;
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
      }
      :host([align='center']) .start {
        text-align: center;
      }
      /* plain and boxed: one large button holding the start label and the reply time. */
      .cta {
        display: flex;
        align-items: center;
        gap: var(--ds-spacing-m);
        inline-size: 100%;
        margin: 0;
        margin-block-start: auto;
        padding-block: var(--ds-spacing-l);
        padding-inline: var(--ds-spacing-xl);
        border: 0;
        border-radius: var(--ds-radius-xlarge);
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
        box-shadow: var(--ds-shadow-8);
        font-family: var(--ds-font-family-base);
        text-align: start;
        cursor: pointer;
        transition: box-shadow var(--ds-motion-duration-fast) var(--ds-motion-easing-standard);
      }
      .cta:hover {
        box-shadow: var(--ds-shadow-16);
      }
      .cta:focus-visible {
        outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
        outline-offset: var(--ds-stroke-width-thick);
      }
      .cta-icon {
        display: inline-flex;
        flex-shrink: 0;
        color: var(--ds-color-brand-foreground);
        font-size: var(--ds-font-size-600);
      }
      .cta-text {
        display: flex;
        flex-direction: column;
        min-inline-size: 0;
      }
      .cta-label {
        font-size: var(--ds-font-size-400);
        font-weight: var(--ds-font-weight-bold);
        line-height: var(--ds-line-height-400);
      }
      .cta-sub {
        color: var(--ds-color-foreground-2);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
      }
      @media (prefers-reduced-motion: reduce) {
        .cta {
          transition: none;
        }
      }
      .footer {
        padding-block-start: var(--ds-spacing-xl);
        color: var(--ds-color-foreground-on-brand);
        font-size: var(--ds-font-size-200);
        text-align: center;
      }
    `,
  ];

  /** The brand fill: the layered gradient (default) or one plain colour. Its colours are always the design system's tokens. */
  @property({ reflect: true }) accessor fill: WelcomeCardFill = 'gradient';
  @property() accessor heading = '';
  @property() accessor description = '';
  @property({ attribute: false }) accessor avatars: HeroAvatar[] = [];
  @property({ attribute: 'avatars-label' }) accessor avatarsLabel = '';
  @property({ attribute: 'start-heading' }) accessor startHeading = 'Start a conversation';
  /** E.g. "Typically replies in 5 minutes". Empty: hidden. */
  @property({ attribute: 'reply-time' }) accessor replyTime = '';
  @property({ attribute: 'start-label' }) accessor startLabel = 'Send us a message';
  @property({ attribute: 'close-label' }) accessor closeLabel = 'Close chat';
  /** Hides the close button (when the card is not in a closable panel). */
  @property({ type: Boolean, attribute: 'hide-close' }) accessor hideClose = false;
  @property({ reflect: true }) accessor layout: WelcomeCardLayout = 'card';
  /** Centres the hero (and, in `card`, the start card's text). */
  @property({ reflect: true }) accessor align: WelcomeHeroAlign = 'start';
  /** Registry icon in the logo's place while the `logo` slot is empty. Empty: none. */
  @property() accessor icon: IconName | '' = '';
  @property({ attribute: 'heading-size' }) accessor headingSize: WelcomeHeroHeadingSize = 'md';
  /** Heading at most three lines and description at most two, ending in an ellipsis. */
  @property({ type: Boolean }) accessor clamp = false;
  /** Registry icon on the start button. */
  @property({ attribute: 'start-icon' }) accessor startIcon: IconName = 'send';

  @state() private accessor hasFooter = false;

  /** Focuses the start button (e.g. when the panel holding the card opens). */
  override focus(options?: FocusOptions): void {
    this.renderRoot.querySelector<HTMLElement>('.start-button')?.focus(options);
  }

  #start(): void {
    emit(this, 'ds-start', null);
  }

  /**
   * The hero: everything (`plain`), the logo only on the brand fill (`card`, `boxed`), or the text, on the glass panel
   * (`card`, `boxed`).
   */
  #renderHero(part: 'all' | 'logo' | 'text'): TemplateResult {
    const hero = this.scopedTag('ds-welcome-hero');
    const text = part !== 'logo';
    return html`<${hero}
      tone="brand"
      align=${this.align}
      heading-size=${this.headingSize}
      ?clamp=${this.clamp}
      .icon=${part === 'text' ? '' : this.icon}
      .heading=${text ? this.heading : ''}
      .description=${text ? this.description : ''}
      .avatars=${text ? this.avatars : []}
      .avatarsLabel=${this.avatarsLabel}
      >${part === 'text' ? nothing : html`<slot name="logo" slot="logo"></slot>`}</${hero}
    >`;
  }

  /** `plain` and `boxed`: one large button with the start label and the reply time. */
  #renderCta(): TemplateResult {
    const icon = this.scopedTag('ds-icon');
    return html`<button class="cta start-button" type="button" @click=${this.#start}>
      <${icon} class="cta-icon" name=${registryIconOr(this.startIcon, 'send')}></${icon}>
      <span class="cta-text"
        ><span class="cta-label">${this.startLabel}</span>${this.replyTime
          ? html`<span class="cta-sub">${this.replyTime}</span>`
          : nothing}</span
      >
    </button>`;
  }

  #renderStartCard(): TemplateResult {
    const button = this.scopedTag('ds-button');
    const icon = this.scopedTag('ds-icon');
    return html`<section class="start" aria-labelledby=${this.startHeading ? 'start-heading' : nothing}>
      ${this.startHeading ? html`<h3 id="start-heading" class="start-heading">${this.startHeading}</h3>` : nothing}
      ${this.replyTime ? html`<p class="reply-time">${this.replyTime}</p>` : nothing}
      <${button} class="start-button" variant="primary" full-width @click=${this.#start}
        ><${icon} slot="icon" name=${registryIconOr(this.startIcon, 'send')}></${icon}>${this.startLabel}</${button}
      >
    </section>`;
  }

  protected override render(): TemplateResult {
    const iconButton = this.scopedTag('ds-icon-button');
    const plain = this.layout === 'plain';
    let middle: TemplateResult;
    if (this.layout === 'boxed') middle = html`<div class="glass box">${this.#renderHero('text')}${this.#renderCta()}</div>`;
    else if (plain) middle = this.#renderCta();
    else middle = html`<div class="glass">${this.#renderHero('text')}${this.#renderStartCard()}</div>`;
    return html`<div part="card" class="card">
      <div class="decor decor-top" aria-hidden="true"><div class="wave"></div></div>
      <div class="decor decor-bottom" aria-hidden="true"></div>
      ${this.hideClose
        ? nothing
        : html`<${iconButton} class="close" variant="subtle" .label=${this.closeLabel} @click=${() => emit(this, 'ds-close', null)}
            >${closeIcon}</${iconButton}
          >`}
      <div class="top">${this.#renderHero(plain ? 'all' : 'logo')}</div>
      <div class="middle">
        ${middle}
      </div>
      <div class="bottom">
        <div class="footer" ?hidden=${!this.hasFooter}>
          <slot name="footer" @slotchange=${(e: Event) => (this.hasFooter = slotHasContent(e.target as HTMLSlotElement))}></slot>
        </div>
      </div>
    </div>`;
  }
}
