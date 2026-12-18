import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { BadgeTone } from './ds-badge.ts';
import { props, showcase } from '../../../.storybook/props.ts';

interface Args {
  count: number;
  max: number;
  tone: BadgeTone;
  dot: boolean;
  pulse: boolean;
  label: string;
}

const meta = {
  title: 'Atoms/Badge',
  component: 'ds-badge',
  args: { count: 3, max: 99, tone: 'danger', dot: false, pulse: false, label: '3 unread messages' },
  argTypes: { tone: { control: 'inline-radio', options: ['danger', 'brand', 'info', 'success'] } },
  render: (args) => html`<ds-badge ${props(args)}></ds-badge>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Playground: Story = {};

export const Tones: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    <ds-badge count="3" tone="danger"></ds-badge>
    <ds-badge count="12" tone="brand"></ds-badge>
    <ds-badge count="7" tone="info"></ds-badge>
    <ds-badge count="1" tone="success"></ds-badge>
    <ds-badge count="250"></ds-badge>
  </div>`,
};

export const Dots: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    <ds-badge dot tone="danger" label="New"></ds-badge>
    <ds-badge dot tone="brand"></ds-badge>
    <ds-badge dot tone="info"></ds-badge>
    <ds-badge dot tone="success"></ds-badge>
  </div>`,
};
