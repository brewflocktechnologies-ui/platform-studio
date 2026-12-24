'use client';

/**
 * The design system the Studio page is editing, for its forms: each one submits it as a hidden `system` field,
 * which the Server Actions resolve against the tenant (never trusted as sent). Absent means the tenant's own.
 * When the admin host edits another tenant, its id goes along as `tenant`.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { SYSTEM_FIELD, TENANT_FIELD } from '../../server/studio/system-field';

const SystemContext = createContext<string | undefined>(undefined);
const TenantContext = createContext<string | undefined>(undefined);

/** Set around the forms of another tenant than the host's. */
export function TenantProvider({ tenantId, children }: Readonly<{ tenantId?: string; children: ReactNode }>) {
  return <TenantContext.Provider value={tenantId}>{children}</TenantContext.Provider>;
}

export const useEditedTenant = () => useContext(TenantContext);

/** For a form about the tenant's systems that names none; `SystemField` includes it. */
export function TenantField() {
  const tenantId = useContext(TenantContext);
  return tenantId ? <input type="hidden" name={TENANT_FIELD} value={tenantId} /> : null;
}

export function SystemProvider({ systemId, children }: Readonly<{ systemId: string; children: ReactNode }>) {
  return <SystemContext.Provider value={systemId}>{children}</SystemContext.Provider>;
}

/** Put inside every form that acts on a design system. */
export function SystemField() {
  const systemId = useContext(SystemContext);
  return (
    <>
      <TenantField />
      {systemId ? <input type="hidden" name={SYSTEM_FIELD} value={systemId} /> : null}
    </>
  );
}
