import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { props, showcase } from '../../../.storybook/props.ts';
import { findByRole, spyOn } from '../../../.storybook/play.ts';

interface Args {
  label: string;
  value: string;
  disabled: boolean;
}

const meta = {
  title: 'Atoms/Menu item',
  component: 'ds-menu-item',
  args: { label: 'Download transcript', value: 'download', disabled: false },
  parameters: { actions: { handles: ['ds-select'] } },
  decorators: [withActions],
  // `label` is the slot text; `value` and `disabled` are properties of ds-menu-item.
  render: (args) => html`<div class="story-menu" role="menu" aria-label="Chat options">
    <ds-menu-item ${props(args)}><ds-icon slot="icon" name="download"></ds-icon>${args.label}</ds-menu-item>
  </div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Click, Enter and Space each fire ds-select with the item's value (none while disabled). */
export const Playground: Story = {
  play: async ({ canvasElement, args }) => {
    const item = await findByRole(canvasElement, 'menuitem', { name: args.label });
    const onSelect = spyOn(item, 'ds-select');
    await userEvent.click(item, { pointerEventsCheck: 0 });
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    if (args.disabled) {
      await expect(item).toHaveAttribute('aria-disabled', 'true');
      await expect(onSelect).not.toHaveBeenCalled();
    } else {
      await expect(onSelect).toHaveBeenCalledTimes(3);
      await expect(onSelect).toHaveBeenLastCalledWith({ value: args.value });
    }
  },
};

/** The items of the chat widget's two menus. Keyboard navigation between items comes with `ds-menu` (a molecule). */
export const ChatMenus: Story = {
  parameters: showcase,
  play: async ({ canvasElement }) => {
    const end = await findByRole(canvasElement, 'menuitem', { name: 'End chat' });
    const onSelect = spyOn(canvasElement, 'ds-select');
    await expect(end).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(end, { pointerEventsCheck: 0 });
    await expect(onSelect).not.toHaveBeenCalled();
    await userEvent.click(await findByRole(canvasElement, 'menuitem', { name: 'Sounds On' }));
    await expect(onSelect).toHaveBeenCalledOnce();
    await expect(onSelect).toHaveBeenCalledWith({ value: 'sounds' });
  },
  render: () => html`<div class="story-row">
    <div class="story-menu" role="menu" aria-label="Attach">
      <ds-menu-item value="image"><ds-icon slot="icon" name="image"></ds-icon>Send an image</ds-menu-item>
      <ds-menu-item value="screenshot"><ds-icon slot="icon" name="camera"></ds-icon>Add screenshot</ds-menu-item>
    </div>
    <div class="story-menu" role="menu" aria-label="Chat options">
      <ds-menu-item value="transcript"><ds-icon slot="icon" name="download"></ds-icon>Download transcript</ds-menu-item>
      <ds-menu-item value="sounds"><ds-icon slot="icon" name="volume"></ds-icon>Sounds<span slot="end">On</span></ds-menu-item>
      <ds-menu-item value="end" disabled><ds-icon slot="icon" name="power"></ds-icon>End chat</ds-menu-item>
    </div>
  </div>`,
};
