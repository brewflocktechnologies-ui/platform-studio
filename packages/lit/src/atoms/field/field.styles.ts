/**
 * Text field styles (label, control, hint, error), shared by `ds-input` and
 * `ds-textarea`. Height, radius and the accent underline weight all come from
 * the design system's canonical tokens.
 */
import { css } from 'lit';

export const fieldStyles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--ds-spacing-xs);
    min-inline-size: 0;
    font-family: var(--ds-font-family-base);
  }

  .label {
    color: var(--ds-color-foreground-1);
    font-size: var(--ds-font-size-300);
    font-weight: var(--ds-font-weight-semibold);
    line-height: var(--ds-line-height-300);
  }

  .required {
    color: var(--ds-color-status-danger-foreground);
  }

  .control {
    display: block;
    inline-size: 100%;
    min-block-size: var(--ds-size-input-height);
    margin: 0;
    padding-block: 0;
    padding-inline: var(--ds-spacing-control-padding-x);
    background-color: var(--ds-color-background-1);
    color: var(--ds-color-foreground-1);
    border: var(--ds-stroke-width-thin) solid var(--ds-color-stroke-1);
    border-block-end-color: var(--ds-color-stroke-accessible);
    border-radius: var(--ds-radius-input);
    font-family: inherit;
    font-size: var(--ds-font-size-300);
    font-weight: var(--ds-font-weight-regular);
    line-height: var(--ds-line-height-300);
    letter-spacing: normal;
    text-align: start;
    outline: none;
    transition:
      border-color var(--ds-motion-duration-fast) var(--ds-motion-easing-standard),
      box-shadow var(--ds-motion-duration-fast) var(--ds-motion-easing-standard);
  }

  textarea.control {
    padding-block: var(--ds-spacing-s);
    resize: block;
  }

  .control::placeholder {
    color: var(--ds-color-foreground-3);
    opacity: 1;
  }

  .control:hover {
    border-color: var(--ds-color-stroke-accessible);
  }

  /* Accent underline on focus: brand stroke, a thicker block-end edge drawn as
     an inset shadow so layout never shifts. */
  .control:focus,
  .control:focus-visible {
    border-color: var(--ds-color-stroke-1);
    border-block-end-color: var(--ds-color-brand-stroke);
    box-shadow: inset 0 calc(-1 * var(--ds-stroke-width-thick)) 0 0 var(--ds-color-brand-stroke);
  }

  .hint,
  .error {
    margin: 0;
    font-size: var(--ds-font-size-200);
    line-height: var(--ds-line-height-200);
  }

  .hint {
    color: var(--ds-color-foreground-3);
  }

  .error {
    color: var(--ds-color-status-danger-foreground);
  }

  /* invalid */
  .invalid .control,
  .invalid .control:hover {
    border-color: var(--ds-color-status-danger-border);
  }
  .invalid .control:focus,
  .invalid .control:focus-visible {
    border-color: var(--ds-color-status-danger-border);
    box-shadow: inset 0 calc(-1 * var(--ds-stroke-width-thick)) 0 0 var(--ds-color-status-danger-border);
  }

  /* disabled */
  .control:disabled {
    background-color: var(--ds-color-background-disabled);
    border-color: var(--ds-color-stroke-disabled);
    color: var(--ds-color-foreground-disabled);
    cursor: not-allowed;
  }
  .disabled .label,
  .disabled .hint {
    color: var(--ds-color-foreground-disabled);
  }

  @media (prefers-reduced-motion: reduce) {
    .control {
      transition: none;
    }
  }
`;
