import { css, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit, focusDelegatingShadowRoot, slotHasContent } from '../../base/ds-element.ts';
import { attentionStyles, type AttentionMotion } from '../../base/attention.ts';
import { brandGradient } from '../../base/brand-gradient.ts';
import { registryIconOr, type IconName } from '../../base/icon-glyphs.ts';
import { chatIcon, closeIcon } from '../../base/icons.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsBadge, type BadgeTone } from '../../atoms/badge/ds-badge.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';
import { DsTooltip, type TooltipElevation, type TooltipPlacement, type TooltipShape, type TooltipSize, type TooltipTone } from '../../atoms/tooltip/ds-tooltip.ts';

/** `detail` of `ds-open-change`. */
export interface OpenChangeDetail {
  open: boolean;
}

export type LauncherSize = 'sm' | 'md' | 'lg';
export type LauncherShape = 'circle' | 'rounded' | 'square';
export type LauncherOpenIcon = 'close' | 'chevron-down';
/** `always` (or the bare `ring` attribute), only on `hover`, or `none`. */
export type LauncherRing = 'none' | 'always' | 'hover';
function ringFromAttribute(value: string | null): LauncherRing {
  if (value === null) return 'none';
  return value === '' ? 'always' : (value as LauncherRing);
}
export type LauncherBadgePlacement = 'top-end' | 'top-start' | 'bottom-end' | 'bottom-start';
/** `hover`: on hover and focus. `always`: on screen the whole time the launcher is closed. */
export type LauncherHintTrigger = 'hover' | 'always';

/**
 * Floating chat launcher: a toggle button on the brand gradient (through
 * `color.brand.background-gradient-mid` to `-end`, at `gradient.brand.angle`; flat
 * unless the design system sets them).
 * It reports its state through `aria-expanded` and keeps one accessible name
 * (`label`). Colours, shadow and ring come from tokens; the props below choose
 * among token-backed options only.
 *
 * - Look: `size` (`sm`, `md`, `lg`), `shape` (`circle`, `rounded`, `square`) and
 *   `ring` (an outline in `color.brand.ring`: `always`, which the bare
 *   attribute means, or only on `hover`). The keyboard focus ring is drawn
 *   outside it, so the two never merge.
 * - Glyph: `icon` names a registry icon (empty: the built-in chat bubble); an
 *   `icon` slot takes an image or SVG instead. While open it shows `open-icon`
 *   (`close` or `chevron-down`). With `icon-fill` a slotted image covers the
 *   whole button (a logo or a photo), clipped to `shape`. `hover-dots` swaps the glyph for three moving
 *   dots while the pointer is over the closed launcher.
 * - `hide-on-open` hides the launcher while open (the panel then owns closing;
 *   call `focus()` after it closes).
 * - `unread` shows a count badge while closed, at `badge-placement`, in
 *   `badge-tone`, capped at `badge-max` (`9+`), or as a plain dot with
 *   `badge-dot`, optionally with `badge-pulse`. A ring in the card colour keeps
 *   it apart from the brand fill. `unread-label` is what screen readers hear
 *   (`{count}` is replaced). Content in the `badge` slot ("New", an icon)
 *   replaces the count badge at the same place while closed; the launcher still
 *   speaks `unread-label` when `unread` is set.
 * - `hint` shows a short tooltip at `hint-placement`, with an arrow unless
 *   `hint-arrow` is off: on hover and focus, or with `hint-trigger="always"` the
 *   whole time the launcher is closed (a greeting; clear `hint` to retire it,
 *   for example after the visitor's first message). Its look comes from tokens:
 *   `hint-tone` (`inverse`, `surface`, `brand`), `hint-shape` (`rounded`,
 *   `bubble`: a speech bubble, `pill`), `hint-size` (`sm`, `md`), `hint-outline`
 *   and `hint-elevation` (`none`, `low`, `medium`, `high`).
 * - `attention` plays a short motion (`pulse`, `bounce`, `float`, `wiggle`) while
 *   closed: a few times, then still, and never under reduced motion.
 *
 * @slot icon - An image or SVG shown instead of the registry icon while closed.
 * @slot badge - Custom badge content shown at `badge-placement` while closed, instead of the count badge.
 * @fires ds-open-change - After a user toggle; `detail.open` is the new state.
 * @csspart badge - The unread badge.
 *
 * @tagname ds-chat-launcher
 */
