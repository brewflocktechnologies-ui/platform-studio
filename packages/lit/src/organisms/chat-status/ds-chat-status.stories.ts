import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import type { ChatState } from './ds-chat-status.ts';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

interface Args {
  state: ChatState;
  position: number;
}

const meta = {
  title: 'Organisms/Chat status',
  component: 'ds-chat-status',
  args: { state: 'queued', position: 3 },
  argTypes: { state: { control: 'inline-radio', options: ['connecting', 'queued', 'sent', 'closed'] } },
  parameters: { actions: { handles: ['ds-start-new'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-panel"><ds-chat-status ${props(args)}></ds-chat-status></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** A polite status that reads the visitor's place in line. */
export const Queued: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(await findByRole(canvasElement, 'status')).toHaveTextContent(String(args.position));
  },
};
export const Connecting: Story = { args: { state: 'connecting' } };
export const Sent: Story = { args: { state: 'sent' } };
/** The chat has ended: "Start a new chat" asks for one (ds-start-new). */
export const Closed: Story = {
  args: { state: 'closed' },
  play: async ({ canvasElement }) => {
    const onStartNew = spyOn(host(canvasElement, 'ds-chat-status'), 'ds-start-new');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Start a new chat' }));
    await expect(onStartNew).toHaveBeenCalledOnce();
  },
};
