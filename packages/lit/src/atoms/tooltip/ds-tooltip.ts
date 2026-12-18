import { css, html, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement } from '../../base/ds-element.ts';

export type TooltipPlacement = 'top' | 'bottom' | 'start' | 'end';
export type TooltipTrigger = 'hover' | 'manual';
/** Colours: `inverse` (dark on a light page), `surface` (the card colours) or `brand`. */
export type TooltipTone = 'inverse' | 'surface' | 'brand';
/** Corners: `rounded`, `bubble` (a speech bubble: large corners, a small one toward the element) or `pill`. */
export type TooltipShape = 'rounded' | 'bubble' | 'pill';
/** Text size and padding. */
export type TooltipSize = 'sm' | 'md';
/** Shadow, from the shadow tokens. */
export type TooltipElevation = 'none' | 'low' | 'medium' | 'high';

/**
 * A short text bubble next to the element it wraps
 * (`<ds-tooltip text="Chat with us"><ds-chat-launcher></ds-chat-launcher></ds-tooltip>`).
 *
 * With `trigger="hover"` (default) it opens while the wrapped element is hovered
 * or focused, and Escape closes it. With `trigger="manual"` the `open` attribute
 * alone decides (a greeting next to a launcher). `placement` is logical:
 * `start` and `end` follow the text direction. `arrow` adds a small pointer
 * toward the wrapped element, drawn in the gap between them.
 *
 * Look, from tokens only: `tone` (`inverse`, `surface`, `brand`), `shape`
 * (`rounded`, `bubble`, `pill`), `size` (`sm`, `md`), `outline` (a thin stroke;
 * the arrow then takes the stroke colour) and `elevation` (`none`, `low`,
 * `medium`, `high`).
 *
 * The bubble has `role="tooltip"`. `aria-describedby` cannot reach into a shadow
 * root, so the text is given to the wrapped element as its `ariaDescription`
 * (unless it already has one).
 *
 * @slot - The element the tooltip describes.
 * @csspart tooltip - The bubble.
 *
 * @tagname ds-tooltip
 */
