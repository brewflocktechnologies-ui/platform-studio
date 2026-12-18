import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent, waitFor } from 'storybook/test';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

interface Args {
  open: boolean;
  label: string;
}

const meta = {
  title: 'Molecules/Menu',
  component: 'ds-menu',
  args: { open: true, label: 'Chat options' },
  parameters: { actions: { handles: ['ds-select', 'ds-close'] } },
  decorators: [withActions],
  render: (args) => html`<ds-menu ${props(args)}>
    <ds-menu-item value="transcript"><ds-icon slot="icon" name="download"></ds-icon>Download transcript</ds-menu-item>
    <ds-menu-item value="sounds"><ds-icon slot="icon" name="volume"></ds-icon>Sounds<span slot="end">On</span></ds-menu-item>
    <ds-menu-item value="end"><ds-icon slot="icon" name="power"></ds-icon>End chat</ds-menu-item>
  </ds-menu>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Arrow keys, Home and End move between items; Enter chooses; Escape asks to close. */
export const ChatOptions: Story = {
  // Opens with focus on the first item; Enter also asks to close with the reason `select`, Escape with `escape`.
  play: async ({ canvasElement, args, step }) => {
    const menu = host(canvasElement, 'ds-menu');
    const onSelect = spyOn(menu, 'ds-select');
    const onClose = spyOn(menu, 'ds-close');
    await expect(await findByRole(canvasElement, 'menu', { name: args.label })).toBeVisible();
    const item = (name: string) => findByRole(canvasElement, 'menuitem', { name });
    await step('Arrow keys, Home and End move the focus (wrapping)', async () => {
      const first = await item('Download transcript');
      await waitFor(() => expect(document.activeElement).toBe(first));
      await userEvent.keyboard('{ArrowDown}');
      await expect(document.activeElement).toBe(await item('Sounds On'));
      await userEvent.keyboard('{End}');
      await expect(document.activeElement).toBe(await item('End chat'));
      await userEvent.keyboard('{ArrowDown}');
      await expect(document.activeElement).toBe(first);
      await userEvent.keyboard('{ArrowUp}');
      await expect(document.activeElement).toBe(await item('End chat'));
      await userEvent.keyboard('{Home}');
      await expect(document.activeElement).toBe(first);
    });
    await step('Enter selects and asks to close; Escape asks to close', async () => {
      await userEvent.keyboard('{Enter}');
      await expect(onSelect).toHaveBeenCalledOnce();
      await expect(onSelect).toHaveBeenCalledWith({ value: 'transcript' });
      await expect(onClose).toHaveBeenLastCalledWith({ reason: 'select' });
      await userEvent.keyboard('{Escape}');
      await expect(onClose).toHaveBeenLastCalledWith({ reason: 'escape' });
    });
  },
};

export const Attach: Story = {
  args: { label: 'Attach' },
  play: async ({ canvasElement }) => {
    const onSelect = spyOn(host(canvasElement, 'ds-menu'), 'ds-select');
    await userEvent.click(await findByRole(canvasElement, 'menuitem', { name: 'Add screenshot' }));
    await expect(onSelect).toHaveBeenCalledOnce();
    await expect(onSelect).toHaveBeenCalledWith({ value: 'screenshot' });
  },
  render: (args) => html`<ds-menu ${props(args)}>
    <ds-menu-item value="image"><ds-icon slot="icon" name="image"></ds-icon>Send an image</ds-menu-item>
    <ds-menu-item value="screenshot"><ds-icon slot="icon" name="camera"></ds-icon>Add screenshot</ds-menu-item>
  </ds-menu>`,
};
