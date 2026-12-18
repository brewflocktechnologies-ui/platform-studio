import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, queryAllByRole, spyOn } from '../../../.storybook/play.ts';

interface Args {
  label: string;
  replies: string[];
}

const meta = {
  title: 'Molecules/Quick replies',
  component: 'ds-quick-replies',
  args: { label: 'Suggested replies', replies: ['Billing', 'Change my plan', 'Talk to a person'] },
  parameters: { actions: { handles: ['ds-quick-reply'] } },
  decorators: [withActions],
  render: (args) => html`<ds-quick-replies ${props(args)}></ds-quick-replies>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** A labelled group with one button per reply: a click or Enter fires ds-quick-reply with the reply. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const onReply = spyOn(host(canvasElement, 'ds-quick-replies'), 'ds-quick-reply');
    const group = await findByRole(canvasElement, 'group', { name: args.label });
    await expect(queryAllByRole(group, 'button')).toHaveLength(args.replies.length);
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Change my plan' }));
    await expect(onReply).toHaveBeenLastCalledWith({ value: 'Change my plan' });
    (await findByRole(canvasElement, 'button', { name: 'Talk to a person' })).focus();
    await userEvent.keyboard('{Enter}');
    await expect(onReply).toHaveBeenCalledTimes(2);
    await expect(onReply).toHaveBeenLastCalledWith({ value: 'Talk to a person' });
  },
};
