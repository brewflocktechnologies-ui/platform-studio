/**
 * Presentational pieces shared by the Studio forms: native controls that
 * @ds/react has no component for (select, textarea, file, colour, checkbox),
 * styled with the same token utilities as its Input.
 */
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@ds/react';
import type { ActionState } from '../../server/studio/validation';

export const idleState: ActionState = { status: 'idle' };

export const controlClass = cn(
  'min-h-input w-full rounded-input border-thin border-stroke-1 bg-background-1 px-control-x text-300 text-foreground-1',
  'focus:outline-hidden focus-visible:focus-ring disabled:cursor-not-allowed disabled:text-foreground-disabled',
);

/** The outcome of the last submit, announced politely (always in the tree so changes are read). */
export function FormStatus({ state }: Readonly<{ state: ActionState }>) {
  return (
    <output
      // Focus target after a rejected submission with no invalid field.
      tabIndex={-1}
      className={cn('block text-300', state.status === 'error' ? 'text-danger-foreground' : 'text-success-foreground')}
      data-testid="form-status"
    >
      {state.message}
    </output>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  /** Renders the control with the ids that wire the label, hint and error to it. */
  children: (control: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode;
}

/** Label, control, hint and error, wired for assistive technology. */
export function Field({ label, hint, error, children }: Readonly<FieldProps>) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex min-w-0 flex-col gap-xs">
      <label htmlFor={id} className="text-300 font-semibold text-foreground-1">
        {label}
      </label>
      {children({ id, ...(describedBy ? { 'aria-describedby': describedBy } : {}), ...(error ? { 'aria-invalid': true as const } : {}) })}
      {hint ? (
        <p id={`${id}-hint`} className="text-200 text-foreground-3">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-200 text-danger-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SelectField({
  label,
  hint,
  error,
  options,
  ...props
}: Omit<ComponentProps<'select'>, 'children'> & { label: string; hint?: string; error?: string; options: readonly { value: string; label: string }[] }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <select {...props} {...control} className={controlClass}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** A checkbox with its label beside it. */
export function CheckboxField({ label, hint, error, ...props }: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode; hint?: string; error?: string }) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-xs">
      <div className="flex items-start gap-s">
        <input
          {...props}
          id={id}
          type="checkbox"
          className="mt-xxs size-em shrink-0 accent-brand focus-visible:focus-ring"
          aria-describedby={describedBy || undefined}
          aria-invalid={error ? true : undefined}
        />
        <label htmlFor={id} className="text-300 text-foreground-1">
          {label}
        </label>
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-200 text-foreground-3">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-200 text-danger-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The one table style of the Studio page: muted header over a hairline, hairline rows. Wide tables scroll inside their card. */
export const tableClass = 'w-full text-300';
export const headRowClass = 'border-b-thin border-stroke-2 text-200 text-foreground-3';
export const headCellClass = 'px-m py-xs text-start font-medium';
export const rowClass = 'border-t-thin border-stroke-2 align-top';
export const cellClass = 'px-m py-s';

/** An inline link: body-coloured text, the accent only in its underline. */
export const linkClass = 'text-foreground-1 underline decoration-brand underline-offset-4 hover:text-brand-foreground focus-visible:focus-ring';
/** A link that is an action: a bordered pill, like a secondary button. */
export const linkButtonClass =
  'inline-flex items-center rounded-control border-thin border-stroke-1 bg-surface-card px-m py-xs text-300 font-medium text-foreground-1 no-underline whitespace-nowrap hover:border-brand focus-visible:focus-ring';

export function TableScroll({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="overflow-x-auto rounded-surface border-thin border-stroke-2">{children}</div>;
}

const badgeTones = {
  success: 'bg-success-background text-success-foreground border-success-border',
  neutral: 'bg-background-2 text-foreground-1 border-stroke-2',
  danger: 'bg-danger-background text-danger-foreground border-danger-border',
  warning: 'bg-warning-background text-warning-foreground border-warning-border',
};

export function Badge({ tone, children }: Readonly<{ tone: keyof typeof badgeTones; children: ReactNode }>) {
  return <span className={cn('inline-block whitespace-nowrap rounded-control border-thin px-s text-200 font-semibold', badgeTones[tone])}>{children}</span>;
}

/** A titled group within a card. */
export function Panel({ id, title, children, ...props }: Readonly<Omit<ComponentProps<'section'>, 'title'> & { id: string; title: ReactNode }>) {
  return (
    <section {...props} aria-labelledby={id} className="flex flex-col gap-m rounded-surface border-thin border-stroke-2 p-l">
      <h3 id={id} className="text-300 font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A small colour sample beside a value; decorative (the value is always shown as text). */
export function Swatch({ value }: Readonly<{ value: string }>) {
  return (
    <span className="inline-flex items-center gap-xs font-monospace text-200">
      <span aria-hidden="true" className="inline-block size-em rounded-small border-thin border-stroke-1" style={{ backgroundColor: value }} />
      {value}
    </span>
  );
}
