/**
 * Accessibility-panel parameters shared by stories (addon-a11y; rules set in preview.ts).
 *
 * A disabled field's hint is text of an inactive control, which WCAG 1.4.3 exempts from
 * contrast; axe can't tell, since the hint sits outside the control. Same exclusion as the
 * lab parity suite (apps/lab/e2e/parity.spec.ts).
 */
export const inactiveHint = (tag: string) => ({ a11y: { context: { exclude: [{ fromShadowDom: [tag, '[part="hint"]'] }] } } });
