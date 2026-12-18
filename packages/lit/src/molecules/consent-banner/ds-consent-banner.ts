import { css, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { html } from 'lit/static-html.js';
import { DsElement, emit } from '../../base/ds-element.ts';
import { ScopedElementsMixin } from '../../base/scoped-elements.ts';
import { DsIcon } from '../../atoms/icon/ds-icon.ts';
import { DsIconButton } from '../../atoms/icon-button/ds-icon-button.ts';

/**
 * An informational note at the top of a conversation
 * (`<ds-consent-banner><span>By chatting you agree to our <a href="…">terms</a>.</span></ds-consent-banner>`),
 * on the info status tokens. `dismissible` adds a close button that fires
 * `ds-dismiss`; the app removes the banner. Wrap text that mixes in links in one
 * element, as above, so contrast checkers (axe) can tell the text's background.
 *
 * @slot - The notice.
 * @fires ds-dismiss - The close button was pressed.
 * @csspart banner - The banner.
 *
 * @tagname ds-consent-banner
 */
export class DsConsentBanner extends ScopedElementsMixin(DsElement) {
  static override readonly scopedElements = { 'ds-icon': DsIcon, 'ds-icon-button': DsIconButton };
  static override readonly styles = [
    DsElement.styles,
    css`
      :host {
        display: block;
      }
      .banner {
        display: flex;
        align-items: flex-start;
        gap: var(--ds-spacing-s);
        padding-block: var(--ds-spacing-s);
        padding-inline: var(--ds-spacing-m);
        border: var(--ds-stroke-width-thin) solid var(--ds-color-status-info-border);
        border-radius: var(--ds-radius-medium);
        background-color: var(--ds-color-status-info-background);
        color: var(--ds-color-status-info-foreground);
        font-family: var(--ds-font-family-base);
        font-size: var(--ds-font-size-200);
        line-height: var(--ds-line-height-200);
      }
      .info {
        flex-shrink: 0;
        font-size: var(--ds-font-size-400);
      }
      .text {
        flex: 1 1 auto;
        min-inline-size: 0;
        align-self: center;
      }
      ::slotted(a) {
        color: inherit;
        font-weight: var(--ds-font-weight-semibold);
      }
      .close::part(control) {
        min-block-size: var(--ds-spacing-xxl);
        min-inline-size: var(--ds-spacing-xxl);
        color: inherit;
      }
    `,
  ];

  @property({ type: Boolean }) accessor dismissible = true;
  @property({ attribute: 'dismiss-label' }) accessor dismissLabel = 'Dismiss';

  protected override render(): TemplateResult {
    const icon = this.scopedTag('ds-icon');
    const button = this.scopedTag('ds-icon-button');
    return html`<div part="banner" class="banner" role="note">
      <${icon} class="info" name="info"></${icon}>
      <span class="text"><slot></slot></span>
      ${this.dismissible
        ? html`<${button} class="close" variant="subtle" size="small" .label=${this.dismissLabel} @click=${() => emit(this, 'ds-dismiss', null)}
            ><${icon} name="close"></${icon}></${button}
          >`
        : nothing}
    </div>`;
  }
}
