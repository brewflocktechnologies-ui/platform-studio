'use client';

/** Adding a tenant, and the edit and delete icons of a tenant row: each opens its form in a popup. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@ds/react';
import { DeleteTenantForm, TenantForm, UpdateTenantForm } from './draft-forms';
import { useHydrated } from './use-hydrated';

/**
 * For what stands in when script is off: the popups need it. In the page as first sent it is hidden, so it never
 * flashes while the page loads; the wizard's `<noscript>` style shows it when there is no script.
 */
export function WithoutScript({ children }: Readonly<{ children: ReactNode }>) {
  return useHydrated() ? null : (
    <div data-without-script="" hidden>
      {children}
    </div>
  );
}

/** A native modal dialog: the browser traps focus, closes it on Escape and returns focus to what opened it. */
function Popup({ title, onClose, children }: Readonly<{ title: string; onClose: () => void; children: ReactNode }>) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={heading}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-surface border-thin border-stroke-2 bg-surface-card p-l text-start font-regular text-foreground-1 shadow-card backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-m">
        <div className="flex items-center justify-between gap-m">
          <h3 id={heading} className="text-400 font-semibold">
            {title}
          </h3>
          <Button type="button" variant="subtle" aria-label="Close" onClick={() => ref.current?.close()}>
            ✕
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

const icons = {
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  delete: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
};

function Icon({ name }: Readonly<{ name: keyof typeof icons }>) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  );
}

export function AddTenant() {
  const [open, setOpen] = useState(false);
  if (!useHydrated()) return null;
  return (
    <>
      <Button type="button" variant="primary" onClick={() => setOpen(true)} data-testid="tenant-add-open">
        Add tenant
      </Button>
      {open ? (
        <Popup title="Add a tenant" onClose={() => setOpen(false)}>
          <TenantForm />
        </Popup>
      ) : null}
    </>
  );
}

export function TenantRowActions({ id, name, host, refusal }: Readonly<{ id: string; name: string; host: string; refusal?: string }>) {
  const [open, setOpen] = useState<'edit' | 'delete'>();
  const close = () => setOpen(undefined);
  if (!useHydrated()) return null;
  return (
    <>
      <div className="flex gap-xs">
        <Button type="button" variant="subtle" aria-label={`Edit ${name}`} title={`Edit ${name}`} onClick={() => setOpen('edit')} data-testid={`tenant-edit-open-${id}`}>
          <Icon name="edit" />
        </Button>
        <Button type="button" variant="subtle" aria-label={`Delete ${name}`} title={`Delete ${name}`} onClick={() => setOpen('delete')} data-testid={`tenant-delete-open-${id}`}>
          <Icon name="delete" />
        </Button>
      </div>
      {open === 'edit' ? (
        <Popup title={`Edit ${name}`} onClose={close}>
          <UpdateTenantForm id={id} name={name} host={host} />
        </Popup>
      ) : null}
      {open === 'delete' ? (
        <Popup title={`Delete ${name}`} onClose={close}>
          {refusal ? (
            <p className="text-300 text-foreground-2" data-testid={`tenant-delete-refused-${id}`}>
              {refusal}
            </p>
          ) : (
            <DeleteTenantForm id={id} name={name} />
          )}
        </Popup>
      ) : null}
    </>
  );
}
