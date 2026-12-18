import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from './card.tsx';

describe('Card', () => {
  it('renders children in a card with normal padding by default', () => {
    const { container } = render(<Card>Body text</Card>);
    const card = container.firstElementChild!;
    expect(card).toHaveAttribute('data-slot', 'card');
    expect(card).toHaveAttribute('data-padding', 'normal');
    expect(screen.getByText('Body text')).toHaveAttribute('data-slot', 'card-content');
    expect(container.querySelector('[data-slot=card-header]')).toBeNull();
    expect(container.querySelector('[data-slot=card-footer]')).toBeNull();
  });

  it('renders the title as an h3 with subtitle, actions and footer', () => {
    const { container } = render(
      <Card title="Revenue" subtitle="Last 30 days" actions={<button>Export</button>} footer={<span>Updated now</span>}>
        Chart
      </Card>,
    );
    const heading = screen.getByRole('heading', { level: 3, name: 'Revenue' });
    expect(heading).toHaveAttribute('data-slot', 'card-title');
    expect(screen.getByText('Last 30 days')).toHaveAttribute('data-slot', 'card-description');
    expect(screen.getByRole('button', { name: 'Export' }).parentElement).toHaveAttribute('data-slot', 'card-action');
    expect(container.querySelector('[data-slot=card-header] [data-slot=card-action]')).not.toBeNull();
    expect(screen.getByText('Updated now').parentElement).toHaveAttribute('data-slot', 'card-footer');
  });

  it('supports padding="none" and passes through native props', () => {
    const { container } = render(
      <Card padding="none" id="c1" data-testid="card" className="mine" aria-label="Stats">
        x
      </Card>,
    );
    const card = container.firstElementChild!;
    expect(card).toHaveAttribute('data-padding', 'none');
    expect(card).toHaveClass('mine');
    expect(card).toHaveAttribute('id', 'c1');
    expect(card).toHaveAttribute('aria-label', 'Stats');
    expect(screen.getByTestId('card')).toBe(card);
  });

  it('renders the title at the requested heading level', () => {
    render(<Card title="Section" headingLevel={2} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Section' })).toHaveAttribute('data-slot', 'card-title');
  });

  it('does not leak title as a native attribute', () => {
    const { container } = render(<Card title="Hello">x</Card>);
    expect(container.firstElementChild).not.toHaveAttribute('title');
  });
});
