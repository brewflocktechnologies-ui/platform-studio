import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent, waitFor } from 'storybook/test';
import type { ChatFormSchema } from './ds-chat-form.ts';
import { props } from '../../../.storybook/props.ts';
import { deepActiveElement, findByRole, host, spyOn } from '../../../.storybook/play.ts';

const prechat: ChatFormSchema = {
  id: 'prechat',
  title: 'Before we start',
  subtitle: 'Tell us a little about you so we can help faster.',
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'Ada Lovelace' },
    { name: 'email', label: 'Email', type: 'email', required: true, placeholder: 'ada@example.com' },
    { name: 'topic', label: 'Topic', type: 'select', placeholder: 'Choose a topic', options: ['Billing', 'Sales', 'Technical support'] },
  ],
};

const offline: ChatFormSchema = {
  id: 'offline',
  title: 'We are offline',
  subtitle: 'Leave a message and we will reply by email.',
  submitLabel: 'Send message',
  fields: [
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'message', label: 'Message', type: 'textarea', required: true, rows: 4 },
  ],
};

const postchat: ChatFormSchema = {
  id: 'postchat',
  title: 'How did we do?',
  submitLabel: 'Send feedback',
  fields: [
    { name: 'rating', label: 'Rating', type: 'select', required: true, options: ['Great', 'Good', 'Okay', 'Poor'] },
    { name: 'comment', label: 'Anything else?', type: 'textarea', hint: 'Optional' },
  ],
};

interface Args {
  schema: ChatFormSchema;
  submitting: boolean;
  disabled: boolean;
}

const meta = {
  title: 'Organisms/Chat form',
  component: 'ds-chat-form',
  args: { schema: prechat, submitting: false, disabled: false },
  parameters: { actions: { handles: ['ds-form-submit', 'ds-field-change'] } },
  decorators: [withActions],
  // `schema` is editable as JSON in the Controls panel: add, remove or retitle fields.
  render: (args) => html`<div class="story-panel"><ds-chat-form ${props(args)}></ds-chat-form></div>`,
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

/** Submit it empty to see the errors; the first invalid field gets focus. */
export const PreChat: Story = {
  play: async ({ canvasElement, step }) => {
    const form = host(canvasElement, 'ds-chat-form');
    const onSubmit = spyOn(form, 'ds-form-submit');
    const onFieldChange = spyOn(form, 'ds-field-change');
    await expect(await findByRole(canvasElement, 'form', { name: 'Before we start' })).toBeVisible();
    const submit = await findByRole(canvasElement, 'button', { name: 'Start chat' });
    const name = await findByRole(canvasElement, 'textbox', { name: 'Name' });
    const email = await findByRole(canvasElement, 'textbox', { name: 'Email' });
    await step('Submitting empty shows the required errors and focuses the first invalid field', async () => {
      await userEvent.click(submit);
      await expect(onSubmit).not.toHaveBeenCalled();
      await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
      await expect(email).toHaveAttribute('aria-invalid', 'true');
      await waitFor(() => expect(deepActiveElement()).toBe(name));
    });
    await step('An invalid email is caught', async () => {
      await userEvent.type(name, '  Ada  ');
      await userEvent.type(email, 'ada@');
      await userEvent.click(submit);
      await expect(onSubmit).not.toHaveBeenCalled();
      await waitFor(() => expect(name).not.toHaveAttribute('aria-invalid'));
      await expect(email).toHaveAttribute('aria-invalid', 'true');
    });
    await step('Valid values submit once, trimmed (ds-form-submit)', async () => {
      await userEvent.type(email, 'example.com');
      await userEvent.selectOptions(await findByRole(canvasElement, 'combobox', { name: 'Topic' }), 'Sales');
      await expect(onFieldChange).toHaveBeenCalledWith(expect.objectContaining({ name: 'topic' }));
      await userEvent.click(submit);
      await expect(onSubmit).toHaveBeenCalledOnce();
      await expect(onSubmit).toHaveBeenCalledWith({
        formId: 'prechat',
        values: { name: 'Ada', email: 'ada@example.com', topic: 'Sales' },
      });
    });
  },
};
export const Offline: Story = { args: { schema: offline } };
export const PostChat: Story = {
  args: { schema: postchat },
  play: async ({ canvasElement }) => {
    const onSubmit = spyOn(host(canvasElement, 'ds-chat-form'), 'ds-form-submit');
    await userEvent.selectOptions(await findByRole(canvasElement, 'combobox', { name: 'Rating' }), 'Great');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Send feedback' }));
    await expect(onSubmit).toHaveBeenCalledOnce();
    await expect(onSubmit).toHaveBeenCalledWith({ formId: 'postchat', values: { rating: 'Great', comment: '' } });
  },
};
/** While submitting, the submit button says so and is disabled. */
export const Submitting: Story = {
  args: { submitting: true },
  play: async ({ canvasElement }) => {
    const onSubmit = spyOn(host(canvasElement, 'ds-chat-form'), 'ds-form-submit');
    const busy = await findByRole(canvasElement, 'button', { name: 'Sending…' });
    await expect(busy).toBeDisabled();
    await userEvent.click(busy, { pointerEventsCheck: 0 });
    await expect(onSubmit).not.toHaveBeenCalled();
  },
};
