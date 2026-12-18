import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { chatIcon } from '../../base/icons.ts';
import type { ButtonSize, ButtonVariant } from './ds-button.ts';
import { props, showcase } from '../../../.storybook/props.ts';
import { deepActiveElement, findByRole, host, queryAllByRole, spyOn } from '../../../.storybook/play.ts';

interface Args {
  label: string;
  variant: ButtonVariant;
  size: ButtonSize;
  disabled: boolean;
  fullWidth: boolean;
}

const meta = {
  title: 'Atoms/Button',
  component: 'ds-button',
  args: { label: 'Button', variant: 'secondary', size: 'medium', disabled: false, fullWidth: false },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'subtle'] },
    size: { control: 'inline-radio', options: ['small', 'medium'] },
  },
  // ds-button fires the native `click` (composed out of its shadow root), as a <button> does.
  parameters: { actions: { handles: ['click'] } },
  decorators: [withActions],
  // `label` is the slot text; every other control is a property of ds-button.
  render: (args) => html`<ds-button ${props(args)}>${args.label}</ds-button>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Click, then Tab to it and activate it with Enter and Space: three clicks. */
export const Playground: Story = {
  play: async ({ canvasElement, step }) => {
    const button = host(canvasElement, 'ds-button');
    const onClick = spyOn(button, 'click');
    const control = await findByRole(canvasElement, 'button', { name: 'Button' });
    await step('Pointer click', async () => {
      await userEvent.click(control);
      await expect(onClick).toHaveBeenCalledTimes(1);
    });
    // user-event's tab() cannot step into shadow roots; the real Tab order is covered by the Vitest browser tests.
    await step('Keyboard: focus delegates to the inner button; Enter and Space activate it', async () => {
      button.focus();
      await expect(deepActiveElement()).toBe(control);
      await userEvent.keyboard('{Enter}');
      await userEvent.keyboard(' ');
      await expect(onClick).toHaveBeenCalledTimes(3);
    });
  },
};

export const Variants: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    <ds-button variant="primary">Primary</ds-button>
    <ds-button variant="secondary">Secondary</ds-button>
    <ds-button variant="subtle">Subtle</ds-button>
  </div>`,
};

export const Sizes: Story = {
  parameters: showcase,
  render: () => html`<div class="story-stack">
    ${(['medium', 'small'] as const).map(
      (size) => html`<div class="story-row">
        <ds-button size=${size} variant="primary">Primary ${size}</ds-button>
        <ds-button size=${size}>Secondary ${size}</ds-button>
        <ds-button size=${size} variant="subtle">Subtle ${size}</ds-button>
      </div>`,
    )}
  </div>`,
};

/** Disabled buttons are disabled native buttons: no click reaches the page, and Tab skips them. */
export const Disabled: Story = {
  parameters: showcase,
  play: async ({ canvasElement }) => {
    const controls = queryAllByRole(canvasElement, 'button');
    await expect(controls).toHaveLength(3);
    for (const control of controls) await expect(control).toBeDisabled();
    const onClick = spyOn(host(canvasElement, 'ds-button'), 'click');
    await userEvent.click(controls[0], { pointerEventsCheck: 0 });
    await expect(onClick).not.toHaveBeenCalled();
    // A disabled button cannot take focus.
    controls[0].focus();
    await expect(controls).not.toContain(deepActiveElement());
  },
  render: () => html`<div class="story-row">
    <ds-button variant="primary" disabled>Primary</ds-button>
    <ds-button disabled>Secondary</ds-button>
    <ds-button variant="subtle" disabled>Subtle</ds-button>
  </div>`,
};

export const WithIcon: Story = {
  parameters: showcase,
  render: () => html`<div class="story-row">
    <ds-button variant="primary"><span slot="icon">${chatIcon}</span>Start chat</ds-button>
    <ds-button><span slot="icon">${chatIcon}</span>Messages</ds-button>
  </div>`,
};
