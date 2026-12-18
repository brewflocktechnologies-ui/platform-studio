import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { MessageDelivery, MessageSender } from './ds-message-bubble.ts';
import { props, showcase } from '../../../.storybook/props.ts';

interface Args {
  sender: MessageSender;
  author: string;
  time: string;
  delivery: MessageDelivery;
  text: string;
}

const meta = {
  title: 'Molecules/Message bubble',
  component: 'ds-message-bubble',
  args: { sender: 'other', author: 'Support', time: '09:41', delivery: '', text: 'Hi! How can we help today?' },
  argTypes: {
    sender: { control: 'inline-radio', options: ['own', 'other', 'system'] },
    delivery: { control: 'inline-radio', options: ['', 'sending', 'sent', 'delivered', 'read'] },
  },
  // `text` is the message (slot content); every other control is a property of ds-message-bubble.
  render: (args) => html`<div class="story-stack"><ds-message-bubble ${props(args)}>${args.text}</ds-message-bubble></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Other: Story = {};
export const Own: Story = { args: { sender: 'own', author: 'You', text: 'Where can I change my plan?', delivery: 'read' } };
export const System: Story = { args: { sender: 'system', text: 'Ada joined the chat' } };

/** Delivery ticks, an avatar beside the other side's last message, and an attachment. */
export const Thread: Story = {
  parameters: showcase,
  render: () => html`<div class="story-stack">
    <ds-message-bubble sender="system">Today</ds-message-bubble>
    <!-- Message text keeps its whitespace (pre-wrap), so it starts right after the avatar. -->
    <ds-message-bubble sender="other" author="Ada" time="09:40"
      ><ds-avatar slot="avatar" name="Ada Lovelace" size="small" decorative></ds-avatar>Here is the invoice you asked for.</ds-message-bubble
    >
    <ds-message-bubble sender="own" author="You" time="09:41" delivery="sent">Thanks!</ds-message-bubble>
    <ds-message-bubble sender="own" author="You" time="09:41" delivery="delivered">Can I pay by card?</ds-message-bubble>
    <ds-message-bubble sender="own" author="You" time="09:42" delivery="read">Found it, all good.</ds-message-bubble>
  </div>`,
};
