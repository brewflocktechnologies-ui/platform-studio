import { css, html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsElement } from '../../base/ds-element.ts';
import { iconGlyph, type IconName } from '../../base/icon-glyphs.ts';

/**
 * An icon from the design system's registry (`<ds-icon name="phone">`).
 *
 * It is 1em square and painted with `currentColor`, so the surrounding text's
 * size and colour tokens decide how it looks. Without a `label` it is decorative
 * (hidden from assistive technology); with one it is an image with that name.
 * Directional glyphs (`send`) mirror in right-to-left text.
 *
 * @csspart svg - The SVG element.
 *
 * @tagname ds-icon
 */
export class DsIcon extends DsElement {
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: inline-flex;
        flex-shrink: 0;
        align-items: center;
        justify-content: center;
        line-height: 1;
        vertical-align: middle;
      }
      .stroke {
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .fill {
        fill: currentColor;
        stroke: none;
      }
      .directional:dir(rtl) {
        transform: scaleX(-1);
      }
    `,
  ];

  /** Registry name, e.g. `phone`, `close`, `send` (see `iconNames`). */
  @property({ reflect: true }) accessor name: IconName | '' = '';
  /** Accessible name. Empty: the icon is decorative. */
  @property() accessor label = '';

  protected override render(): TemplateResult | typeof nothing {
    const glyph = iconGlyph(this.name);
    if (!glyph) return nothing;
    const classes = `${glyph.paint}${glyph.directional ? ' directional' : ''}`;
    return html`<svg
      part="svg"
      class=${classes}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      focusable="false"
      role=${this.label ? 'img' : nothing}
      aria-label=${this.label || nothing}
      aria-hidden=${this.label ? nothing : 'true'}
    >
      ${glyph.body}
    </svg>`;
  }
}
