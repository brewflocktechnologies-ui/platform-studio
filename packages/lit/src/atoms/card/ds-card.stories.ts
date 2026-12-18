import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { props, showcase } from '../../../.storybook/props.ts';

interface Args {
  heading: string;
  subheading: string;
  padding: 'normal' | 'none';
}

const meta = {
  title: 'Atoms/Card',
  component: 'ds-card',
  args: { heading: 'Usage', subheading: 'This month', padding: 'normal' },
  argTypes: { padding: { control: 'inline-radio', options: ['normal', 'none'] } },
  render: (args) =>
    html`<div class="story-stack">
      <ds-card ${props(args)}>
        <ds-button slot="actions" variant="subtle" size="small">Details</ds-button>
        Every value on this card is a canonical token of the selected design system.
        <div slot="footer" class="story-row">
          <ds-button>Cancel</ds-button>
          <ds-button variant="primary">Save</ds-button>
        </div>
      </ds-card>
    </div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Playground: Story = {};

export const Form: Story = {
  parameters: showcase,
  render: () => html`<div class="story-stack">
    <ds-card heading="Profile" subheading="Visible to your team">
      <div class="story-stack">
        <ds-input label="Name" required></ds-input>
        <ds-textarea label="Bio" hint="A sentence or two."></ds-textarea>
      </div>
      <div slot="footer" class="story-row">
        <ds-button variant="primary">Save profile</ds-button>
      </div>
    </ds-card>
  </div>`,
};
