import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import type { GreetInputLayout } from './ds-greet-input.ts';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

interface Args {
  layout: GreetInputLayout;
  placeholder: string;
}

const meta = {
  title: 'Molecules/Greet input',
  component: 'ds-greet-input',
  args: { layout: 'joined', placeholder: 'Write your message…' },
  argTypes: { layout: { control: 'inline-radio', options: ['joined', 'separated'] } },
  parameters: { actions: { handles: ['ds-greet-submit', 'ds-draft-change'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-stack"><ds-greet-input ${props(args)}></ds-greet-input></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/**
 * Each story submits once: user-event keeps its own copy of a field's value and does not see the component clear a field
 * inside a shadow root, so a second typed message would be appended to the first.
 */
export const Joined: Story = {
  // Enter submits the trimmed text (ds-greet-submit) and clears the field; every edit reports the draft.
  play: async ({ canvasElement }) => {
    const greet = host(canvasElement, 'ds-greet-input');
    const onSubmit = spyOn(greet, 'ds-greet-submit');
    const onDraft = spyOn(greet, 'ds-draft-change');
    const field = await findByRole(canvasElement, 'textbox', { name: 'Message' });
    await userEvent.type(field, '  Hello  ');
    await expect(onDraft).toHaveBeenLastCalledWith({ text: '  Hello  ' });
    await userEvent.keyboard('{Enter}');
    await expect(onSubmit).toHaveBeenCalledOnce();
    await expect(onSubmit).toHaveBeenCalledWith({ text: 'Hello' });
    await expect(field).toHaveValue('');
  },
};

export const Separated: Story = {
  args: { layout: 'separated' },
  // The send button outside the pill submits too.
  play: async ({ canvasElement }) => {
    const onSubmit = spyOn(host(canvasElement, 'ds-greet-input'), 'ds-greet-submit');
    await userEvent.type(await findByRole(canvasElement, 'textbox', { name: 'Message' }), 'Pricing?');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Send' }));
    await expect(onSubmit).toHaveBeenCalledOnce();
    await expect(onSubmit).toHaveBeenCalledWith({ text: 'Pricing?' });
  },
};
