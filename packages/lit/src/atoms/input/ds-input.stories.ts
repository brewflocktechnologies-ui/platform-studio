import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { inactiveHint } from '../../../.storybook/a11y.ts';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';
import type { DsInput } from './ds-input.ts';

interface Args {
  label: string;
  hint: string;
  error: string;
  placeholder: string;
  required: boolean;
  disabled: boolean;
}

const meta = {
  title: 'Atoms/Input',
  component: 'ds-input',
  args: { label: 'Email', hint: 'We never share it.', error: '', placeholder: 'name@example.com', required: false, disabled: false },
  parameters: { actions: { handles: ['ds-input', 'ds-change'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-stack"><ds-input ${props(args)}></ds-input></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Typing fires ds-input with the value on every edit; leaving the field fires ds-change once. */
export const Playground: Story = {
  play: async ({ canvasElement, args, step }) => {
    const input = host<DsInput>(canvasElement, 'ds-input');
    const onInput = spyOn(input, 'ds-input');
    const onChange = spyOn(input, 'ds-change');
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await step('Type: one ds-input per edit', async () => {
      await userEvent.type(field, 'ada@example.com');
      await expect(field).toHaveValue('ada@example.com');
      await expect(onInput).toHaveBeenCalledTimes('ada@example.com'.length);
      await expect(onInput).toHaveBeenLastCalledWith({ value: 'ada@example.com' });
      await expect(input.value).toBe('ada@example.com');
    });
    // The browser fires the native `change` when a user leaves an edited field; user-event cannot leave a field inside a
    // shadow root, so the story fires it as the browser would.
    await step('Commit (native change): ds-change with the value', async () => {
      field.dispatchEvent(new Event('change', { bubbles: true }));
      await expect(onChange).toHaveBeenCalledOnce();
      await expect(onChange).toHaveBeenCalledWith({ value: 'ada@example.com' });
    });
    await expect(field).toHaveAccessibleDescription(args.hint);
  },
};

/** An error replaces the hint as the description, marks the control invalid and is announced (role="alert"). */
export const Invalid: Story = {
  args: { error: 'Enter a valid email address.' },
  play: async ({ canvasElement, args }) => {
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(args.error);
    await expect(await findByRole(canvasElement, 'alert')).toHaveTextContent(args.error);
    // The error is also the field's validity message, so a form will not submit it.
    const input = host<DsInput>(canvasElement, 'ds-input');
    await expect(input.checkValidity()).toBe(false);
    await expect(input.validationMessage).toBe(args.error);
  },
};

/** Required: the control is required and the field is invalid (valueMissing) until it has a value. */
export const Required: Story = {
  args: { required: true },
  play: async ({ canvasElement, args }) => {
    const input = host<DsInput>(canvasElement, 'ds-input');
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await expect(field).toBeRequired();
    await expect(input.validity.valueMissing).toBe(true);
    await userEvent.type(field, 'a');
    await expect(input.validity.valueMissing).toBe(false);
  },
};

/** The hint of a disabled field is exempt from contrast (inactive control); the Accessibility panel skips it. */
export const Disabled: Story = {
  args: { disabled: true },
  parameters: inactiveHint('ds-input'),
  play: async ({ canvasElement, args }) => {
    const input = host<DsInput>(canvasElement, 'ds-input');
    const onInput = spyOn(input, 'ds-input');
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await expect(field).toBeDisabled();
    await userEvent.type(field, 'x', { pointerEventsCheck: 0 });
    await expect(field).toHaveValue('');
    await expect(onInput).not.toHaveBeenCalled();
  },
};
