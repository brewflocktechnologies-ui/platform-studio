import { css, type CSSResult } from 'lit';

/**
 * The brand gradient: `color.brand.background` → `color.brand.background-gradient-mid` →
 * `color.brand.background-gradient-end`. Both later stops default to the brand fill, so it is
 * flat until a design system authors them. `direction` defaults to `gradient.brand.angle`;
 * a component whose layout is banded top to bottom (the welcome card) passes `to bottom`.
 *
 * The contrast gate checks `color.foreground.on-brand` against every stop.
 *
 * The 1.3.0 tokens carry their derive rule as a `var()` fallback, so a version published before
 * 1.3.0 (and not yet recompiled) still gets a valid gradient rather than none at all.
 */
export const brandGradient = (direction: CSSResult = css`calc(var(--ds-gradient-brand-angle, 180) * 1deg)`): CSSResult => css`linear-gradient(
  ${direction},
  var(--ds-color-brand-background),
  var(--ds-color-brand-background-gradient-mid, var(--ds-color-brand-background)),
  var(--ds-color-brand-background-gradient-end)
)`;
