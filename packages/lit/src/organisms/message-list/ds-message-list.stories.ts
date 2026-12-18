import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { props } from '../../../.storybook/props.ts';

interface Args {
  label: string;
}

const meta = {
  title: 'Organisms/Message list',
  component: 'ds-message-list',
  args: { label: 'Messages' },
  render: (args) => html`<div class="story-panel">
    <ds-message-list ${props(args)}>
      <ds-message-bubble author="Support" time="09:41">Hi! How can we help today?</ds-message-bubble>
      <ds-message-bubble sender="own" author="You" time="09:42">Where can I change my plan?</ds-message-bubble>
      <ds-message-bubble author="Support" time="09:42">Under Settings, then Billing. Want me to walk you through it?</ds-message-bubble>
      <ds-typing-indicator label="Support is typing"></ds-typing-indicator>
    </ds-message-list>
  </div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Conversation: Story = {};
