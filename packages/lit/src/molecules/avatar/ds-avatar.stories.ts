import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { Presence } from '../../atoms/status-dot/ds-status-dot.ts';
import type { AvatarSize } from './ds-avatar.ts';
import { props, showcase } from '../../../.storybook/props.ts';

interface Args {
  name: string;
  src: string;
  decorative: boolean;
  size: AvatarSize;
  presence: Presence | '';
  presenceLabel: string;
}

const meta = {
  title: 'Molecules/Avatar',
  component: 'ds-avatar',
  args: { name: 'Ada Lovelace', src: '', decorative: false, size: 'medium', presence: '', presenceLabel: '' },
  argTypes: {
    size: { control: 'inline-radio', options: ['small', 'medium', 'large'] },
    presence: { control: 'inline-radio', options: ['', 'online', 'away', 'busy', 'offline'] },
  },
  render: (args) => html`<ds-avatar ${props(args)}></ds-avatar>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

export const Initials: Story = {};

export const Names: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    ${['Ada Lovelace', 'Grace Hopper', 'Alan Turing', 'Support'].map((name) => html`<ds-avatar name=${name}></ds-avatar>`)}
  </div>`,
};

export const SizesAndPresence: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    <ds-avatar name="Ada Lovelace" size="small" presence="online" presence-label="Online"></ds-avatar>
    <ds-avatar name="Grace Hopper" presence="away" presence-label="Away"></ds-avatar>
    <ds-avatar name="Alan Turing" size="large" presence="busy" presence-label="Busy"></ds-avatar>
    <ds-avatar name="Support" size="large" presence="offline" presence-label="Offline"></ds-avatar>
  </div>`,
};
