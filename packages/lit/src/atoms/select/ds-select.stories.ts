import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent } from 'storybook/test';
import type { DsSelect, SelectOption } from './ds-select.ts';
import { inactiveHint } from '../../../.storybook/a11y.ts';
import { props } from '../../../.storybook/props.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

interface Args {
  label: string;
  hint: string;
  error: string;
  placeholder: string;
  required: boolean;
  disabled: boolean;
  options: SelectOption[];
}

const topics: SelectOption[] = [
  { value: 'billing', label: 'Billing' },
  { value: 'sales', label: 'Sales' },
  { value: 'support', label: 'Technical support' },
  { value: 'legacy', label: 'Legacy plans', disabled: true },
];

const meta = {
  title: 'Atoms/Select',
  component: 'ds-select',
  args: {
    label: 'Topic',
    hint: 'We route you to the right team.',
    error: '',
    placeholder: 'Choose a topic',
    required: false,
    disabled: false,
    options: topics,
  },
  parameters: { actions: { handles: ['ds-input', 'ds-change'] } },
  decorators: [withActions],
  render: (args) => html`<div class="story-stack"><ds-select ${props(args)}></ds-select></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Choosing an option fires ds-input and ds-change with its value; a disabled option cannot be chosen. */
export const Playground: Story = {
  play: async ({ canvasElement, args }) => {
    const select = host<DsSelect>(canvasElement, 'ds-select');
    const onInput = spyOn(select, 'ds-input');
    const onChange = spyOn(select, 'ds-change');
    const combobox = await findByRole(canvasElement, 'combobox', { name: args.label });
    await expect(select.value).toBe('');
    await userEvent.selectOptions(combobox, 'sales');
    await expect(select.value).toBe('sales');
    await expect(onInput).toHaveBeenLastCalledWith({ value: 'sales' });
    await expect(onChange).toHaveBeenLastCalledWith({ value: 'sales' });
    const legacy = [...(combobox as HTMLSelectElement).options].find((o) => o.value === 'legacy');
    await expect(legacy).toBeDisabled();
  },
};

/** Without a placeholder the first option is selected from the start. */
export const WithoutPlaceholder: Story = {
  args: { placeholder: '' },
  play: async ({ canvasElement }) => {
    await expect(host<DsSelect>(canvasElement, 'ds-select').value).toBe('billing');
  },
};

/** Required with an error: the combobox is invalid and described by the error. */
export const Invalid: Story = {
  args: { required: true, error: 'Choose a topic.' },
  play: async ({ canvasElement, args }) => {
    const combobox = await findByRole(canvasElement, 'combobox', { name: args.label });
    await expect(combobox).toHaveAttribute('aria-invalid', 'true');
    await expect(combobox).toBeRequired();
    await expect(combobox).toHaveAccessibleDescription(args.error);
  },
};

/** The hint of a disabled field is exempt from contrast (inactive control); the Accessibility panel skips it. */
export const Disabled: Story = {
  args: { disabled: true },
  parameters: inactiveHint('ds-select'),
  play: async ({ canvasElement, args }) => {
    await expect(await findByRole(canvasElement, 'combobox', { name: args.label })).toBeDisabled();
  },
};