export class DsTooltip extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        position: relative;
        display: inline-flex;
        vertical-align: middle;
      }
      .anchor {
        position: absolute;
        z-index: 1;
        display: flex;
        pointer-events: none;
      }
      .top,
      .bottom {
        inset-inline: 0;
        justify-content: center;
      }
      .top {
        inset-block-end: 100%;
        padding-block-end: var(--ds-spacing-s);
      }
      .bottom {
        inset-block-start: 100%;
        padding-block-start: var(--ds-spacing-s);
      }
      .start,
      .end {
        inset-block: 0;
        align-items: center;
      }
      .start {
        inset-inline-end: 100%;
        padding-inline-end: var(--ds-spacing-s);
      }
      .end {
        inset-inline-start: 100%;
        padding-inline-start: var(--ds-spacing-s);
      }
      /* Never narrower than its text: above or below a small element the bubble overflows it evenly (centred), up to the max size. */
      .tooltip {
        position: relative;
        flex-shrink: 0;
        inline-size: max-content;
        max-inline-size: calc(var(--ds-spacing-xxxl) * 8);
        padding-block: var(--ds-spacing-xs);
        padding-inline: var(--ds-spacing-s);
        border-radius: var(--ds-radius-medium);
        background-color: var(--ds-color-foreground-1);
        color: var(--ds-color-surface-card);
        box-shadow: var(--ds-shadow-8);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-200);
        font-weight: var(--ds-font-weight-regular);
        line-height: var(--ds-line-height-200);
        text-align: start;
        opacity: 0;
        transition: opacity var(--ds-motion-duration-fast) var(--ds-motion-easing-standard);
      }
      :host([open]) .tooltip {
        opacity: 1;
      }
      :host([tone='surface']) .tooltip {
        background-color: var(--ds-color-surface-card);
        color: var(--ds-color-foreground-1);
      }
      :host([tone='brand']) .tooltip {
        background-color: var(--ds-color-brand-background);
        color: var(--ds-color-foreground-on-brand);
      }
      :host([size='md']) .tooltip {
        padding-block: var(--ds-spacing-s);
        padding-inline: var(--ds-spacing-l);
        font-size: var(--ds-font-size-300);
        line-height: var(--ds-line-height-300);
      }
      :host([shape='pill']) .tooltip {
        border-radius: var(--ds-radius-circular);
      }
      :host([shape='bubble']) .tooltip {
        border-radius: var(--ds-radius-xlarge);
      }
      /* The small corner is the one nearest the wrapped element, at the block end. */
      :host([shape='bubble']) .start .tooltip {
        border-end-end-radius: var(--ds-radius-small);
      }
      :host([shape='bubble']) .end .tooltip {
        border-end-start-radius: var(--ds-radius-small);
      }
      :host([outline]) .tooltip {
        border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-1);
      }
      :host([elevation='none']) .tooltip {
        box-shadow: none;
      }
      :host([elevation='low']) .tooltip {
        box-shadow: var(--ds-shadow-4);
      }
      :host([elevation='high']) .tooltip {
        box-shadow: var(--ds-shadow-16);
      }
      /* The arrow sits entirely outside the bubble, in the anchor's gap, so it never covers the text. */
      :host([arrow]) .tooltip::after {
        content: '';
        position: absolute;
        background-color: var(--ds-color-foreground-1);
      }
      :host([arrow][tone='surface']) .tooltip::after {
        background-color: var(--ds-color-surface-card);
      }
      :host([arrow][tone='brand']) .tooltip::after {
        background-color: var(--ds-color-brand-background);
      }
      /* With an outline the arrow is drawn in the stroke colour, so it stays visible on a matching page. */
      :host([arrow][outline]) .tooltip::after {
        background-color: var(--ds-color-stroke-1);
      }
      :host([arrow]) .top .tooltip::after,
      :host([arrow]) .bottom .tooltip::after {
        inset-inline: 0;
        inline-size: var(--ds-spacing-s);
        block-size: var(--ds-spacing-xs);
        margin-inline: auto;
      }
      :host([arrow]) .top .tooltip::after {
        inset-block-start: 100%;
        clip-path: polygon(0 0, 100% 0, 50% 100%);
      }
      :host([arrow]) .bottom .tooltip::after {
        inset-block-end: 100%;
        clip-path: polygon(50% 0, 100% 100%, 0 100%);
      }
      :host([arrow]) .start .tooltip::after,
      :host([arrow]) .end .tooltip::after {
        inset-block: 0;
        inline-size: var(--ds-spacing-xs);
        block-size: var(--ds-spacing-s);
        margin-block: auto;
      }
      /* Points toward the inline end (at the wrapped element); mirrored in right-to-left text. */
      :host([arrow]) .start .tooltip::after {
        inset-inline-start: 100%;
        clip-path: polygon(0 0, 100% 50%, 0 100%);
      }
      :host([arrow]) .end .tooltip::after {
        inset-inline-end: 100%;
        clip-path: polygon(100% 0, 100% 100%, 0 50%);
      }
      :host([arrow]:dir(rtl)) .start .tooltip::after,
      :host([arrow]:dir(rtl)) .end .tooltip::after {
        transform: scaleX(-1);
      }
      @media (prefers-reduced-motion: reduce) {
        .tooltip {
          transition: none;
        }
      }
    `,
  ];

  @property() accessor text = '';
  @property({ reflect: true }) accessor placement: TooltipPlacement = 'top';
  @property({ reflect: true }) accessor trigger: TooltipTrigger = 'hover';
  @property({ type: Boolean, reflect: true }) accessor open = false;
  /** A small pointer toward the wrapped element. */
  @property({ type: Boolean, reflect: true }) accessor arrow = false;
  /** Colours, from tokens. */
  @property({ reflect: true }) accessor tone: TooltipTone = 'inverse';
  /** Corner style, from the radius tokens. */
  @property({ reflect: true }) accessor shape: TooltipShape = 'rounded';
  /** Text size and padding. */
  @property({ reflect: true }) accessor size: TooltipSize = 'sm';
  /** A thin stroke around the bubble. */
  @property({ type: Boolean, reflect: true }) accessor outline = false;
  /** Shadow, from the shadow tokens (`medium`: `shadow.8`). */
  @property({ reflect: true }) accessor elevation: TooltipElevation = 'medium';

  /** The element whose `ariaDescription` this tooltip set (cleared again when it changes). */
  #described: Element | null = null;

  constructor() {
    super();
    this.addEventListener('pointerenter', () => this.#show());
    this.addEventListener('pointerleave', () => this.#hide());
    this.addEventListener('focusin', () => this.#show());
    this.addEventListener('focusout', () => this.#hide());
    this.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.open && this.trigger === 'hover') {
        this.open = false;
        event.stopPropagation();
      }
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#describe(null);
  }

  #show(): void {
    if (this.trigger === 'hover' && this.text) this.open = true;
  }

  #hide(): void {
    if (this.trigger === 'hover') this.open = false;
  }

  #describe(target: Element | null): void {
    if (this.#described && this.#described !== target && this.#described.ariaDescription === this.#lastText) {
      this.#described.ariaDescription = null;
    }
    this.#described = target;
    if (target && (!target.ariaDescription || target.ariaDescription === this.#lastText)) target.ariaDescription = this.text || null;
    this.#lastText = this.text;
  }

  #lastText = '';

  readonly #onSlotChange = (event: Event): void => {
    const [first] = (event.target as HTMLSlotElement).assignedElements({ flatten: true });
    this.#describe(first ?? null);
  };

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('text') && this.#described) this.#describe(this.#described);
  }

  protected override render(): TemplateResult {
    return html`<slot @slotchange=${this.#onSlotChange}></slot>
      <span class="anchor ${this.placement}" ?hidden=${!this.text}
        ><span part="tooltip" class="tooltip" role="tooltip" aria-hidden=${this.open ? 'false' : 'true'}>${this.text}</span></span
      >`;
  }
}
