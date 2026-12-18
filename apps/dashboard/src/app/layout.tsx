import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { documentAttributes, systemModeScript, tokensStylesheetHref } from '@ds/engine/next';
import { resolvePublished } from '../server/design-systems';
import { publishedFontFaces } from '../server/published-font';
import { requestModePreference, requestSystemId, requestTenant } from '../server/request';
import { findStudioTenant } from '../server/studio-access';
import { ColorModeProvider } from './color-mode';
import { NavLink } from './nav-link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Canonical DS Dashboard',
  description: 'Workspace overview: monthly recurring revenue, active users, churn and open tickets, themed by the tenant design system.',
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
  const [fontFaces, studioTenant] = await Promise.all([publishedFontFaces(published), findStudioTenant()]);

  return (
    <html lang="en" {...documentAttributes(systemId, preference)} suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href={tokensStylesheetHref('/ds', systemId, version)} />
        {fontFaces ? <style data-testid="tenant-font-face">{fontFaces}</style> : null}
        <script dangerouslySetInnerHTML={{ __html: systemModeScript() }} />
      </head>
      <body>
        <ColorModeProvider systemId={systemId} initialPreference={preference}>
          <header className="sticky top-0 z-10 flex items-center gap-xxl border-b-thin border-stroke-2 bg-surface-raised px-xxl py-s shadow-2">
            <div className="flex flex-col">
              <span className="text-400 font-semibold" data-testid="tenant-name">
                {tenant.name}
              </span>
              <span className="text-200 text-foreground-3">Dashboard</span>
            </div>
            <nav aria-label="Main" className="flex items-center gap-xs">
              <NavLink href="/">Overview</NavLink>
              <NavLink href="/settings">Settings</NavLink>
              {studioTenant ? <NavLink href="/studio">Studio</NavLink> : null}
              {studioTenant ? <NavLink href="/studio/customisation">Customisation</NavLink> : null}
            </nav>
          </header>
          <main className="mx-auto flex max-w-300 flex-col gap-xxl px-xxl py-xxxl">{children}</main>
        </ColorModeProvider>
      </body>
    </html>
  );
}
