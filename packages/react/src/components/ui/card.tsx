import { cva } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../../lib/utils.ts';

const cardHeaderVariants = cva('flex items-start justify-between gap-m px-l pt-l', {
  variants: { padding: { normal: '', none: 'pb-m' } },
  defaultVariants: { padding: 'normal' },
});

const cardBodyVariants = cva('min-w-0 flex-auto', {
  variants: { padding: { normal: 'p-l', none: 'p-0' } },
  defaultVariants: { padding: 'normal' },
});

export interface CardProps extends Omit<ComponentProps<'div'>, 'title'> {
  /** Card heading, rendered as `<h{headingLevel}>`. */
  title?: ReactNode;
  /** Heading level of the title, to fit the page outline. Defaults to 3. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** Secondary line under the title. */
  subtitle?: ReactNode;
  /** Controls rendered at the end of the header. */
  actions?: ReactNode;
  /** Content rendered in a footer region below the body. */
  footer?: ReactNode;
  /** Body padding. Defaults to `normal`. */
  padding?: 'none' | 'normal';
}

/** The one React Card: a token-styled surface with optional header (title, subtitle, actions) and footer. */
function Card({
  title,
  subtitle,
  actions,
  footer,
  padding = 'normal',
  headingLevel = 3,
  className,
  children,
  ...props
}: Readonly<CardProps>) {
  const Heading = `h${headingLevel}` as const;
  const hasHeading = title != null || subtitle != null;
  const hasHeader = hasHeading || actions != null;

  return (
    <div
      data-slot="card"
      data-padding={padding}
      className={cn(
        'flex min-w-0 flex-col overflow-hidden bg-surface-card text-foreground-1 border-thin border-stroke-2 rounded-surface shadow-card font-base text-300',
        className,
      )}
      {...props}
    >
      {hasHeader ? (
        <div data-slot="card-header" className={cardHeaderVariants({ padding })}>
          {hasHeading ? (
            <div data-slot="card-heading" className="flex min-w-0 flex-col gap-xxs">
              {title != null ? (
                <Heading data-slot="card-title" className="text-400 font-semibold text-foreground-1">
                  {title}
                </Heading>
              ) : null}
              {subtitle != null ? (
                <p data-slot="card-description" className="text-200 text-foreground-2">
                  {subtitle}
                </p>
              ) : null}
            </div>
          ) : null}
          {actions != null ? (
            <div data-slot="card-action" className="flex shrink-0 items-center gap-s">
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      {children != null ? (
        <div data-slot="card-content" className={cardBodyVariants({ padding })}>
          {children}
        </div>
      ) : null}
      {footer != null ? (
        <div
          data-slot="card-footer"
          className="flex flex-wrap items-center justify-end gap-s px-l py-m border-t-thin border-stroke-2 bg-background-2"
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}

export { Card };
