import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';

/** ds-chat-footer has no properties: its content is slotted. These controls edit that content. */
interface Args {
  text: string;
  linkLabel: string;
}

const meta = {
  title: 'Molecules/Chat footer',
  component: 'ds-chat-footer',
  args: { text: 'Powered by', linkLabel: 'Acme' },
  render: ({ text, linkLabel }) =>
    html`<div class="story-stack"><ds-chat-footer>${text} <a href="#">${linkLabel}</a></ds-chat-footer></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};
