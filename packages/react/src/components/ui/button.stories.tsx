import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Button } from './button.tsx';

const PlusIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 3a.75.75 0 0 1 .75.75v5.5h5.5a.75.75 0 0 1 0 1.5h-5.5v5.5a.75.75 0 0 1-1.5 0v-5.5h-5.5a.75.75 0 0 1 0-1.5h5.5v-5.5A.75.75 0 0 1 10 3Z" />
  </svg>
);

const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--ds-spacing-m)' } as const;
const stack = { display: 'flex', flexDirection: 'column', gap: 'var(--ds-spacing-l)' } as const;

const meta = {
  title: 'Components/Button',
  component: Button,
  // `onClick` is the Button's one callback: a spy, so the Actions panel logs it and play functions can assert it.
  args: { children: 'Button', variant: 'secondary', size: 'medium', disabled: false, fullWidth: false, onClick: fn() },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'subtle'] },
    size: { control: 'inline-radio', options: ['small', 'medium'] },
    icon: { control: false },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Click, then Tab to it and activate it with Enter and Space: three calls of `onClick`. */
export const Playground: Story = {
  play: async ({ canvasElement, args, step }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Button' });
    await expect(button).toHaveAttribute('type', 'button');
    await step('Pointer click', async () => {
      await userEvent.click(button);
      await expect(args.onClick).toHaveBeenCalledTimes(args.disabled ? 0 : 1);
    });
    await step('Keyboard: Tab focuses it, Enter and Space activate it', async () => {
      if (args.disabled) return;
      button.blur();
      await userEvent.tab();
      await expect(button).toHaveFocus();
      await userEvent.keyboard('{Enter}');
      await userEvent.keyboard(' ');
      await expect(args.onClick).toHaveBeenCalledTimes(3);
    });
  },
};

export const Primary: Story = { args: { variant: 'primary', children: 'Save changes' } };
export const Secondary: Story = { args: { variant: 'secondary', children: 'Cancel' } };
export const Subtle: Story = { args: { variant: 'subtle', children: 'Learn more' } };

export const Variants: Story = {
  render: () => (
    <div style={row}>
      <Button variant="primary">Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="subtle">Subtle</Button>
    </div>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div style={stack}>
      {(['medium', 'small'] as const).map((size) => (
        <div key={size} style={row}>
          <Button size={size} variant="primary">
            Primary {size}
          </Button>
          <Button size={size}>Secondary {size}</Button>
          <Button size={size} variant="subtle">
            Subtle {size}
          </Button>
        </div>
      ))}
    </div>
  ),
};

/** Disabled buttons are disabled native buttons: `onClick` is never called, and Tab skips them. */
export const Disabled: Story = {
  render: ({ onClick }) => (
    <div style={row}>
      <Button variant="primary" disabled onClick={onClick}>
        Primary
      </Button>
      <Button variant="secondary" disabled onClick={onClick}>
        Secondary
      </Button>
      <Button variant="subtle" disabled onClick={onClick}>
        Subtle
      </Button>
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const buttons = within(canvasElement).getAllByRole('button');
    await expect(buttons).toHaveLength(3);
    for (const button of buttons) await expect(button).toBeDisabled();
    await userEvent.click(buttons[0], { pointerEventsCheck: 0 });
    await expect(args.onClick).not.toHaveBeenCalled();
    await userEvent.tab();
    await expect(buttons).not.toContain(document.activeElement);
  },
};

export const WithIcon: Story = {
  render: () => (
    <div style={row}>
      <Button variant="primary" icon={<PlusIcon />}>
        New project
      </Button>
      <Button icon={<PlusIcon />}>Add member</Button>
      <Button variant="subtle" icon={<PlusIcon />}>
        Add filter
      </Button>
      <Button icon={<PlusIcon />} aria-label="Add" />
      <Button size="small" icon={<PlusIcon />}>
        Small
      </Button>
    </div>
  ),
};

export const FullWidth: Story = {
  args: { variant: 'primary', fullWidth: true, children: 'Continue' },
  decorators: [(Story) => <div style={{ maxWidth: 'calc(var(--ds-spacing-xxxl) * 10)' }}>{Story()}</div>],
};
