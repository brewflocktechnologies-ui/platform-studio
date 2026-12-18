import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent, waitFor } from 'storybook/test';
import type { CropAspect, CropShape, DsImageCropper } from './ds-image-cropper.ts';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, queryAllByRole, spyOn } from '../../../.storybook/play.ts';

interface Args {
  shape: CropShape;
  aspect: CropAspect;
  width: number;
}

/**
 * A generated sample picture (no network), painted with the selected design system's own
 * tokens, so it changes with the Tenant and Mode toolbar like everything else.
 */
function sampleImage(from: Element): string {
  const token = (name: string) => getComputedStyle(from).getPropertyValue(`--ds-${name}`).trim();
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 640, 420);
  gradient.addColorStop(0, token('color-brand-background'));
  gradient.addColorStop(1, token('color-brand-background-gradient-end'));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 640, 420);
  ctx.fillStyle = token('color-surface-card');
  for (let x = 0; x < 640; x += 64) ctx.fillRect(x, 0, 12, 420);
  ctx.fillStyle = token('color-status-warning-foreground');
  ctx.beginPath();
  ctx.arc(320, 210, 90, 0, Math.PI * 2);
  ctx.fill();
  return canvas.toDataURL('image/png');
}

const meta = {
  title: 'Organisms/Image cropper',
  component: 'ds-image-cropper',
  args: { shape: 'square', aspect: '1:1', width: 256 },
  argTypes: {
    shape: { control: 'inline-radio', options: ['square', 'rounded', 'circle'] },
    aspect: { control: 'inline-radio', options: ['1:1', '4:3', '16:9'] },
  },
  parameters: { actions: { handles: ['ds-crop', 'ds-cancel'] } },
  decorators: [withActions],
  render: (args) => html`<ds-button
      variant="primary"
      @click=${(e: Event) => {
        const cropper = (e.currentTarget as HTMLElement).nextElementSibling as HTMLElement & { open: boolean; src: string };
        cropper.src ||= sampleImage(cropper);
        cropper.open = true;
      }}
      >Crop an image</ds-button
    >
    <ds-image-cropper ${props(args)}></ds-image-cropper>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Drag the image, or focus the preview and use the arrow keys, + / - and R. */
export const Default: Story = {
  play: async ({ canvasElement, args, step }) => {
    const cropper = host<DsImageCropper>(canvasElement, 'ds-image-cropper');
    const onCrop = spyOn(cropper, 'ds-crop');
    const onCancel = spyOn(cropper, 'ds-cancel');
    const opener = await findByRole(canvasElement, 'button', { name: 'Crop an image' });
    await step('Apply exports the crop window as a PNG (ds-crop) and closes', async () => {
      await userEvent.click(opener);
      const dialog = await findByRole(canvasElement, 'dialog', { name: 'Crop image' });
      await waitFor(() => expect(dialog.matches(':modal')).toBe(true));
      const apply = await findByRole(canvasElement, 'button', { name: 'Apply' });
      await waitFor(() => expect(apply).toBeEnabled());
      await userEvent.click(apply);
      await expect(onCrop).toHaveBeenCalledOnce();
      await expect(onCrop).toHaveBeenCalledWith(
        expect.objectContaining({ shape: args.shape, width: args.width, dataUrl: expect.stringMatching(/^data:image\/png/) }),
      );
      await waitFor(() => expect(cropper.open).toBe(false));
    });
    // Escape goes through the native dialog's `cancel` event, which a synthetic key press cannot trigger (the Vitest
    // browser tests press the real key); the Cancel button sends the same event.
    await step('Cancel cancels (ds-cancel)', async () => {
      await userEvent.click(opener);
      await waitFor(() => expect(cropper.open).toBe(true));
      const [, cancel] = queryAllByRole(canvasElement, 'button', { name: 'Cancel' });
      await userEvent.click(cancel);
      await expect(onCancel).toHaveBeenCalledOnce();
      await waitFor(() => expect(cropper.open).toBe(false));
    });
  },
};
export const Circle: Story = { args: { shape: 'circle' } };
