'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@ds/react';

export function NavLink({ href, children }: Readonly<{ href: string; children: ReactNode }>) {
  const current = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'inline-flex h-control items-center rounded-control px-m font-medium text-foreground-2 no-underline',
        'hover:bg-background-subtle-hover hover:text-foreground-1 focus:outline-hidden focus-visible:focus-ring',
        current && 'text-brand-foreground',
      )}
    >
      {children}
    </Link>
  );
}
