import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './button.tsx';
import { Input } from './input.tsx';
import { Card } from './card.tsx';

const meta = {
  title: 'Components/Card',
  component: Card,
  decorators: [(Story) => <div style={{ maxWidth: 'calc(var(--ds-spacing-xxxl) * 13)' }}>{Story()}</div>],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Basic: Story = {
  args: {
    children: 'A card is a token-styled surface. Its radius, elevation and outline come from the active theme.',
  },
};

export const WithHeaderAndFooter: Story = {
  args: {
    title: 'Monthly revenue',
    subtitle: 'Last 30 days',
    actions: (
      <Button size="small" variant="subtle">
        Export
      </Button>
    ),
    footer: (
      <>
        <Button>Dismiss</Button>
        <Button variant="primary">View report</Button>
      </>
    ),
    children: (
      <p style={{ margin: 0, color: 'var(--ds-color-foreground-2)' }}>
        Revenue grew 12% compared with the previous period.
      </p>
    ),
  },
};

export const Form: Story = {
  args: {
    title: 'Profile',
    subtitle: 'How your teammates see you',
    footer: <Button variant="primary">Save</Button>,
    children: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-spacing-l)' }}>
        <Input label="Display name" defaultValue="Ada Lovelace" />
        <Input label="Email" defaultValue="ada@" error="Enter a valid email address." />
      </div>
    ),
  },
};

export const NoPadding: Story = {
  args: {
    title: 'Activity',
    padding: 'none',
    children: (
      <ul style={{ margin: 0, padding: 'var(--ds-spacing-l)', paddingTop: 0 }}>
        <li>Invoice 1042 paid</li>
        <li>New member joined</li>
      </ul>
    ),
  },
};
