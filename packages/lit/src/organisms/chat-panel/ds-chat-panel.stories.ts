import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { props, showcase } from '../../../.storybook/props.ts';

interface Args {
  open: boolean;
  expanded: boolean;
  label: string;
}

const meta = {
  title: 'Organisms/Chat panel',
  component: 'ds-chat-panel',
  args: { open: true, expanded: false, label: 'Chat with Acme' },
  render: (args) => html`<ds-chat-panel ${props(args)}>
    <ds-chat-header slot="header" heading="Acme support" status="Online" presence="online" expandable></ds-chat-header>
    <ds-message-list label="Conversation">
      <ds-message-bubble sender="system">Today</ds-message-bubble>
      <ds-message-bubble sender="other" author="Support" time="09:41">Hi! How can we help today?</ds-message-bubble>
      <ds-message-bubble sender="own" author="You" time="09:42" delivery="read">Where can I change my plan?</ds-message-bubble>
    </ds-message-list>
    <ds-chat-composer slot="composer" placeholder="Write a message…" attachments emoji></ds-chat-composer>
    <ds-chat-footer slot="footer">Powered by <a href="#">Acme</a></ds-chat-footer>
  </ds-chat-panel>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** The shell with header, messages, composer and footer slotted in. Toggle `open` to see the transition. */
export const Conversation: Story = {};
export const Expanded: Story = { args: { expanded: true } };

/** A popup in the `overlay` slot, over the bottom of the body. */
export const WithMenu: Story = {
  parameters: showcase,
  render: () => html`<ds-chat-panel open label="Chat with Acme">
    <ds-chat-header slot="header" heading="Acme support"></ds-chat-header>
    <ds-message-list label="Conversation">
      <ds-message-bubble sender="other" author="Support">Need a hand?</ds-message-bubble>
    </ds-message-list>
    <ds-menu slot="overlay" open label="Attach">
      <ds-menu-item value="image"><ds-icon slot="icon" name="image"></ds-icon>Send an image</ds-menu-item>
      <ds-menu-item value="screenshot"><ds-icon slot="icon" name="camera"></ds-icon>Add screenshot</ds-menu-item>
    </ds-menu>
    <ds-chat-composer slot="composer" attachments></ds-chat-composer>
  </ds-chat-panel>`,
};
