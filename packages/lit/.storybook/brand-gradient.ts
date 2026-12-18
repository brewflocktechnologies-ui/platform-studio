/**
 * Story-only preview of the brand gradient tokens.
 *
 * A real component never takes the gradient from a prop: the design system sets
 * `color.brand.background-gradient-mid`, `color.brand.background-gradient-end` and
 * `gradient.brand.angle` (in the Studio), and every launcher and welcome card of the tenant follows.
 * These controls write preview values as token declarations on `.story-brand-gradient`, through the
 * engine's validated `adoptStyles`, and leave the system's own value for any control left empty.
 */
import type { InputType } from 'storybook/internal/types';
import { adoptStyles, embedDeclarations } from '@ds/engine/embed';
import type { CanonicalTokenMap } from '@ds/tokens';

export interface BrandGradientArgs {
  gradientMid?: string;
  gradientEnd?: string;
  gradientAngle?: number;
}

/** Put this class on the stage element whose brand gradient the controls preview. */
export const BRAND_GRADIENT_CLASS = 'story-brand-gradient';

/** The three controls, in `table` (a Controls category, plus any `if`). */
export function brandGradientArgTypes(extra: Pick<InputType, 'table' | 'if'>): Record<keyof BrandGradientArgs, InputType> {
  return {
    gradientMid: {
      name: 'Gradient middle colour',
      control: 'color',
      description: 'Story only: previews `color.brand.background-gradient-mid`. Empty: the design system value.',
      ...extra,
    },
    gradientEnd: {
      name: 'Gradient end colour',
      control: 'color',
      description: 'Story only: previews `color.brand.background-gradient-end`. Empty: the design system value.',
      ...extra,
    },
    gradientAngle: {
      name: 'Gradient angle',
      control: { type: 'range', min: 0, max: 360, step: 15 },
      description: 'Story only: previews `gradient.brand.angle` in degrees (180: top to bottom). Empty: the design system value.',
      ...extra,
    },
  };
}

/** Writes the controls' values as token declarations on `.story-brand-gradient`. */
export function previewBrandGradient({ gradientMid, gradientEnd, gradientAngle }: BrandGradientArgs): void {
  const tokens: Partial<CanonicalTokenMap> = {};
  if (gradientMid) tokens['color.brand.background-gradient-mid'] = gradientMid;
  if (gradientEnd) tokens['color.brand.background-gradient-end'] = gradientEnd;
  if (typeof gradientAngle === 'number') tokens['gradient.brand.angle'] = String(gradientAngle);
  let declarations = '';
  try {
    declarations = embedDeclarations(tokens).map(([name, value]) => `${name}: ${value};`).join(' ');
  } catch {
    // A value a CSS declaration cannot hold safely: show the system's own gradient.
  }
  adoptStyles(document, BRAND_GRADIENT_CLASS, `.${BRAND_GRADIENT_CLASS} { ${declarations} }`);
}
