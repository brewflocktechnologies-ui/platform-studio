import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { SpinnerSize } from './ds-spinner.ts';
import { props, showcase } from '../../../.storybook/props.ts';

interface Args {
  size: SpinnerSize;
  label: string;
}

const meta = {
  title: 'Atoms/Spinner',
  component: 'ds-spinner',
  args: { size: 'medium', label: 'Connecting' },
  argTypes: { size: { control: 'inline-radio', options: ['small', 'medium', 'large'] } },
  render: (args) => html`<ds-spinner ${props(args)}></ds-spinner>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Playground: Story = {};

export const Sizes: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    <ds-spinner size="small"></ds-spinner>
    <ds-spinner size="medium"></ds-spinner>
    <ds-spinner size="large"></ds-spinner>
  </div>`,
};
