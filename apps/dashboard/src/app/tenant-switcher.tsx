'use client';

import { usePathname } from 'next/navigation';
import { cn } from '@ds/react';
import { displayName } from './display-name';

export interface TenantOption {
  id: string;
  name: string;
  /** The tenant's host name without a port (`tesla.localhost`). */
  host: string;
}

/**
 * Switch to another tenant's site. A tenant is chosen by the `Host` header, so switching means opening that tenant's host,
 * on this page's protocol and port and at the same path (so you stay on the same Studio page).
 */
export function TenantSwitcher({ tenants, currentId }: Readonly<{ tenants: TenantOption[]; currentId: string }>) {
  const pathname = usePathname();
  return (
    <select
      aria-label="Switch tenant"
      data-testid="tenant-switcher"
      value={currentId}
      onChange={(event) => {
        const next = tenants.find((t) => t.id === event.target.value);
        if (!next || next.id === currentId) return;
        const { protocol, port } = window.location;
        window.location.assign(`${protocol}//${next.host}${port ? `:${port}` : ''}${pathname}`);
      }}
      className={cn(
        'h-control rounded-control border-thin border-stroke-1 bg-background-1 px-m text-300 text-foreground-1',
        'focus:outline-hidden focus-visible:focus-ring',
      )}
    >
      {tenants.map((t) => (
        <option key={t.id} value={t.id}>
          {displayName(t.name)} ({t.host})
        </option>
      ))}
    </select>
  );
}
