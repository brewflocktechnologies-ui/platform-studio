import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, queryByRole, spyOn } from '../../../.storybook/play.ts';

interface Args {
  dismissible: boolean;
}

const meta = {
  title: 'Molecules/Consent banner',
  component: 'ds-consent-banner',
  args: { dismissible: true },
  parameters: { actions: { handles: ['ds-dismiss'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-stack">
    <ds-consent-banner ${props(args)}
      ><span>By chatting you agree to our <a href="#">terms</a> and <a href="#">privacy policy</a>.</span></ds-consent-banner
    >
  </div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** A note; its Dismiss button only asks (ds-dismiss): the page removes the banner. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const onDismiss = spyOn(host(canvasElement, 'ds-consent-banner'), 'ds-dismiss');
    await expect(await findByRole(canvasElement, 'note')).toBeVisible();
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Dismiss' }));
    await expect(onDismiss).toHaveBeenCalledOnce();
  },
};
export const NotDismissible: Story = {
  args: { dismissible: false },
  play: async ({ canvasElement }) => {
    await expect(await findByRole(canvasElement, 'note')).toBeVisible();
    await expect(queryByRole(canvasElement, 'button', { name: 'Dismiss' })).toBeNull();
  },
};
