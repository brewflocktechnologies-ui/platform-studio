import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, queryAllByRole, spyOn } from '../../../.storybook/play.ts';

interface Args {
  open: boolean;
  columns: 6 | 8;
}

const meta = {
  title: 'Molecules/Emoji picker',
  component: 'ds-emoji-picker',
  args: { open: true, columns: 6 },
  argTypes: { columns: { control: 'inline-radio', options: [6, 8] } },
  parameters: { actions: { handles: ['ds-emoji', 'ds-close'] } },
  decorators: [withActions],
  render: (args) => html`<ds-emoji-picker ${props(args)}></ds-emoji-picker>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Choosing an emoji fires ds-emoji with it; Escape asks to close (ds-close). */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const picker = host(canvasElement, 'ds-emoji-picker');
    const onEmoji = spyOn(picker, 'ds-emoji');
    const onClose = spyOn(picker, 'ds-close');
    const group = await findByRole(canvasElement, 'group', { name: 'Emoji' });
    const [, second] = queryAllByRole(group, 'button');
    await userEvent.click(second);
    await expect(onEmoji).toHaveBeenCalledOnce();
    await expect(onEmoji).toHaveBeenCalledWith({ emoji: second.textContent?.trim() });
    await userEvent.keyboard('{Escape}');
    await expect(onClose).toHaveBeenCalledOnce();
  },
};
