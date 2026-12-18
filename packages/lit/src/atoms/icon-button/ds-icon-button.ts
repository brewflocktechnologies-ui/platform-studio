import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { DsButton } from '../button/ds-button.ts';

/**
 * Icon-only button (`<ds-icon-button label="Close">`). The `label` is required:
 * it is the inner button's accessible name, since the icon is decorative.
 * Shares the button's styles, variants, sizes and form behaviour.
 *
 * @slot - The icon.
 *
 * @tagname ds-icon-button
 */
export class DsIconButton extends DsButton {
  /** Accessible name (required). */
  @property() accessor label = '';

  protected override get accessibleLabel(): string {
    return this.label;
  }

  protected override get iconOnly(): boolean {
    return true;
  }

  protected override renderContent(): TemplateResult {
    return html`<span class="icon" part="icon" aria-hidden="true"><slot></slot></span>`;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('label') && !this.label.trim()) {
      console.error('<ds-icon-button> needs a non-empty `label`: it is the accessible name of an icon-only button.', this);
    }
  }
}
