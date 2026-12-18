import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { iconNames, type IconName } from '../../base/icon-glyphs.ts';
import { props, showcase } from '../../../.storybook/props.ts';

interface Args {
  name: IconName;
  label: string;
}

const meta = {
  title: 'Atoms/Icon',
  component: 'ds-icon',
  args: { name: 'message-circle', label: '' },
  argTypes: { name: { control: 'select', options: iconNames } },
  render: (args) => html`<div class="story-icon-grid"><figure><ds-icon ${props(args)}></ds-icon></figure></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Playground: Story = {};

/** Every glyph in the registry, in the current text colour and size. */
export const Gallery: Story = {
  parameters: showcase,
  render: () => html`<div class="story-icon-grid">
    ${iconNames.map((name) => html`<figure><ds-icon name=${name}></ds-icon><figcaption>${name}</figcaption></figure>`)}
  </div>`,
};
