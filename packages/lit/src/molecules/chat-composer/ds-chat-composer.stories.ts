import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { props } from '../../../.storybook/props.ts';
import { deepActiveElement, findByRole, host, spyOn } from '../../../.storybook/play.ts';

interface Args {
  label: string;
  sendLabel: string;
  placeholder: string;
  disabled: boolean;
  busy: boolean;
  attachments: boolean;
  emoji: boolean;
}

const meta = {
  title: 'Molecules/Chat composer',
  component: 'ds-chat-composer',
  args: { label: 'Message', sendLabel: 'Send', placeholder: 'Write a message…', disabled: false, busy: false, attachments: false, emoji: false },
  parameters: { actions: { handles: ['ds-send', 'ds-draft-change', 'ds-attach', 'ds-emoji-toggle'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-stack"><ds-chat-composer ${props(args)}></ds-chat-composer></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/**
 * Send is disabled until there is text; Enter sends the trimmed text (ds-send) and clears the field, Shift+Enter adds a
 * line, and every edit reports the draft (ds-draft-change).
 */
export const Default: Story = {
  play: async ({ canvasElement, args, step }) => {
    const composer = host(canvasElement, 'ds-chat-composer');
    const onSend = spyOn(composer, 'ds-send');
    const onDraft = spyOn(composer, 'ds-draft-change');
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    const send = await findByRole(canvasElement, 'button', { name: args.sendLabel });
    await step('Nothing to send: the button is disabled and whitespace is never sent', async () => {
      await expect(send).toBeDisabled();
      await userEvent.type(field, '  {Enter}');
      await expect(onSend).not.toHaveBeenCalled();
    });
    await step('Shift+Enter adds a line; Enter sends the trimmed text, clears the field and keeps focus there', async () => {
      await userEvent.type(field, 'Hello{Shift>}{Enter}{/Shift}there  ');
      await expect(onDraft).toHaveBeenLastCalledWith({ text: '  Hello\nthere  ' });
      await expect(send).toBeEnabled();
      await userEvent.keyboard('{Enter}');
      await expect(onSend).toHaveBeenCalledOnce();
      await expect(onSend).toHaveBeenCalledWith({ text: 'Hello\nthere' });
      await expect(field).toHaveValue('');
      await expect(deepActiveElement()).toBe(field);
    });
  },
};
/** The attach and emoji buttons only ask: they fire ds-attach and ds-emoji-toggle. */
export const WithTools: Story = {
  args: { attachments: true, emoji: true },
  play: async ({ canvasElement }) => {
    const composer = host(canvasElement, 'ds-chat-composer');
    const onAttach = spyOn(composer, 'ds-attach');
    const onEmoji = spyOn(composer, 'ds-emoji-toggle');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Attach a file' }));
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Add an emoji', expanded: false }));
    await expect(onAttach).toHaveBeenCalledOnce();
    await expect(onEmoji).toHaveBeenCalledOnce();
    // The send button sends too.
    const onSend = spyOn(composer, 'ds-send');
    await userEvent.type(await findByRole(canvasElement, 'textbox', { name: 'Message' }), 'ok');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Send' }));
    await expect(onSend).toHaveBeenCalledWith({ text: 'ok' });
  },
};
/** An upload in progress: typing works, sending waits. */
export const Busy: Story = {
  args: { attachments: true, busy: true },
  play: async ({ canvasElement, args }) => {
    const onSend = spyOn(host(canvasElement, 'ds-chat-composer'), 'ds-send');
    const field = await findByRole(canvasElement, 'textbox', { name: args.label });
    await userEvent.type(field, 'Hi{Enter}');
    await expect(field).toHaveValue('Hi');
    await expect(onSend).not.toHaveBeenCalled();
    await expect(await findByRole(canvasElement, 'button', { name: args.sendLabel })).toBeDisabled();
  },
};
/** Disabled disables both the field and the send button. */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    await expect(await findByRole(canvasElement, 'textbox', { name: args.label })).toBeDisabled();
    await expect(await findByRole(canvasElement, 'button', { name: args.sendLabel })).toBeDisabled();
  },
};
