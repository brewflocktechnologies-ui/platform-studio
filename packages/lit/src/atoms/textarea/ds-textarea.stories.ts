import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { inactiveHint } from '../../../.storybook/a11y.ts';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';
import type { DsTextarea } from './ds-textarea.ts';

interface Args {
  label: string;
  hint: string;
  error: string;
  rows: number;
  disabled: boolean;
}

const meta = {
  title: 'Atoms/Textarea',
  component: 'ds-textarea',
  args: { label: 'Message', hint: 'Markdown is not supported.', error: '', rows: 3, disabled: false },
  parameters: { actions: { handles: ['ds-input', 'ds-change'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-stack"><ds-textarea ${props(args)}></ds-textarea></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Enter inserts a newline (it never submits); ds-input reports each edit and ds-change the committed value. */
export const Playground: Story = {
  play: async ({ canvasElement, args }) => {
    const textarea = host<DsTextarea>(canvasElement, 'ds-textarea');
    const onInput = spyOn(textarea, 'ds-input');
    const onChange = spyOn(textarea, 'ds-change');
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await userEvent.type(field, 'Hello{Enter}there');
    await expect(textarea.value).toBe('Hello\nthere');
    await expect(onInput).toHaveBeenLastCalledWith({ value: 'Hello\nthere' });
    // The native `change` the browser fires on leaving the edited field (user-event cannot leave a shadow-root field).
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await expect(onChange).toHaveBeenCalledOnce();
    await expect(onChange).toHaveBeenCalledWith({ value: 'Hello\nthere' });
  },
};

/** An error replaces the hint as the description and marks the control invalid. */
export const Invalid: Story = {
  args: { error: 'Write at least one sentence.' },
  play: async ({ canvasElement, args }) => {
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(args.error);
  },
};

/** The hint of a disabled field is exempt from contrast (inactive control); the Accessibility panel skips it. */
export const Disabled: Story = {
  args: { disabled: true },
  parameters: inactiveHint('ds-textarea'),
  play: async ({ canvasElement, args }) => {
    const onInput = spyOn(host(canvasElement, 'ds-textarea'), 'ds-input');
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await expect(field).toBeDisabled();
    await userEvent.type(field, 'x', { pointerEventsCheck: 0 });
    await expect(onInput).not.toHaveBeenCalled();
  },
};
