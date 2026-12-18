import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { IconName } from '../../base/icon-glyphs.ts';
import type { HeroAvatar, WelcomeHeroAlign, WelcomeHeroHeadingSize, WelcomeHeroTone } from './ds-welcome-hero.ts';
import { props } from '../../../.storybook/props.ts';

interface Args {
  heading: string;
  description: string;
  tone: WelcomeHeroTone;
  align: WelcomeHeroAlign;
  icon: IconName | '';
  headingSize: WelcomeHeroHeadingSize;
  clamp: boolean;
  avatars: HeroAvatar[];
  avatarsLabel: string;
}

const team: HeroAvatar[] = [{ name: 'Ada Lovelace' }, { name: 'Grace Hopper' }, { name: 'Alan Turing' }];

const meta = {
  title: 'Molecules/Welcome hero',
  component: 'ds-welcome-hero',
  args: {
    heading: 'Hi there 👋',
    description: 'Ask us anything. We usually reply in a few minutes.',
    tone: 'brand',
    align: 'start',
    icon: '',
    headingSize: 'md',
    clamp: false,
    avatars: team,
    avatarsLabel: 'Our support team',
  },
  argTypes: {
    tone: { control: 'inline-radio', options: ['brand', 'surface'] },
    align: { control: 'inline-radio', options: ['start', 'center'] },
    icon: {
      control: { type: 'select', labels: { '': 'None' } },
      options: ['', 'message-circle', 'message-square', 'chat-lines', 'help-circle', 'sparkles', 'heart'],
      description: 'Shown in the logo’s place while the logo slot is empty.',
    },
    headingSize: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    clamp: { description: 'Heading at most three lines and description at most two, ending in …' },
  },
  render: (args) => html`<div class=${args.tone === 'brand' ? 'story-brand-panel' : 'story-stack'}>
    <ds-welcome-hero ${props(args)}></ds-welcome-hero>
  </div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** On the brand fill, as inside the welcome card. */
export const OnBrand: Story = {};
export const OnSurface: Story = { args: { tone: 'surface' } };
/** Centred, with an icon in the logo's place. */
export const Centred: Story = { args: { align: 'center', icon: 'message-circle', headingSize: 'lg' } };
