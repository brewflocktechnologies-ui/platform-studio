import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button.tsx';

describe('Button', () => {
  it('renders a native button with default variant, size and type="button"', () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('data-slot', 'button');
    expect(button).toHaveAttribute('data-variant', 'secondary');
    expect(button).toHaveAttribute('data-size', 'medium');
  });

  it.each(['primary', 'secondary', 'subtle'] as const)('applies the %s variant', (variant) => {
    render(<Button variant={variant}>Go</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('data-variant', variant);
  });

  it('applies size, fullWidth and custom className', () => {
    render(
      <Button size="small" fullWidth className="extra">
        Go
      </Button>,
    );
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('data-size', 'small');
    expect(button).toHaveClass('w-full', 'extra');
    expect(button).not.toHaveClass('min-h-control');
  });

  it('allows overriding type', () => {
    render(<Button type="submit">Send</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
  });

  it('renders a decorative icon', () => {
    render(<Button icon={<svg data-testid="icon" />}>Add</Button>);
    const icon = screen.getByTestId('icon');
    expect(icon.parentElement).toHaveAttribute('data-slot', 'button-icon');
    expect(icon.parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('renders an icon-only button without padding, named by aria-label', () => {
    render(<Button icon={<svg data-testid="icon" />} aria-label="Add" />);
    const button = screen.getByRole('button', { name: 'Add' });
    expect(button).toHaveClass('p-0');
    expect(button.querySelector('[data-slot=button-label]')).toBeNull();
  });

  it('warns in development when an icon-only button has no accessible name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<Button icon={<svg />} aria-label="Add" />);
    expect(warn).not.toHaveBeenCalled();
    render(<Button icon={<svg />} />);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('accessible name'));
    warn.mockRestore();
  });

  it('fires onClick', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Click</Button>);
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not fire onClick when disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Click
      </Button>,
    );
    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('forwards its ref', () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Ref</Button>);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});
