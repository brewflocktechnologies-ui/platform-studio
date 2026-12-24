import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Tenant } from '../tenants';
import { isStudioAdminHost, studioEnabled } from './config';
import { tenantRegistry } from './storage';

/*
 * Who may use the Studio. Pages, route handlers and every Server Action call these
 * (proxy.ts applies the same host rule before any of them run).
 *
 * TODO(auth): the Studio has no authentication yet. Replace the STUDIO_ENABLED flag
 * and the admin-host rule with real admin authentication (an authenticated user with
 * an admin role for this tenant) before enabling the Studio anywhere but dev and e2e.
 */

/**
 * The tenant whose Studio this request may use: only when the Studio is enabled and
 * the `Host` is exactly a registered tenant host. Never the render fallback, so an
 * unknown host, a bare IP or a DNS-rebinding page gets nothing.
 */
export async function findStudioTenant(): Promise<Tenant | undefined> {
  if (!studioEnabled()) return undefined;
  return tenantRegistry.find((await headers()).get('host'));
}

/** As `findStudioTenant`, as a 404 otherwise. */
export async function studioTenant(): Promise<Tenant> {
  const tenant = await findStudioTenant();
  if (!tenant) notFound();
  return tenant;
}

/** True only on the configured admin host (STUDIO_ADMIN_HOST, with port): tenants are managed there. */
export async function isStudioAdminRequest(): Promise<boolean> {
  return isStudioAdminHost((await headers()).get('host'));
}

/**
 * The address of a tenant's own Studio, on its host: the request's scheme and port, the tenant's host name.
 * Only the admin host links to it, so the port is the admin host's.
 */
export async function tenantStudioUrl(tenantHost: string): Promise<string> {
  const h = await headers();
  const port = /:(\d+)$/.exec(h.get('host') ?? '')?.[1];
  const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ? 'https' : 'http';
  return `${proto}://${tenantHost}${port ? `:${port}` : ''}/tenant-ds`;
}

/**
 * Where tenants are managed: the configured admin host (`STUDIO_ADMIN_HOST`, with its port), reached with this request's
 * scheme. Undefined when no admin host is configured.
 */
export async function adminStudioUrl(): Promise<string | undefined> {
  const admin = process.env.STUDIO_ADMIN_HOST?.trim().toLowerCase();
  if (!admin) return undefined;
  const proto = (await headers()).get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' ? 'https' : 'http';
  return `${proto}://${admin}/tenant-ds`;
}

/**
 * The tenant this request edits: the host's own, or, on the admin host only, any registered tenant it names.
 * Undefined for a tenant the request may not edit, or that does not exist.
 */
export async function editedTenant(hostTenant: Tenant, requested: string | null | undefined): Promise<Tenant | undefined> {
  if (!requested || requested === hostTenant.id) return hostTenant;
  if (!(await isStudioAdminRequest())) return undefined;
  return (await tenantRegistry.all()).find((t) => t.id === requested);
}
