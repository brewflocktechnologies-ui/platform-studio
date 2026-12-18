import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import type { Presence } from '../../atoms/status-dot/ds-status-dot.ts';
import { props, showcase } from '../../../.storybook/props.ts';
import { findByRole, host, queryByRole, spyOn } from '../../../.storybook/play.ts';

interface Args {
  heading: string;
  status: string;
  closeLabel: string;
  presence: Presence | '';
  expandable: boolean;
  expanded: boolean;
}

const meta = {
  title: 'Organisms/Chat header',
  component: 'ds-chat-header',
  args: { heading: 'Support', status: 'Typically replies in a few minutes', closeLabel: 'Close chat', presence: '', expandable: false, expanded: false },
  argTypes: { presence: { control: 'inline-radio', options: ['', 'online', 'away', 'busy', 'offline'] } },
  parameters: { actions: { handles: ['ds-close', 'ds-expand-toggle'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-stack"><ds-chat-header ${props(args)}></ds-chat-header></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** The close button only asks (ds-close): the page closes the panel. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const onClose = spyOn(host(canvasElement, 'ds-chat-header'), 'ds-close');
    await expect(await findByRole(canvasElement, 'heading', { name: args.heading })).toBeVisible();
    const expand = queryByRole(canvasElement, 'button', { name: args.expanded ? 'Collapse chat' : 'Expand chat' });
    if (args.expandable) await expect(expand).toBeVisible();
    else await expect(expand).toBeNull();
    await userEvent.click(await findByRole(canvasElement, 'button', { name: args.closeLabel }));
    await expect(onClose).toHaveBeenCalledOnce();
  },
};
export const WithoutStatus: Story = { args: { status: '' } };

/** Presence, the expand button and app-chosen actions (call, video, end chat, more). */
export const WithActions: Story = {
  parameters: showcase,
  // The expand button asks for the other state (ds-expand-toggle); the page sets `expanded`.
  play: async ({ canvasElement }) => {
    const onToggle = spyOn(host(canvasElement, 'ds-chat-header'), 'ds-expand-toggle');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Expand chat' }));
    await expect(onToggle).toHaveBeenCalledOnce();
    await expect(onToggle).toHaveBeenCalledWith({ expanded: true });
    await expect(await findByRole(canvasElement, 'button', { name: 'Voice call' })).toBeVisible();
  },
  render: () => html`<div class="story-stack">
    <ds-chat-header heading="Sarah from Acme" status="Online" presence="online" expandable>
      <ds-icon-button slot="actions" variant="subtle" label="Voice call"><ds-icon name="phone"></ds-icon></ds-icon-button>
      <ds-icon-button slot="actions" variant="subtle" label="Video call"><ds-icon name="video"></ds-icon></ds-icon-button>
      <ds-icon-button slot="actions" variant="subtle" label="More options"><ds-icon name="more-horizontal"></ds-icon></ds-icon-button>
    </ds-chat-header>
  </div>`,
};
