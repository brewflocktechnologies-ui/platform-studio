import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { closeIcon } from '../../base/icons.ts';
import type { ButtonSize, ButtonVariant } from '../button/ds-button.ts';
import { props, showcase } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

interface Args {
  label: string;
  variant: ButtonVariant;
  size: ButtonSize;
  disabled: boolean;
}

const meta = {
  title: 'Atoms/Icon button',
  component: 'ds-icon-button',
  args: { label: 'Close', variant: 'secondary', size: 'medium', disabled: false },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'subtle'] },
    size: { control: 'inline-radio', options: ['small', 'medium'] },
  },
  // ds-icon-button fires the native `click`, as a <button> does.
  parameters: { actions: { handles: ['click'] } },
  decorators: [withActions],
  render: (args) => html`<ds-icon-button ${props(args)}>${closeIcon}</ds-icon-button>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Named by its label (the icon is hidden from assistive technology); click and Enter both activate it. */
export const Playground: Story = {
  play: async ({ canvasElement, args }) => {
    const onClick = spyOn(host(canvasElement, 'ds-icon-button'), 'click');
    const control = await findByRole(canvasElement, 'button', { name: args.label });
    await userEvent.click(control);
    await userEvent.keyboard('{Enter}');
    await expect(onClick).toHaveBeenCalledTimes(args.disabled ? 0 : 2);
  },
};

export const Variants: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    ${(['primary', 'secondary', 'subtle'] as const).map(
      (variant) => html`<ds-icon-button label="Close (${variant})" variant=${variant}>${closeIcon}</ds-icon-button>`,
    )}
  </div>`,
};
