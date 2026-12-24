import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { documentAttributes, systemModeScript, tokensStylesheetHref } from '@ds/engine/next';
import { resolvePublished } from '../server/design-systems';
import { publishedFontFaces } from '../server/published-font';
import { requestModePreference, requestSystemId, requestTenant } from '../server/request';
import { findStudioTenant, isStudioAdminRequest } from '../server/studio-access';
import { ColorModeProvider } from './color-mode';
import { displayName } from './display-name';
import { ModeToggle } from './mode-toggle';
import { NavLink } from './nav-link';
// import { TenantSwitcher } from './tenant-switcher'; // The header's tenant switcher is switched off for now (see below).
import './globals.css';

export const metadata: Metadata = {
  title: 'Canonical DS Dashboard',
  description: 'Design System Studio and chat widget customisation, themed by the tenant design system.',
};

/**
 * First paint is already themed: the server renders the tenant's design system
 * and the cookie's mode on <html>, links that version's tokens.css (both modes),
 * and for `system` an inline script resolves the OS scheme before paint. A
 * version whose manifest lists web fonts also gets their `@font-face` rules.
 * Reading headers and cookies makes every route dynamic (Cache Components off).
 */
export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const [tenant, preference] = await Promise.all([requestTenant(), requestModePreference()]);
  const published = await resolvePublished(await requestSystemId(tenant));
  const { systemId, version } = published;
  const [fontFaces, studioTenant, admin] = await Promise.all([publishedFontFaces(published), findStudioTenant(), isStudioAdminRequest()]);
  // The header's tenant switcher is switched off for now; the admin's Tenant step opens each tenant's own Studio.
  // The tenant list is shown only where the Studio is open (never on a host that gets a 404 there).
  // const switchable = studioTenant ? (await tenantRegistry.all()).map(({ id, name, host }) => ({ id, name, host })) : [];

  return (
    <html lang="en" {...documentAttributes(systemId, preference)} suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href={tokensStylesheetHref('/ds', systemId, version)} />
        {fontFaces ? <style data-testid="tenant-font-face">{fontFaces}</style> : null}
        <script dangerouslySetInnerHTML={{ __html: systemModeScript() }} />
        {/* `data-js` tells the stylesheet that script runs: without it the Studio shows every step and fallback form (globals.css). */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.dataset.js='';" }} />
      </head>
      <body>
        <ColorModeProvider systemId={systemId} initialPreference={preference}>
          <header className="sticky top-0 z-10 flex items-center gap-xxl border-b-thin border-stroke-2 bg-surface-raised px-xxl py-s shadow-2">
            <div className="flex flex-col">
              <span className="text-400 font-semibold" data-testid="tenant-name">
                {displayName(tenant.name)}
              </span>
              <span className="text-200 text-foreground-3">Studio</span>
            </div>
            <nav aria-label="Main" className="flex items-center gap-xs">
              {studioTenant ? <NavLink href="/tenant-ds" designHref={admin ? '/tenant-ds?step=systems' : undefined}>Tenant Design System</NavLink> : null}
              {studioTenant ? <NavLink href="/chat-widget-customisation" hideOnTenantList={admin}>Chatwidget Customisation</NavLink> : null}
            </nav>
            <div className="ms-auto flex items-center gap-l">
              {/* {studioTenant && switchable.length > 1 ? <TenantSwitcher tenants={switchable} currentId={studioTenant.id} /> : null} */}
              <ModeToggle />
            </div>
          </header>
          <main className="mx-auto flex max-w-300 flex-col gap-xxl px-xxl py-xxxl">{children}</main>
        </ColorModeProvider>
      </body>
    </html>
  );
}
