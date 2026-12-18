'use client';

import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva } from 'class-variance-authority';
import { useEffect, type ComponentProps, type ReactNode } from 'react';
import { cn } from '../../lib/utils.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle';
export type ButtonSize = 'small' | 'medium';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-s min-h-control min-w-control px-control-x',
    'border-thin border-transparent rounded-control',
    'font-base text-300 font-semibold whitespace-nowrap no-underline align-middle cursor-pointer select-none',
    'transition duration-120 motion-reduce:transition-none',
    // Two-tone focus ring, keyboard focus only. `outline-hidden` keeps a cue in forced-colours mode.
    'focus:outline-hidden focus-visible:focus-ring',
    'disabled:cursor-not-allowed disabled:bg-background-disabled disabled:border-stroke-disabled disabled:text-foreground-disabled',
    'aria-disabled:cursor-not-allowed aria-disabled:bg-background-disabled aria-disabled:border-stroke-disabled aria-disabled:text-foreground-disabled',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-brand text-on-brand hover:bg-brand-hover active:bg-brand-pressed',
        secondary:
          'bg-background-1 border-stroke-1 text-foreground-1 hover:bg-background-1-hover active:bg-background-1-pressed',
        subtle: [
          'bg-transparent text-brand-foreground hover:bg-background-subtle-hover active:bg-background-1-pressed',
          'disabled:bg-transparent disabled:border-transparent aria-disabled:bg-transparent aria-disabled:border-transparent',
        ],
      },
      size: {
        small: 'min-h-control-small min-w-control-small px-s gap-xs text-200',
        medium: '',
      },
      fullWidth: {
        true: 'flex w-full',
        false: '',
      },
      iconOnly: {
        true: 'p-0',
        false: '',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'medium', fullWidth: false, iconOnly: false },
  },
);

export interface ButtonProps extends ComponentProps<'button'> {
  /** Visual emphasis. Defaults to `secondary`. */
  variant?: ButtonVariant;
  /** Control size. Defaults to `medium`. */
  size?: ButtonSize;
  /** Leading icon. Decorative: give the button a text label or `aria-label`. */
  icon?: ReactNode;
  /** Stretch to the width of the container. */
  fullWidth?: boolean;
}

const hasContent = (node: ReactNode) => node !== undefined && node !== null && node !== false;

/**
 * The one React Button. Base UI supplies the behaviour (native `<button>`,
 * `type="button"` by default, disabled handling); canonical tokens supply the
 * shape, colour and density of the active design system.
 */
function Button({ variant = 'secondary', size = 'medium', icon, fullWidth = false, className, children, ...props }: Readonly<ButtonProps>) {
  const iconOnly = hasContent(icon) && !hasContent(children);
  const unnamed = iconOnly && !props['aria-label'] && !props['aria-labelledby'];
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' && unnamed) {
      console.warn('[ds] Button: an icon-only button needs an accessible name (aria-label or aria-labelledby).');
    }
  }, [unnamed]);
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, fullWidth, iconOnly }), className)}
      {...props}
    >
      {hasContent(icon) ? (
        <span
          data-slot="button-icon"
          aria-hidden="true"
          className="inline-flex shrink-0 items-center justify-center text-400 leading-none [&>svg]:size-em [&>svg]:fill-current"
        >
          {icon}
        </span>
      ) : null}
      {hasContent(children) ? (
        <span data-slot="button-label" className="overflow-hidden text-ellipsis">
          {children}
        </span>
      ) : null}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
