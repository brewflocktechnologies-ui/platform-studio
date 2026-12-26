'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@ds/react';

/**
 * `designHref` (the admin host's Tenant Design System link): this link never sends the admin back to the tenant list, only
 * Manage all tenants does. On the design steps or the list it stays where it is; from another page it opens the design steps.
 * `hideOnTenantList`: the admin host opens on the tenant list alone; this link appears once a tenant's design steps are
 * open (the address names a step, tenant or system) and on every other page.
 */
export function NavLink({
  href,
  children,
  hideOnTenantList = false,
  designHref,
}: Readonly<{ href: string; children: ReactNode; hideOnTenantList?: boolean; designHref?: string }>) {
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === href;
  if (hideOnTenantList && pathname === '/tenant-ds' && !['step', 'tenant', 'system'].some((key) => params.has(key))) return null;
  const target = designHref ? (pathname === href ? `${pathname}${params.size ? `?${params}` : ''}` : designHref) : href;
  return (
    <Link
      href={target}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'inline-flex h-control items-center rounded-control px-m font-medium text-foreground-2 no-underline',
        'hover:bg-background-subtle-hover hover:text-foreground-1 focus:outline-hidden focus-visible:focus-ring',
        current && 'border-thin border-stroke-1 bg-surface-card font-semibold text-foreground-1',
      )}
    >
      {children}
    </Link>
  );
}
