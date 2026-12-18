import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { expect, userEvent, waitFor } from 'storybook/test';
import type { DsTooltip, TooltipElevation, TooltipPlacement, TooltipShape, TooltipSize, TooltipTone, TooltipTrigger } from './ds-tooltip.ts';
import { props, showcase } from '../../../.storybook/props.ts';
import { findByRole, host } from '../../../.storybook/play.ts';

interface Args {
  text: string;
  placement: TooltipPlacement;
  trigger: TooltipTrigger;
  open: boolean;
  arrow: boolean;
  tone: TooltipTone;
  shape: TooltipShape;
  size: TooltipSize;
  outline: boolean;
  elevation: TooltipElevation;
}

const meta = {
  title: 'Atoms/Tooltip',
  component: 'ds-tooltip',
  args: { text: 'Chat with us', placement: 'top', trigger: 'hover', open: false },
  argTypes: {
    placement: { control: 'inline-radio', options: ['top', 'bottom', 'start', 'end'] },
    trigger: { control: 'inline-radio', options: ['hover', 'manual'] },
    tone: { control: 'inline-radio', options: ['inverse', 'surface', 'brand'] },
    shape: { control: 'inline-radio', options: ['rounded', 'bubble', 'pill'] },
    size: { control: 'inline-radio', options: ['sm', 'md'] },
    elevation: { control: 'inline-radio', options: ['none', 'low', 'medium', 'high'] },
  },
  render: (args) => html`<div class="story-tooltip-stage">
    <ds-tooltip ${props(args)}>
      <ds-button variant="primary">Hover or focus me</ds-button>
    </ds-tooltip>
  </div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** With trigger="hover": opens on hover and on keyboard focus, closes on leave and on Escape. */
export const Playground: Story = {
  play: async ({ canvasElement, args, step }) => {
    if (args.trigger !== 'hover') return;
    const tooltip = host<DsTooltip>(canvasElement, 'ds-tooltip');
    // The tooltip watches the element it wraps (here a ds-button), so the pointer goes to that element.
    const wrapped = host(canvasElement, 'ds-button');
    await findByRole(canvasElement, 'button', { name: 'Hover or focus me' });
    await expect(await findByRole(canvasElement, 'tooltip')).toHaveTextContent(args.text);
    await step('Hover opens it, leaving closes it', async () => {
      await userEvent.hover(wrapped);
      await waitFor(() => expect(tooltip.open).toBe(true));
      await userEvent.unhover(wrapped);
      await waitFor(() => expect(tooltip.open).toBe(false));
    });
    await step('Keyboard focus opens it, Escape closes it', async () => {
      wrapped.focus();
      await waitFor(() => expect(tooltip.open).toBe(true));
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(tooltip.open).toBe(false));
    });
  },
};

/** `trigger="manual"` with `open`: a greeting that stays next to the launcher until the app closes it. */
export const Placements: Story = {
  parameters: showcase,
  render: () => html`<div class="story-tooltip-stage story-row">
    ${(['top', 'bottom', 'start', 'end'] as const).map(
      (placement) => html`<ds-tooltip text=${placement} placement=${placement} trigger="manual" open>
        <ds-button>${placement}</ds-button>
      </ds-tooltip>`,
    )}
  </div>`,
};

/**
 * Every look comes from tokens: three tones, three shapes (the speech bubble's small corner faces the element), two sizes, an outline.
 * One per line, each bubble at the end of its button, so a wide bubble never covers another button.
 */
export const Looks: Story = {
  parameters: showcase,
  render: () => html`<div class="story-tooltip-stage story-stack">
    <div>
      <ds-tooltip text="Inverse" placement="end" trigger="manual" open arrow><ds-button>inverse</ds-button></ds-tooltip>
    </div>
    <div>
      <ds-tooltip text="Surface, bubble" placement="end" trigger="manual" open arrow tone="surface" shape="bubble" size="md"
        ><ds-button>surface</ds-button></ds-tooltip
      >
    </div>
    <div>
      <ds-tooltip text="Outlined" placement="end" trigger="manual" open arrow tone="surface" outline elevation="none"
        ><ds-button>outline</ds-button></ds-tooltip
      >
    </div>
    <div>
      <ds-tooltip text="Brand pill" placement="end" trigger="manual" open arrow tone="brand" shape="pill" elevation="high"
        ><ds-button>brand</ds-button></ds-tooltip
      >
    </div>
  </div>`,
};
