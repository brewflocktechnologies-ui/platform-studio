import 'server-only';
import { cookies, headers } from 'next/headers';
import { MODE_COOKIE, SYSTEM_COOKIE, modeFromCookie, systemFromCookie } from '@ds/engine/next';
import type { ColorModePreference } from '@brewflocktechnologies-ui/design-tokens';
import type { Tenant } from '../tenants';
import { tenantRegistry } from './design-systems';

/**
 * The tenant for this request, from the `Host` header only (see tenants.ts for
 * the trust requirement). No other request header can select a tenant, so a
 * spoofed header has no effect on any route, Studio actions included.
 */
export async function requestTenant(): Promise<Tenant> {
  return tenantRegistry.forHost((await headers()).get('host'));
}

/** The visitor's colour-mode preference from the mode cookie (`system` when absent or invalid). */
export async function requestModePreference(): Promise<ColorModePreference> {
  return modeFromCookie((await cookies()).get(MODE_COOKIE)?.value);
}

/**
 * The design system to render: the visitor's `ds-system` cookie when it names one of the tenant's systems, else the
 * tenant's default. The cookie never selects anything outside the tenant's own list (another tenant's system, or an
 * arbitrary id, is ignored).
 */
export async function requestSystemId(tenant: Tenant): Promise<string> {
  return systemFromCookie((await cookies()).get(SYSTEM_COOKIE)?.value, tenant.systems, tenant.systemId);
}