export class DsChatLauncher extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = {
    'ds-icon-button': DsIconButton,
    'ds-badge': DsBadge,
    'ds-tooltip': DsTooltip,
    'ds-icon': DsIcon,
  };
  static override readonly shadowRootOptions = focusDelegatingShadowRoot;
  static override readonly styles = [
    DsElement.styles,
    attentionStyles,
    css`
      :host {
        position: relative;
        display: inline-flex;
      }
      :host([hide-on-open][open]) {
        display: none;
      }
      .launcher,
      .launcher::part(control) {
        border-radius: var(--ds-radius-circular);
      }
      :host([shape='rounded']) .launcher,
      :host([shape='rounded']) .launcher::part(control) {
        border-radius: var(--ds-radius-xlarge);
      }
      :host([shape='square']) .launcher,
      :host([shape='square']) .launcher::part(control) {
        border-radius: var(--ds-radius-medium);
      }
      .launcher {
        box-shadow: var(--ds-shadow-16);
      }
      /* A gap in the card colour, then the ring: visible even where the ring colour equals the fill. */
      :host([ring='always']) .launcher,
      :host([ring='hover']:hover) .launcher {
        box-shadow:
          0 0 0 var(--ds-stroke-width-thick) var(--ds-color-surface-card),
          0 0 0 calc(var(--ds-stroke-width-thick) * 2) var(--ds-color-brand-ring, var(--ds-color-brand-stroke)),
          var(--ds-shadow-16);
      }
      :host([ring='always']) .launcher::part(control):focus-visible,
      :host([ring='hover']:hover) .launcher::part(control):focus-visible {
        outline-offset: calc(var(--ds-stroke-width-thick) * 2 + var(--ds-stroke-width-thin));
      }
      .launcher::part(control) {
        min-block-size: calc(var(--ds-size-control-height) * 1.5);
        min-inline-size: calc(var(--ds-size-control-height) * 1.5);
        background-image: ${brandGradient()};
        transition:
          transform var(--ds-motion-duration-normal) var(--ds-motion-easing-emphasized),
          background-color var(--ds-motion-duration-fast) var(--ds-motion-easing-standard);
      }
      .launcher::part(control):hover,
      .launcher::part(control):active {
        background-image: none;
      }
      .launcher::part(control):hover {
        transform: scale(var(--ds-motion-scale-hover, 1.05));
      }
      :host([size='sm']) .launcher::part(control) {
        min-block-size: calc(var(--ds-size-control-height) * 1.25);
        min-inline-size: calc(var(--ds-size-control-height) * 1.25);
      }
      :host([size='lg']) .launcher::part(control) {
        min-block-size: calc(var(--ds-size-control-height) * 1.75);
        min-inline-size: calc(var(--ds-size-control-height) * 1.75);
      }
      .launcher::part(icon) {
        font-size: var(--ds-font-size-600);
      }
      :host([size='sm']) .launcher::part(icon) {
        font-size: var(--ds-font-size-500);
      }
      :host([size='lg']) .launcher::part(icon) {
        font-size: var(--ds-font-size-700);
      }
      .glyph {
        display: inline-flex;
      }
      /* Slotted images and SVGs are as large as the registry icon at each size. */
      ::slotted(img),
      ::slotted(svg) {
        display: block;
        inline-size: var(--ds-font-size-600);
        block-size: var(--ds-font-size-600);
        object-fit: cover;
      }
      :host([size='sm']) ::slotted(img),
      :host([size='sm']) ::slotted(svg) {
        inline-size: var(--ds-font-size-500);
        block-size: var(--ds-font-size-500);
      }
      :host([size='lg']) ::slotted(img),
      :host([size='lg']) ::slotted(svg) {
        inline-size: var(--ds-font-size-700);
        block-size: var(--ds-font-size-700);
      }
      /* icon-fill: a slotted image covers the whole button, clipped to its shape. */
      :host([icon-fill]) .launcher::part(control) {
        padding: 0;
        border: none;
        overflow: hidden;
      }
      :host([icon-fill]) ::slotted(img),
      :host([icon-fill]) ::slotted(svg) {
        inline-size: calc(var(--ds-size-control-height) * 1.5);
        block-size: calc(var(--ds-size-control-height) * 1.5);
      }
      :host([icon-fill][size='sm']) ::slotted(img),
      :host([icon-fill][size='sm']) ::slotted(svg) {
        inline-size: calc(var(--ds-size-control-height) * 1.25);
        block-size: calc(var(--ds-size-control-height) * 1.25);
      }
      :host([icon-fill][size='lg']) ::slotted(img),
      :host([icon-fill][size='lg']) ::slotted(svg) {
        inline-size: calc(var(--ds-size-control-height) * 1.75);
        block-size: calc(var(--ds-size-control-height) * 1.75);
      }
      .dots {
        display: none;
        gap: var(--ds-spacing-xxs);
      }
      .dots span {
        inline-size: calc(var(--ds-spacing-xs) * 1.5);
        block-size: calc(var(--ds-spacing-xs) * 1.5);
        border-radius: var(--ds-radius-circular);
        background-color: currentColor;
        animation: ds-launcher-dot var(--ds-motion-duration-loop, 1200ms) var(--ds-motion-easing-standard) infinite;
      }
      .dots span:nth-child(2) {
        animation-delay: var(--ds-motion-duration-fast);
      }
      .dots span:nth-child(3) {
        animation-delay: calc(var(--ds-motion-duration-fast) * 2);
      }
      /* Hover only: a pointer the user moved there. Keyboard focus keeps the glyph. */
      :host([hover-dots]:not([open]):hover) .dots {
        display: inline-flex;
      }
      :host([hover-dots]:not([open]):hover) .glyph {
        display: none;
      }
      @keyframes ds-launcher-dot {
        0%,
        60%,
        100% {
          transform: translateY(0);
        }
        30% {
          transform: translateY(calc(-1 * var(--ds-spacing-xs)));
        }
      }
      /* Keeps the badge apart from the brand fill behind it. */
      .badge::part(badge) {
        box-shadow: 0 0 0 var(--ds-stroke-width-thick) var(--ds-color-surface-card);
      }
      .badge[hidden] {
        display: none;
      }
      .badge {
        position: absolute;
        inset-block-start: calc(-1 * var(--ds-spacing-xxs));
        inset-inline-end: calc(-1 * var(--ds-spacing-xxs));
        pointer-events: none;
      }
      :host([badge-placement='top-start']) .badge,
      :host([badge-placement='bottom-start']) .badge {
        inset-inline-end: auto;
        inset-inline-start: calc(-1 * var(--ds-spacing-xxs));
      }
      :host([badge-placement='bottom-end']) .badge,
      :host([badge-placement='bottom-start']) .badge {
        inset-block-start: auto;
        inset-block-end: calc(-1 * var(--ds-spacing-xxs));
      }
      @media (prefers-reduced-motion: reduce) {
        .launcher::part(control) {
          transition: none;
        }
        .launcher::part(control):hover {
          transform: none;
        }
        .dots span {
          animation: none;
        }
      }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open = false;
  /** Accessible name; the open state is conveyed by `aria-expanded`. */
  @property() accessor label = 'Chat';
  /** Button size, from `size.control-height` multiples. */
  @property({ reflect: true }) accessor size: LauncherSize = 'md';
  /** Corner rounding, from the radius tokens. */
  @property({ reflect: true }) accessor shape: LauncherShape = 'circle';
  /** An outline ring in `color.brand.ring`. The bare attribute (`<ds-chat-launcher ring>`) means `always`. */
  @property({
    reflect: true,
    converter: {
      fromAttribute: ringFromAttribute,
      toAttribute: (value: LauncherRing): string | null => (value === 'none' ? null : value),
    },
  })
  accessor ring: LauncherRing = 'none';
  /** Registry icon shown while closed. Empty: the built-in chat bubble. The `icon` slot overrides it. */
  @property() accessor icon: IconName | '' = '';
  /** A slotted image covers the whole button instead of sitting at icon size. */
  @property({ type: Boolean, reflect: true, attribute: 'icon-fill' }) accessor iconFill = false;
  /** Icon shown while open. */
  @property({ attribute: 'open-icon' }) accessor openIcon: LauncherOpenIcon = 'close';
  /** Three moving dots instead of the glyph while the pointer is over the closed launcher. */
  @property({ type: Boolean, reflect: true, attribute: 'hover-dots' }) accessor hoverDots = false;
  /** Hides the launcher while open. */
  @property({ type: Boolean, reflect: true, attribute: 'hide-on-open' }) accessor hideOnOpen = false;
  /** Unread messages, shown as a badge while closed. */
  @property({ type: Number }) accessor unread = 0;
  /** Spoken badge text; `{count}` is replaced by the number. */
  @property({ attribute: 'unread-label' }) accessor unreadLabel = '{count} unread';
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

  @state() private accessor hasBadgeSlot = false;
  /** Short tooltip next to the launcher. Empty: none. */
  @property() accessor hint = '';
  /** Where the hint shows; logical, so `start` and `end` follow the text direction. */
  @property({ attribute: 'hint-placement' }) accessor hintPlacement: TooltipPlacement = 'start';
  /** An arrow on the hint pointing at the launcher. */
  @property({ type: Boolean, attribute: 'hint-arrow' }) accessor hintArrow = true;
  /** When the hint shows: on `hover` and focus, or `always` while closed. */
  @property({ attribute: 'hint-trigger' }) accessor hintTrigger: LauncherHintTrigger = 'hover';
  /** Hint colours: `inverse`, `surface` (the card colours) or `brand`. */
  @property({ attribute: 'hint-tone' }) accessor hintTone: TooltipTone = 'inverse';
  /** Hint corners: `rounded`, `bubble` (a speech bubble, small corner toward the launcher) or `pill`. */
  @property({ attribute: 'hint-shape' }) accessor hintShape: TooltipShape = 'rounded';
  /** Hint text size and padding. */
  @property({ attribute: 'hint-size' }) accessor hintSize: TooltipSize = 'sm';
  /** A thin stroke around the hint. */
  @property({ type: Boolean, attribute: 'hint-outline' }) accessor hintOutline = false;
  /** Hint shadow: `none`, `low`, `medium` or `high`. */
  @property({ attribute: 'hint-elevation' }) accessor hintElevation: TooltipElevation = 'medium';
  /** A short motion while closed that draws the eye (`none`: still). */
  @property() accessor attention: AttentionMotion = 'none';

  protected override render(): TemplateResult {
    const button = this.scopedTag('ds-icon-button');
    const icon = this.scopedTag('ds-icon');
    const glyph = registryIconOr(this.icon, '');
    const closed = html`<span class="glyph"
        ><slot name="icon">${glyph ? html`<${icon} name=${glyph}></${icon}>` : chatIcon}</slot></span
      ><span class="dots" aria-hidden="true"><span></span><span></span><span></span></span>`;
    const opened = this.openIcon === 'chevron-down' ? html`<${icon} name="chevron-down"></${icon}>` : closeIcon;
    const launcher = html`<${button} class="launcher" variant="primary" .label=${this.label} .expanded=${this.open} @click=${this.#toggle}
      >${this.open ? opened : closed}</${button}
    >`;
    const badge = this.scopedTag('ds-badge');
    const spoken = this.unreadLabel.replace('{count}', String(this.unread));
    const tooltip = this.scopedTag('ds-tooltip');
    const hintAlways = this.hintTrigger === 'always';
    const hintTriggerMode = hintAlways ? 'manual' : 'hover';
    const hintText = this.open ? '' : this.hint;
    // The wrappers stay while open (only the tooltip text and the motion change), so toggling never re-creates the focused button.
    return html`<span data-attention=${this.open ? 'none' : this.attention}
        >${this.hint
          ? html`<${tooltip}
              text=${hintText}
              placement=${this.hintPlacement}
              trigger=${hintTriggerMode}
              ?open=${hintAlways && !this.open}
              ?arrow=${this.hintArrow}
              tone=${this.hintTone}
              shape=${this.hintShape}
              size=${this.hintSize}
              ?outline=${this.hintOutline}
              elevation=${this.hintElevation}
              >${launcher}</${tooltip}
            >`
          : launcher}</span
      >
      <span class="badge" ?hidden=${this.open || !this.hasBadgeSlot}
        ><slot name="badge" @slotchange=${(e: Event) => (this.hasBadgeSlot = slotHasContent(e.target as HTMLSlotElement))}></slot>${this.hasBadgeSlot &&
        this.unread > 0
          ? html`<span class="visually-hidden">${spoken}</span>`
          : nothing}</span
      >
      ${this.unread > 0 && !this.open && !this.hasBadgeSlot
        ? html`<${badge}
            class="badge"
            part="badge"
            count=${this.unread}
            max=${this.badgeMax}
            tone=${this.badgeTone}
            ?dot=${this.badgeDot}
            ?pulse=${this.badgePulse}
            label=${spoken}
          ></${badge}>`
        : nothing}`;
  }

  #toggle(): void {
    this.open = !this.open;
    emit<OpenChangeDetail>(this, 'ds-open-change', { open: this.open });
  }
}
