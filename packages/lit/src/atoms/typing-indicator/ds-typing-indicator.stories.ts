import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { props } from '../../../.storybook/props.ts';

interface Args {
  label: string;
}

const meta = {
  title: 'Atoms/Typing indicator',
  component: 'ds-typing-indicator',
  args: { label: 'Support is typing' },
  render: (args) => html`<ds-typing-indicator ${props(args)}></ds-typing-indicator>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};
