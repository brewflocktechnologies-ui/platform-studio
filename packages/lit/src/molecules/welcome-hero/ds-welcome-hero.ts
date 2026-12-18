import { css, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { repeat } from 'lit/directives/repeat.js';
import { html } from 'lit/static-html.js';
import { DsElement, slotHasContent } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { registryIconOr, type IconName } from '../../base/icon-glyphs.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsAvatar } from '../avatar/ds-avatar.ts';

export interface HeroAvatar {
  name: string;
  src?: string;
}

export type WelcomeHeroTone = 'brand' | 'surface';
export type WelcomeHeroAlign = 'start' | 'center';
export type WelcomeHeroHeadingSize = 'sm' | 'md' | 'lg';

/**
 * The top of a welcome card: an optional logo, a heading, a short description
 * and a row of overlapping team avatars ("who you will talk to").
 *
 * `tone="brand"` (default) is for the brand-coloured welcome card: text on
 * `color.foreground.on-brand`. `tone="surface"` uses the normal text colours.
 * The avatar row is one image group named `avatars-label`.
 *
 * `align="center"` centres the logo, text and avatars. `icon` is a registry
 * icon shown in the logo's place while the `logo` slot is empty. `clamp`
 * cuts the heading after three lines and the description after two, with an
 * ellipsis (the whole text stays in the accessibility tree).
 *
 * @slot logo - A logo image.
 * @slot - Extra content under the description.
 * @csspart hero - The hero block.
 *
 * @tagname ds-welcome-hero
 */
export class DsWelcomeHero extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-avatar': DsAvatar, 'ds-icon': DsIcon };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .hero {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--ds-spacing-s);
        font-family: var(--ds-font-family-base);
      }
      .brand {
        color: var(--ds-color-foreground-on-brand);
      }
      .surface {
        color: var(--ds-color-foreground-1);
      }
      :host([align='center']) .hero {
        align-items: center;
        text-align: center;
      }
      .logo ::slotted(img) {
        display: block;
        max-block-size: calc(var(--ds-size-control-height) * 1.25);
      }
      .logo-icon {
        display: inline-flex;
        font-size: calc(var(--ds-font-size-700) * 1.5);
      }
      .heading {
        margin: 0;
        font-size: var(--ds-font-size-600);
        font-weight: var(--ds-font-weight-bold);
        line-height: var(--ds-line-height-600);
      }
      :host([heading-size='sm']) .heading {
        font-size: var(--ds-font-size-500);
      }
      :host([heading-size='lg']) .heading {
        font-size: var(--ds-font-size-700);
        line-height: calc(var(--ds-line-height-600) * 1.25);
      }
      .description {
        margin: 0;
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
      :host([clamp]) :is(.heading, .description) {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      :host([clamp]) .heading {
        -webkit-line-clamp: 3;
      }
      :host([clamp]) .description {
        -webkit-line-clamp: 2;
      }
      .surface .description {
        color: var(--ds-color-foreground-2);
      }
      .avatars {
        display: flex;
        padding-inline-start: var(--ds-spacing-s);
      }
      .member {
        margin-inline-start: calc(-1 * var(--ds-spacing-s));
        border-radius: var(--ds-radius-circular);
        box-shadow: 0 0 0 var(--ds-stroke-width-thick) var(--ds-color-surface-card);
      }
      /* Initials on the card surface, so they stand out on the brand fill as well as on a surface. */
      .member::part(avatar) {
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-brand-foreground);
      }
      /* On a surface the card-coloured initials would vanish: brand fill instead. */
      .surface .member::part(avatar) {
        background-color: var(--ds-color-brand-background);
        color: var(--ds-color-foreground-on-brand);
      }
    `,
  ];

  @property() accessor heading = '';
  @property() accessor description = '';
  @property({ attribute: false }) accessor avatars: HeroAvatar[] = [];
  /** Accessible name of the avatar row, e.g. "Our support team". */
  @property({ attribute: 'avatars-label' }) accessor avatarsLabel = '';
  @property({ reflect: true }) accessor tone: WelcomeHeroTone = 'brand';
  @property({ reflect: true }) accessor align: WelcomeHeroAlign = 'start';
  /** Registry icon in the logo's place while the `logo` slot is empty. Empty: none. */
  @property() accessor icon: IconName | '' = '';
  @property({ reflect: true, attribute: 'heading-size' }) accessor headingSize: WelcomeHeroHeadingSize = 'md';
  /** Heading at most three lines and description at most two, ending in an ellipsis. */
  @property({ type: Boolean, reflect: true }) accessor clamp = false;

  @state() private accessor hasLogo = false;

  protected override render(): TemplateResult {
    const avatar = this.scopedTag('ds-avatar');
    const icon = this.scopedTag('ds-icon');
    const names = this.avatars.map((a) => a.name).join(', ');
    const glyph = registryIconOr(this.icon, '');
    return html`<div part="hero" class=${classMap({ hero: true, [this.tone]: true })}>
      <span class="logo" ?hidden=${!this.hasLogo}
        ><slot name="logo" @slotchange=${(e: Event) => (this.hasLogo = slotHasContent(e.target as HTMLSlotElement))}></slot
      ></span>
      ${glyph && !this.hasLogo ? html`<${icon} class="logo-icon" name=${glyph}></${icon}>` : nothing}
      ${this.heading ? html`<h2 class="heading">${this.heading}</h2>` : nothing}
      ${this.description ? html`<p class="description">${this.description}</p>` : nothing}
      ${this.avatars.length
        ? html`<div class="avatars" role="img" aria-label=${this.avatarsLabel || names}>
            ${repeat(
              this.avatars,
              (a) => a.name,
              (a) => html`<${avatar} class="member" decorative .name=${a.name} .src=${a.src ?? ''}></${avatar}>`,
            )}
          </div>`
        : nothing}
      <slot></slot>
    </div>`;
  }
}
