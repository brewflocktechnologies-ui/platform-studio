import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import type { IconName } from '../../base/icon-glyphs.ts';
import type { HeroAvatar, WelcomeHeroAlign, WelcomeHeroHeadingSize } from '../../molecules/welcome-hero/ds-welcome-hero.ts';
import type { WelcomeCardFill, WelcomeCardLayout } from './ds-welcome-card.ts';
import { props } from '../../../.storybook/props.ts';
import { previewWelcomeColors, WELCOME_COLORS_CLASS, welcomeColorArgTypes, type WelcomeColorArgs } from '../../../.storybook/welcome-colors.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

/** `WelcomeColorArgs`: story only, the Customisation page's welcome colours (custom ones override the brand tokens on the card). */
interface Args extends WelcomeColorArgs {
  layout: WelcomeCardLayout;
  fill: WelcomeCardFill;
  align: WelcomeHeroAlign;
  icon: IconName | '';
  headingSize: WelcomeHeroHeadingSize;
  clamp: boolean;
  heading: string;
  description: string;
  startHeading: string;
  replyTime: string;
  startLabel: string;
  startIcon: IconName;
  avatars: HeroAvatar[];
  avatarsLabel: string;
}

const team: HeroAvatar[] = [{ name: 'Ada Lovelace' }, { name: 'Grace Hopper' }, { name: 'Alan Turing' }];

const meta = {
  title: 'Organisms/Welcome card',
  component: 'ds-welcome-card',
  args: {
    layout: 'card',
    fill: 'gradient',
    welcomePreset: '',
    welcomeColors: 'system',
    align: 'start',
    icon: '',
    headingSize: 'md',
    clamp: false,
    heading: 'Hi there 👋',
    description: 'Ask us anything, or share your feedback.',
    startHeading: 'Start a conversation',
    replyTime: 'Typically replies in 5 minutes',
    startLabel: 'Send us a message',
    startIcon: 'send',
    avatars: team,
    avatarsLabel: 'Our support team',
  },
  argTypes: {
    layout: { control: 'inline-radio', options: ['card', 'plain', 'boxed'] },
    fill: { control: 'inline-radio', options: ['gradient', 'solid'], description: 'gradient: the layered brand gradient. solid: one plain brand colour.', table: { category: 'Background' } },
    ...welcomeColorArgTypes({ table: { category: 'Background' } }),
    align: { control: 'inline-radio', options: ['start', 'center'] },
    icon: {
      control: { type: 'select', labels: { '': 'None' } },
      options: ['', 'message-circle', 'message-square', 'chat-lines', 'help-circle', 'sparkles', 'heart'],
      description: 'Shown in the logo’s place while the logo slot is empty.',
    },
    headingSize: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    clamp: { description: 'Heading at most three lines and description at most two, ending in …' },
    startHeading: { description: 'The card layout only.', if: { arg: 'layout', eq: 'card' } },
    startIcon: { control: 'select', options: ['send', 'chat-lines', 'message-circle', 'message-square', 'sparkles'] },
  },
  parameters: { actions: { handles: ['ds-start', 'ds-close'] } },
  decorators: [withActions],
  render: (args) => {
    previewWelcomeColors(args);
    return html`<div class="story-panel">
      <ds-welcome-card class=${WELCOME_COLORS_CLASS} ${props(args)}><span slot="footer">Powered by Acme</span></ds-welcome-card>
    </div>`;
  },
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** The start button asks to start (ds-start) and the close button to close the panel (ds-close). */
const startsAndCloses: Story['play'] = async ({ canvasElement, args }) => {
  const card = host(canvasElement, 'ds-welcome-card');
  const onStart = spyOn(card, 'ds-start');
  const onClose = spyOn(card, 'ds-close');
  await expect(await findByRole(canvasElement, 'heading', { name: args.heading })).toBeVisible();
  // The plain layout puts the reply time inside the start button, so its name starts with the label.
  const start = await findByRole(canvasElement, 'button', { name: new RegExp(`^${args.startLabel}`) });
  await userEvent.click(start);
  await expect(onStart).toHaveBeenCalledOnce();
  await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Close chat' }));
  await expect(onClose).toHaveBeenCalledOnce();
};

/** The card on one solid brand fill (no gradient). */
export const Default: Story = { play: startsAndCloses };

/** The chat platform's `normal` card: the hero and one large start button with the reply time inside. */
export const Plain: Story = {
  args: { layout: 'plain', icon: 'message-circle', startIcon: 'chat-lines' },
  play: async (context) => {
    const { canvasElement, args } = context;
    await expect(await findByRole(canvasElement, 'button', { name: `${args.startLabel} ${args.replyTime}` })).toBeVisible();
    await startsAndCloses(context);
  },
};

/** The chat platform's `glassy` card: the logo on the brand fill, then the text and a large start button on a glass panel the gradient shows through. */
export const Boxed: Story = {
  args: { layout: 'boxed', align: 'center', icon: 'message-circle', headingSize: 'lg', startIcon: 'chat-lines' },
  play: startsAndCloses,
};

/** One plain brand colour: no gradient, sheens or wave. */
export const Solid: Story = {
  args: { fill: 'solid' },
  play: startsAndCloses,
};

/** Long copy cut after three heading lines and two description lines. */
export const Clamped: Story = {
  args: {
    clamp: true,
    heading: 'Hi there 👋 Questions about pricing, plans, invoices or your account? We are here to help with all of it',
    description: 'Our support team answers every message, usually within a few minutes during working hours, and by the next morning otherwise.',
  },
};
