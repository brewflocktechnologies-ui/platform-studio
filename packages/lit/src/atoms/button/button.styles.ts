/**
 * Button styles, shared by `ds-button` and `ds-icon-button`. Every value is a
 * canonical token, so the design system decides shape, colour and density.
 * The inner `<button part="control">` carries the visuals, not `:host`, so
 * page rules on the tag can't restyle it.
 */
import { css } from 'lit';

export const buttonStyles = css`
  :host {
    display: inline-flex;
    vertical-align: middle;
  }
  :host([full-width]) {
    display: flex;
    inline-size: 100%;
  }

  .control {
    display: inline-flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: center;
    gap: var(--ds-spacing-s);
    min-block-size: var(--ds-size-control-height);
    min-inline-size: var(--ds-size-control-height);
    margin: 0;
    padding-block: 0;
    padding-inline: var(--ds-spacing-control-padding-x);
    border: var(--ds-stroke-width-thin) solid transparent;
    border-radius: var(--ds-radius-control);
    font-family: var(--ds-font-family-base);
    font-size: var(--ds-font-size-300);
    font-weight: var(--ds-font-weight-semibold);
    line-height: var(--ds-line-height-300);
    letter-spacing: normal;
    text-transform: none;
    white-space: nowrap;
    text-decoration: none;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color var(--ds-motion-duration-fast) var(--ds-motion-easing-standard),
      border-color var(--ds-motion-duration-fast) var(--ds-motion-easing-standard),
      color var(--ds-motion-duration-fast) var(--ds-motion-easing-standard),
      box-shadow var(--ds-motion-duration-fast) var(--ds-motion-easing-standard);
  }

  .small {
    min-block-size: calc(var(--ds-size-control-height) - var(--ds-spacing-s));
    min-inline-size: calc(var(--ds-size-control-height) - var(--ds-spacing-s));
    padding-inline: var(--ds-spacing-s);
    gap: var(--ds-spacing-xs);
    font-size: var(--ds-font-size-200);
    line-height: var(--ds-line-height-200);
  }

  .icon-only {
    padding-inline: 0;
  }

  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: var(--ds-font-size-400);
    line-height: 1;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* primary */
  .primary {
    background-color: var(--ds-color-brand-background);
    color: var(--ds-color-foreground-on-brand);
  }
  .primary:hover {
    background-color: var(--ds-color-brand-background-hover);
  }
  .primary:active {
    background-color: var(--ds-color-brand-background-pressed);
  }

  /* secondary */
  .secondary {
    background-color: var(--ds-color-background-1);
    border-color: var(--ds-color-stroke-1);
    color: var(--ds-color-foreground-1);
  }
  .secondary:hover {
    background-color: var(--ds-color-background-1-hover);
  }
  .secondary:active {
    background-color: var(--ds-color-background-1-pressed);
  }

  /* subtle */
  .subtle {
    background-color: transparent;
    color: var(--ds-color-brand-foreground);
  }
  .subtle:hover {
    background-color: var(--ds-color-background-subtle-hover);
  }
  .subtle:active {
    background-color: var(--ds-color-background-1-pressed);
  }

  /* focus: two-tone ring visible on any surface */
  .control:focus {
    outline: none;
  }
  .control:focus-visible {
    outline: var(--ds-focus-width) solid var(--ds-color-focus-stroke-outer);
    outline-offset: var(--ds-stroke-width-thin);
    box-shadow: inset 0 0 0 var(--ds-stroke-width-thin) var(--ds-color-focus-stroke-inner);
  }

  /* disabled (all variants) */
  .control:disabled {
    background-color: var(--ds-color-background-disabled);
    border-color: var(--ds-color-stroke-disabled);
    color: var(--ds-color-foreground-disabled);
    cursor: not-allowed;
  }
  .subtle:disabled {
    background-color: transparent;
    border-color: transparent;
  }

  @media (prefers-reduced-motion: reduce) {
    .control {
      transition: none;
    }
  }
`;
