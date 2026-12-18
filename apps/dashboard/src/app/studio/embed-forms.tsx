'use client';

/** The Embed card's forms: allowed origins and tenant secrets. */
import { Button, Input } from '@ds/react';
import { addEmbedOriginAction, issueEmbedKeyAction, removeEmbedOriginAction, revokeEmbedKeyAction } from './actions';
import { FormStatus } from './ui';
import { useFormAction } from './use-form-action';

/** Focus target when a form's own row disappears (a removed origin, a revoked key). */
const EMBED_SETTINGS = 'embed-settings';

export function AddOriginForm() {
  const { state, pending, action, onSubmit, formRef, errors } = useFormAction(addEmbedOriginAction);
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-s" aria-label="Allow an origin">
      <div className="flex flex-wrap items-end gap-s">
        <Input
          label="Origin"
          name="origin"
          required
          className="min-w-0 flex-1 basis-80"
          hint="Exact origin: scheme, host and port, no path (https://shop.example.com)."
          error={errors.origin}
          data-testid="embed-origin-input"
        />
        <Button type="submit" variant="primary" disabled={pending}>
          Allow origin
        </Button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function RemoveOriginForm({ origin }: Readonly<{ origin: string }>) {
  const { state, pending, action, onSubmit, formRef } = useFormAction(removeEmbedOriginAction, { focusOnSuccess: EMBED_SETTINGS });
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-xs">
      <input type="hidden" name="origin" value={origin} />
      <Button type="submit" size="small" disabled={pending} aria-label={`Remove ${origin}`}>
        Remove
      </Button>
      <FormStatus state={state} />
    </form>
  );
}

export function IssueKeyForm() {
  const { state, pending, action, onSubmit, formRef } = useFormAction(issueEmbedKeyAction);
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-s" aria-label="Issue a secret">
      <div>
        <Button type="submit" variant="primary" disabled={pending} data-testid="embed-issue-key">
          Issue a new secret
        </Button>
      </div>
      <FormStatus state={state} />
      {state.secret ? (
        <div className="flex flex-col gap-xs rounded-control border-thin border-warning-border bg-warning-background p-s">
          <label htmlFor="embed-secret" className="text-300 font-semibold text-foreground-1">
            Secret (shown once: store it in your backend&apos;s secret manager now)
          </label>
          <input
            id="embed-secret"
            readOnly
            value={state.secret}
            onFocus={(e) => e.currentTarget.select()}
            className="min-h-input w-full rounded-input border-thin border-stroke-1 bg-background-1 px-control-x font-monospace text-200 text-foreground-1 focus-visible:focus-ring"
            data-testid="embed-secret"
          />
        </div>
      ) : null}
    </form>
  );
}

export function RevokeKeyForm({ keyId }: Readonly<{ keyId: string }>) {
  const { state, pending, action, onSubmit, formRef } = useFormAction(revokeEmbedKeyAction, { focusOnSuccess: EMBED_SETTINGS });
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-xs">
      <input type="hidden" name="keyId" value={keyId} />
      <Button type="submit" size="small" disabled={pending} data-testid={`embed-revoke-${keyId}`}>
        Revoke {keyId}
      </Button>
      <FormStatus state={state} />
    </form>
  );
}
