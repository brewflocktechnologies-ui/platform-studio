import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { store, tenantRegistry } from '../../../server/design-systems';
import { isStudioAdminRequest, studioTenant } from '../../../server/studio-access';
import { listThemes } from '../../../server/themes';
import { linkClass } from '../ui';
import { ThemeCard } from './theme-card';

export const metadata: Metadata = { title: 'Tenant themes · Canonical DS Dashboard' };

/** `localhost:3000` → `:3000`; a host without a port → ''. Tenant Studios are served on the admin host's port. */
const portOf = (host: string) => /:\d+$/.exec(host)?.[0] ?? '';

/**
 * Platform admin: every tenant's design system, light and dark, in one place. Admin host only: the Studio's own
 * layout and proxy.ts already 404 any other host, and this page checks again (a page never relies on its layout).
 * Read straight from the store and the tenant registry, so a tenant published a moment ago is listed on refresh.
 */
export default async function ThemesPage() {
  await studioTenant();
  if (!(await isStudioAdminRequest())) notFound();

  const requestHost = (await headers()).get('host') ?? '';
  const protocol = (await headers()).get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  const entries = await listThemes({ tenants: tenantRegistry, store });
  const tenantCount = new Set(entries.map((e) => e.tenant.id)).size;
  const variantCount = entries.filter((e) => !e.default).length;
  const systemNoun = variantCount === 1 ? 'system' : 'systems';

  return (
    <>
      {/* Lit components for the previews: an esbuild bundle (scripts/build-lit.mjs), defined in the browser only. */}
      <script type="module" src="/vendor/ds-lit.js" async />
      <div className="flex flex-col gap-xs">
        <h1 className="text-600 leading-400 font-semibold">Tenant themes</h1>
        <p className="text-400 text-foreground-2" data-testid="themes-count">
          {tenantCount} {tenantCount === 1 ? 'tenant' : 'tenants'}
          {variantCount ? `, ${variantCount} extra design ${systemNoun}` : ''}. Open a card for its light and dark preview.
        </p>
        <p className="text-300">
          <a href="/tenant-ds" className={linkClass}>
            Back to the Studio
          </a>
        </p>
      </div>
      <div className="flex flex-col gap-m" data-testid="theme-list">
        {entries.map((entry) => {
          const query = entry.default ? '' : `?system=${encodeURIComponent(entry.systemId)}`;
          return <ThemeCard key={entry.key} entry={entry} studioUrl={`${protocol}://${entry.tenant.host}${portOf(requestHost)}/tenant-ds${query}`} />;
        })}
      </div>
    </>
  );
}
