import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Input } from './input.tsx';

describe('Input', () => {
  it('renders a labelled input inside a field wrapper', () => {
    const { container } = render(<Input label="Email" />);
    const input = screen.getByLabelText('Email');
    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveAttribute('data-slot', 'input');
    expect(container.firstElementChild).toHaveAttribute('data-slot', 'field');
    expect(input.id).toBeTruthy();
    expect(container.querySelector('label')).toHaveAttribute('for', input.id);
  });

  it('generates unique ids for multiple inputs', () => {
    render(
      <>
        <Input label="First" />
        <Input label="Second" />
      </>,
    );
    expect(screen.getByLabelText('First').id).not.toBe(screen.getByLabelText('Second').id);
  });

  it('respects a passed id', () => {
    render(<Input label="Name" id="name-field" />);
    expect(screen.getByLabelText('Name')).toHaveAttribute('id', 'name-field');
  });

  it('links the hint via aria-describedby', () => {
    render(<Input label="Name" hint="As on your passport" />);
    const input = screen.getByLabelText('Name');
    expect(input).toHaveAccessibleDescription('As on your passport');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('marks the field invalid and describes it with the error', () => {
    const { container } = render(<Input label="Email" hint="Work email" error="Enter a valid email" />);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a valid email');
    expect(screen.getByText('Enter a valid email')).toHaveAttribute('data-slot', 'field-error');
    expect(screen.queryByText('Work email')).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('data-invalid');
  });

  it('announces a new error once: a polite live region that exists before the error, no role="alert"', () => {
    const { container, rerender } = render(<Input label="Email" hint="Work email" />);
    const region = container.querySelector('[data-slot=field-message]')!;
    expect(region).toHaveAttribute('aria-live', 'polite');
    rerender(<Input label="Email" hint="Work email" error="Enter a valid email" />);
    expect(container.querySelector('[data-slot=field-message]')).toBe(region);
    expect(region).toContainElement(screen.getByText('Enter a valid email'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('an error always wins over a caller aria-invalid; without one the caller may set it', () => {
    const { rerender } = render(<Input label="Code" aria-invalid={false} error="Required" />);
    expect(screen.getByLabelText('Code')).toHaveAttribute('aria-invalid', 'true');
    rerender(<Input label="Code" aria-invalid />);
    expect(screen.getByLabelText('Code')).toHaveAttribute('aria-invalid', 'true');
  });

  it('managed attributes cannot be overridden by spread props', () => {
    render(<Input label="Name" hint="Hint" {...({ 'data-slot': 'x' } as object)} />);
    expect(screen.getByLabelText('Name')).toHaveAttribute('data-slot', 'input');
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Hint');
  });

  it('keeps a caller-provided aria-describedby', () => {
    render(<Input label="Code" hint="6 digits" aria-describedby="external" />);
    const describedBy = screen.getByLabelText('Code').getAttribute('aria-describedby') ?? '';
    expect(describedBy.split(' ')).toContain('external');
    expect(describedBy.split(' ')).toHaveLength(2);
  });

  it('accepts typing and forwards onChange', async () => {
    const onChange = vi.fn();
    render(<Input label="City" onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('City'), 'Oslo');
    expect(screen.getByLabelText('City')).toHaveValue('Oslo');
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it('can be disabled', async () => {
    const { container } = render(<Input label="Locked" disabled />);
    const input = screen.getByLabelText('Locked');
    expect(input).toBeDisabled();
    expect(container.firstElementChild).toHaveAttribute('data-disabled');
    await userEvent.type(input, 'x');
    expect(input).toHaveValue('');
  });

  it('forwards its ref', () => {
    const ref = createRef<HTMLInputElement>();
    render(<Input label="Ref" ref={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
  });
});
