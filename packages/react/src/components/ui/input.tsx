import { Input as InputPrimitive } from '@base-ui/react/input';
import { cva } from 'class-variance-authority';
import { useId, type ComponentProps } from 'react';
import { cn } from '../../lib/utils.ts';

const inputVariants = cva(
  [
    'w-full min-h-input px-control-x bg-background-1 text-foreground-1',
    'border-thin border-stroke-1 border-b-stroke-accessible rounded-input',
    'text-300 font-regular focus:outline-hidden transition duration-120 motion-reduce:transition-none',
    'placeholder:text-foreground-3 hover:border-stroke-accessible',
    // Accent indicator on focus: brand stroke plus a thickened bottom edge.
    'focus:border-stroke-1 focus:border-b-brand-stroke focus:indicator-brand',
    'disabled:cursor-not-allowed disabled:bg-background-disabled disabled:border-stroke-disabled disabled:text-foreground-disabled',
  ],
  {
    variants: {
      invalid: {
        true: 'border-danger-border hover:border-danger-border focus:border-danger-border focus:indicator-danger',
        false: '',
      },
    },
    defaultVariants: { invalid: false },
  },
);

export interface InputProps extends ComponentProps<'input'> {
  /** Visible label, associated with the input via `htmlFor`. */
  label: string;
  /** Helper text shown under the field (hidden while an error is shown). */
  hint?: string;
  /** Error message. Marks the field `aria-invalid` and is announced via `aria-describedby`. */
  error?: string;
}

/**
 * The one React text Input: label, control (Base UI) and hint or error, wired
 * for assistive technology. `className` applies to the field wrapper.
 *
 * The hint or error is the control's description (`aria-describedby`), so it is
 * read when the field is focused. The message area is a polite live region that
 * is always in the tree (`display: contents`, so it adds no layout), so an error
 * appearing while the user is elsewhere is announced once, without `role="alert"`
 * interrupting or announcing it twice.
 */
function Input({
  label,
  hint,
  error,
  id,
  className,
  disabled,
  required,
  'aria-describedby': describedByProp,
  'aria-invalid': ariaInvalidProp,
  ...props
}: Readonly<InputProps>) {
  const generatedId = useId();
  const inputId = id ?? `ds-input-${generatedId}`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const invalid = Boolean(error);
  const showHint = Boolean(hint) && !invalid;
  const describedBy =
    [describedByProp, showHint ? hintId : null, invalid ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div
      data-slot="field"
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      className={cn('flex min-w-0 flex-col gap-xs font-base', className)}
    >
      <label
        data-slot="field-label"
        htmlFor={inputId}
        className={cn('text-300 font-semibold text-foreground-1', disabled && 'text-foreground-disabled')}
      >
        {label}
        {required ? (
          <span data-slot="field-required" aria-hidden="true" className="text-danger-foreground">
            {' *'}
          </span>
        ) : null}
      </label>
      <InputPrimitive
        {...props}
        data-slot="input"
        id={inputId}
        // cn resolves the invalid overrides (e.g. border-danger-border replaces border-b-stroke-accessible).
        className={cn(inputVariants({ invalid }))}
        disabled={disabled}
        required={required}
        // An error always marks the field invalid; without one the caller may still flag it.
        aria-invalid={invalid ? true : ariaInvalidProp}
        aria-describedby={describedBy}
      />
      <div data-slot="field-message" aria-live="polite" className="contents">
        {showHint ? (
          <p
            data-slot="field-hint"
            id={hintId}
            className={cn('text-200 text-foreground-3', disabled && 'text-foreground-disabled')}
          >
            {hint}
          </p>
        ) : null}
        {invalid ? (
          <p data-slot="field-error" id={errorId} className="text-200 text-danger-foreground">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export { Input, inputVariants };
