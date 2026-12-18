import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { studioTenant } from '../../server/studio-access';

export const metadata: Metadata = {
  title: 'Studio · Canonical DS Dashboard',
  description: "Design System Studio: import, edit, publish and pin this tenant's design systems.",
  robots: { index: false, follow: false },
};

/**
 * A 404 unless the Studio is enabled (STUDIO_ENABLED=1, dev and e2e) and the Host is a
 * registered tenant host. The page and every action check again (see studio-access.ts).
 */
export default async function StudioLayout({ children }: { children: ReactNode }) {
  await studioTenant();
  return children;
}
