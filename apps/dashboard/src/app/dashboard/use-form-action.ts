'use client';

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from 'react';
import type { ActionState } from '../../server/studio/validation';
import { idleState } from './ui';

export interface FormActionOptions {
  /** Element (by id) to focus after a success that removes or replaces the form's own controls. */
  focusOnSuccess?: string;
}

/** One empty object for every render without field errors, so what depends on `errors` stays the same. */
const NO_ERRORS: Readonly<Record<string, string>> = {};

/**
 * A Server Action bound to a form, for `<form action={action} onSubmit={onSubmit}>`:
 *  - without JavaScript the form posts (POST, multipart) to the action, so it works and
 *    never puts input in a URL;
 *  - with JavaScript, `onSubmit` dispatches it in a transition without React's automatic
 *    form reset, so a rejected submission keeps what the user entered (files included);
 *  - after an error, focus moves to the first invalid field, else to the status message;
 *    after a success, optionally to `focusOnSuccess`.
 */
export function useFormAction(action: (state: ActionState, form: FormData) => Promise<ActionState>, { focusOnSuccess }: FormActionOptions = {}) {
  const [state, dispatch, pending] = useActionState(action, idleState);
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);

  // A success often removes the form itself (the fixed row, the rolled-back version) in the
  // same commit as its new state, so this effect never sees it: move focus on unmount instead.
  useEffect(
    () => () => {
      if (submitted.current && focusOnSuccess) setTimeout(() => document.getElementById(focusOnSuccess)?.focus(), 0);
    },
    [focusOnSuccess],
  );

  useEffect(() => {
    const form = formRef.current;
    submitted.current = false;
    if (!form || state.status === 'idle') return;
    if (state.status === 'error') {
      // The form's own status (FormStatus), not another live region in it (the preview's warning, a contrast note).
      (form.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form.querySelector<HTMLElement>('[data-testid="form-status"]'))?.focus();
    } else if (focusOnSuccess) {
      document.getElementById(focusOnSuccess)?.focus();
    }
  }, [state, focusOnSuccess]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitted.current = true;
    const form = new FormData(event.currentTarget);
    startTransition(() => dispatch(form));
  };
  return { state, pending, action: dispatch, onSubmit, formRef, errors: state.fieldErrors ?? NO_ERRORS };
}
