import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';
import { attentionMotions, iconNames } from '../../index.ts';
import type {
  AttentionMotion,
  GreetDismissPlacement,
  GreetInputLayout,
  GreetInputPlacement,
  GreetMediaAlign,
  GreetMediaSize,
  GreetTextAlign,
  IconName,
} from '../../index.ts';

interface Args {
  open: boolean;
  heading: string;
  text: string;
  input: boolean;
  inputLayout?: GreetInputLayout;
  inputPlacement?: GreetInputPlacement;
  inputDelay?: number;
  placeholder?: string;
  icon?: IconName;
  mediaMotion?: AttentionMotion;
  mediaAlign?: GreetMediaAlign;
  mediaSize?: GreetMediaSize;
  textAlign?: GreetTextAlign;
  dismissPlacement?: GreetDismissPlacement;
}

const meta = {
  title: 'Organisms/Greet window',
  component: 'ds-greet-window',
  args: { open: true, heading: 'Need help with your order?', text: 'We are online and happy to help.', input: false },
  argTypes: {
    icon: { control: 'select', options: iconNames, description: 'Registry icon shown when the `media` slot is empty.' },
    mediaMotion: { control: 'select', options: attentionMotions, description: 'Plays a few times when the greeting opens; never under reduced motion.' },
    mediaAlign: { control: 'inline-radio', options: ['start', 'center', 'end'] },
    mediaSize: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    textAlign: { control: 'inline-radio', options: ['start', 'center', 'end'] },
    inputLayout: { control: 'inline-radio', options: ['joined', 'separated'], if: { arg: 'input' } },
    inputPlacement: { control: 'inline-radio', options: ['inside', 'below'], if: { arg: 'input' } },
    inputDelay: { control: { type: 'range', min: 0, max: 60, step: 0.5 }, if: { arg: 'input' } },
    placeholder: { control: 'text', if: { arg: 'input' } },
    dismissPlacement: { control: 'inline-radio', options: ['inside', 'outside'] },
  },
  parameters: { actions: { handles: ['ds-open', 'ds-dismiss', 'ds-greet-submit', 'ds-draft-change'] } },
  decorators: [withActions],
  render: (args) => html`<ds-greet-window ${props(args)}></ds-greet-window>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Its text opens the chat (ds-open); Dismiss asks to hide it (ds-dismiss). */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const greet = host(canvasElement, 'ds-greet-window');
    const onOpen = spyOn(greet, 'ds-open');
    const onDismiss = spyOn(greet, 'ds-dismiss');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: `${args.heading} ${args.text}` }));
    await expect(onOpen).toHaveBeenCalledOnce();
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Dismiss' }));
    await expect(onDismiss).toHaveBeenCalledOnce();
  },
};
/** A first-message field, so visitors can start typing straight away. */
export const WithInput: Story = {
  args: { input: true },
  play: async ({ canvasElement }) => {
    const greet = host(canvasElement, 'ds-greet-window');
    const onSubmit = spyOn(greet, 'ds-greet-submit');
    const onDraft = spyOn(greet, 'ds-draft-change');
    await userEvent.type(await findByRole(canvasElement, 'textbox', { name: 'Message' }), 'Hello{Enter}');
    await expect(onDraft).toHaveBeenCalledWith({ text: 'Hello' });
    await expect(onSubmit).toHaveBeenCalledOnce();
    await expect(onSubmit).toHaveBeenCalledWith({ text: 'Hello' });
  },
};
/**
 * The chat platform's greeting: centred, a larger icon, the close button above the card and the field
 * as its own pill below it, appearing two seconds after the greeting.
 */
export const ChatPlatformLook: Story = {
  args: {
    input: true,
    inputPlacement: 'below',
    inputDelay: 2,
    mediaAlign: 'center',
    mediaSize: 'lg',
    textAlign: 'center',
    dismissPlacement: 'outside',
  },
};
