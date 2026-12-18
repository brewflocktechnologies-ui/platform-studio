import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent, waitFor } from 'storybook/test';
import { props } from '../../../.storybook/props.ts';
import { deepActiveElement, findByRole, host, spyOn } from '../../../.storybook/play.ts';
import type { DsConfirmDialog } from './ds-confirm-dialog.ts';

interface Args {
  heading: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

const meta = {
  title: 'Molecules/Confirm dialog',
  component: 'ds-confirm-dialog',
  args: { heading: 'End chat', message: 'Are you sure you want to end this chat?', confirmLabel: 'End chat', cancelLabel: 'Cancel' },
  parameters: { actions: { handles: ['ds-confirm', 'ds-cancel'] } },
  decorators: [withActions],
  render: (args) => html`<ds-button
      variant="primary"
      @click=${(e: Event) => {
        const dialog = (e.currentTarget as HTMLElement).nextElementSibling as HTMLElement & { open: boolean };
        dialog.open = true;
      }}
      >Open the dialog</ds-button
    >
    <ds-confirm-dialog ${props(args)}></ds-confirm-dialog>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Focus starts on Cancel; Escape cancels. The backdrop is the scrim token at its opacity token. */
export const Default: Story = {
  play: async ({ canvasElement, args, step }) => {
    const dialog = host<DsConfirmDialog>(canvasElement, 'ds-confirm-dialog');
    const onConfirm = spyOn(dialog, 'ds-confirm');
    const onCancel = spyOn(dialog, 'ds-cancel');
    const opener = await findByRole(canvasElement, 'button', { name: 'Open the dialog' });
    // Escape closes a native modal dialog through the browser's own `cancel` event, which a synthetic key press cannot
    // trigger; the Vitest browser tests press the real key. Here the Cancel button cancels.
    await step('Open: a modal dialog, focus on Cancel; Cancel cancels and closes it', async () => {
      await userEvent.click(opener);
      const modal = await findByRole(canvasElement, 'dialog');
      await waitFor(() => expect(modal.matches(':modal')).toBe(true));
      const cancel = await findByRole(canvasElement, 'button', { name: args.cancelLabel });
      await waitFor(() => expect(deepActiveElement()).toBe(cancel));
      await userEvent.click(cancel);
      await expect(onCancel).toHaveBeenCalledOnce();
      await waitFor(() => expect(dialog.open).toBe(false));
    });
    await step('Open again and confirm (ds-confirm)', async () => {
      await userEvent.click(opener);
      await userEvent.click(await findByRole(canvasElement, 'button', { name: args.confirmLabel }));
      await expect(onConfirm).toHaveBeenCalledOnce();
      await waitFor(() => expect(dialog.open).toBe(false));
    });
  },
};
