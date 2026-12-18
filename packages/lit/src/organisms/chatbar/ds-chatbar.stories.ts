import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html, nothing } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent, waitFor } from 'storybook/test';
import type { AttentionMotion } from '../../base/attention.ts';
import type { IconName } from '../../base/icon-glyphs.ts';
import type { BadgeTone } from '../../atoms/badge/ds-badge.ts';
import type { LauncherBadgePlacement } from '../../molecules/chat-launcher/ds-chat-launcher.ts';
import type { ChatbarAlign, ChatbarFill, ChatbarLayout, ChatbarShape, ChatbarSize, ChatbarTone } from './ds-chatbar.ts';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

interface Args {
  layout: ChatbarLayout;
  open: boolean;
  unread: number;
  icon: IconName | '';
  size: ChatbarSize;
  shape: ChatbarShape;
  tone: ChatbarTone;
  align: ChatbarAlign;
  fill: ChatbarFill;
  flat: boolean;
  hideOnOpen: boolean;
  truncate: boolean;
  hoverZoom: boolean;
  attention: AttentionMotion;
  badgePlacement: LauncherBadgePlacement;
  badgeTone: BadgeTone;
  badgePulse: boolean;
  badgeMax: number;
  badgeDot: boolean;
  text: string;
  supporting: string;
}

const onBar = { arg: 'layout', eq: 'bar' };
const onCard = { arg: 'layout', eq: 'card' };

const meta = {
  title: 'Organisms/Chatbar',
  component: 'ds-chatbar',
  args: {
    layout: 'bar',
    open: false,
    unread: 0,
    icon: '',
    size: 'md',
    shape: 'tab',
    tone: 'surface',
    align: 'start',
    fill: 'solid',
    flat: false,
    hideOnOpen: false,
    truncate: false,
    hoverZoom: false,
    attention: 'none',
    badgePlacement: 'top-end',
    badgeTone: 'danger',
    badgePulse: false,
    badgeMax: 99,
    badgeDot: false,
    text: 'Questions? Chat with us',
    supporting: '',
  },
  argTypes: {
    icon: {
      control: { type: 'select', labels: { '': 'Default (bar: message-circle, card: none)' } },
      options: ['', 'message-circle', 'message-square', 'chat-lines', 'help-circle', 'sparkles', 'heart', 'phone'],
    },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    shape: { control: 'inline-radio', options: ['tab', 'pill'], if: onBar },
    tone: { control: 'inline-radio', options: ['surface', 'brand'], if: onCard },
    align: { control: 'inline-radio', options: ['start', 'center'], if: onCard },
    fill: { control: 'inline-radio', options: ['solid', 'gradient'], description: 'The bar, and the card with tone brand.' },
    truncate: { description: 'The bar text on one line, ending in an ellipsis when the bar is too narrow.', if: onBar },
    attention: { control: 'inline-radio', options: ['none', 'pulse', 'bounce', 'float', 'wiggle'], description: 'A short motion on the icon while closed (three plays; none under reduced motion).' },
    badgePlacement: { control: 'inline-radio', options: ['top-end', 'top-start', 'bottom-end', 'bottom-start'] },
    badgeTone: { control: 'inline-radio', options: ['danger', 'brand', 'info', 'success'] },
  },
  parameters: { actions: { handles: ['ds-open-change'] } },
  decorators: [withActions],
  // `text` is the bar text or card heading and `supporting` the card's second line (slot content);
  // every other control is a property of ds-chatbar.
  render: (args) => html`<div class="story-tooltip-stage">
    <ds-chatbar ${props(args)}
      >${args.text}${args.supporting ? html`<span slot="text">${args.supporting}</span>` : nothing}</ds-chatbar
    >
  </div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** A toggle: click and Enter flip it, with aria-expanded and ds-open-change. */
export const Bar: Story = {
  play: async ({ canvasElement, args }) => {
    const onOpenChange = spyOn(host(canvasElement, 'ds-chatbar'), 'ds-open-change');
    const button = await findByRole(canvasElement, 'button', { name: new RegExp(args.text.replace('?', String.raw`\?`)), expanded: false });
    await userEvent.click(button);
    await expect(onOpenChange).toHaveBeenLastCalledWith({ open: true });
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'true'));
    await userEvent.keyboard('{Enter}');
    await expect(onOpenChange).toHaveBeenLastCalledWith({ open: false });
  },
};
/** The unread count is part of the button's name ("2 unread"). */
export const BarWithUnread: Story = {
  args: { unread: 2 },
  play: async ({ canvasElement }) => {
    await expect(await findByRole(canvasElement, 'button', { name: /2 unread/ })).toBeVisible();
  },
};
/** A narrow bar: the text stays on one line and ends in an ellipsis; the bar grows a little on hover. */
export const Truncated: Story = {
  args: { truncate: true, hoverZoom: true, text: 'Questions about pricing, plans or your account? Chat with us' },
  render: (args) => html`<div class="story-tooltip-stage">
    <ds-chatbar ${props(args)} class="story-narrow-bar">${args.text}</ds-chatbar>
  </div>`,
};
/** The chat platform's bar: a free-standing pill, text first and the icon at the end. */
export const Pill: Story = { args: { shape: 'pill', icon: 'chat-lines' } };

export const Card: Story = {
  args: { layout: 'card', text: 'Questions about your plan?', supporting: 'Our team usually replies in a few minutes.' },
  // The card is one button named by its heading and text.
  play: async ({ canvasElement, args }) => {
    const onOpenChange = spyOn(host(canvasElement, 'ds-chatbar'), 'ds-open-change');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: `${args.text} ${args.supporting}` }));
    await expect(onOpenChange).toHaveBeenCalledOnce();
    await expect(onOpenChange).toHaveBeenCalledWith({ open: true });
  },
};

/** The chat platform's card: brand fill, centred, an icon on top and a card-coloured button. */
export const BrandCard: Story = {
  args: { layout: 'card', tone: 'brand', align: 'center', icon: 'message-square', text: 'Questions about your plan?', supporting: '' },
};
