import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Theme scale names defined in `styles.css` (`@theme inline`). tailwind-merge
 * must know them to tell `text-300` (size) from `text-foreground-1` (colour) and
 * `border-thin` (width) from `border-stroke-1` (colour). A test keeps this in
 * sync with the stylesheet.
 */
export const themeScales = {
  spacing: ['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl', 'control-x', 'control', 'control-small', 'input'],
  radius: ['small', 'medium', 'large', 'xlarge', 'circular', 'control', 'input', 'surface'],
  text: ['200', '300', '400', '500', '600', '700'],
  leading: ['200', '300', '400', '600'],
  'font-weight': ['regular', 'medium', 'semibold', 'bold'],
  shadow: ['2', '4', '8', '16', 'card'],
} as const;

/** Custom token utilities from `styles.css` (`@utility`), grouped so later classes win. */
export const tokenUtilities = {
  'border-w': [{ border: ['thin'] }],
  'border-w-t': [{ 'border-t': ['thin'] }],
  'border-w-b': [{ 'border-b': ['thin'] }],
  indicator: [{ indicator: ['brand', 'danger'] }],
} as const;

const twMerge = extendTailwindMerge<keyof typeof tokenUtilities>({
  extend: { theme: themeScales, classGroups: tokenUtilities },
});

/** shadcn's `cn`: conditional classes, with later Tailwind classes overriding conflicting earlier ones. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
