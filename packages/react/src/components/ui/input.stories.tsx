import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Input } from './input.tsx';

const meta = {
  title: 'Components/Input',
  component: Input,
  // The native callbacks a form uses: spies, so the Actions panel logs them and play functions can assert them.
  args: { label: 'Full name', placeholder: 'Ada Lovelace', onChange: fn(), onFocus: fn(), onBlur: fn() },
  decorators: [(Story) => <div style={{ maxWidth: 'calc(var(--ds-spacing-xxxl) * 11)' }}>{Story()}</div>],
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Typing calls `onChange` once per edit; focus and leaving call `onFocus` and `onBlur`. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const input = within(canvasElement).getByRole('textbox', { name: args.label });
    await userEvent.type(input, 'Ada');
    await expect(input).toHaveValue('Ada');
    await expect(args.onFocus).toHaveBeenCalledOnce();
    await expect(args.onChange).toHaveBeenCalledTimes(3);
    await userEvent.tab();
    await expect(args.onBlur).toHaveBeenCalledOnce();
  },
};

export const WithHint: Story = {
  args: { label: 'Workspace URL', placeholder: 'acme', hint: 'Lowercase letters, numbers and dashes only.' },
  play: async ({ canvasElement, args }) => {
    const input = within(canvasElement).getByRole('textbox', { name: args.label });
    await expect(input).toHaveAccessibleDescription(args.hint);
    await expect(input).not.toHaveAttribute('aria-invalid');
  },
};

export const WithError: Story = {
  args: {
    label: 'Email',
    type: 'email',
    defaultValue: 'ada@',
    hint: 'We never share your email.',
    error: 'Enter a valid email address.',
  },
  // The error replaces the hint as the description and marks the field invalid; editing does not clear it (the form does).
  play: async ({ canvasElement, args }) => {
    const input = within(canvasElement).getByRole('textbox', { name: args.label });
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(args.error);
    await expect(within(canvasElement).queryByText(args.hint ?? '')).toBeNull();
    await userEvent.type(input, 'example.com');
    await expect(input).toHaveValue('ada@example.com');
    await expect(args.onChange).toHaveBeenCalledTimes('example.com'.length);
  },
};

export const Required: Story = {
  args: { label: 'Company', required: true, hint: 'Shown on invoices.' },
  play: async ({ canvasElement, args }) => {
    const input = within(canvasElement).getByRole<HTMLInputElement>('textbox', { name: args.label });
    await expect(input).toBeRequired();
    await expect(input.validity.valueMissing).toBe(true);
    await userEvent.type(input, 'Acme');
    await expect(input.validity.valueMissing).toBe(false);
  },
};

/**
 * A disabled field's hint is text of an inactive control, which WCAG 1.4.3 exempts from contrast; axe can't tell,
 * since the hint sits outside the control, so the Accessibility panel skips it (as the lab parity suite does).
 */
export const Disabled: Story = {
  args: { label: 'Plan', defaultValue: 'Enterprise', disabled: true, hint: 'Contact sales to change plan.' },
  parameters: { a11y: { context: { exclude: ['[data-slot="field-hint"]'] } } },
  play: async ({ canvasElement, args }) => {
    const input = within(canvasElement).getByRole('textbox', { name: args.label });
    await expect(input).toBeDisabled();
    await userEvent.type(input, 'x', { pointerEventsCheck: 0 });
    await expect(input).toHaveValue('Enterprise');
    await expect(args.onChange).not.toHaveBeenCalled();
    await expect(args.onFocus).not.toHaveBeenCalled();
  },
};
