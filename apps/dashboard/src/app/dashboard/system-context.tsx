'use client';

/**
 * The design system the Studio page is editing, for its forms: each one submits it as a hidden `system` field,
 * which the Server Actions resolve against the host tenant (never trusted as sent). Absent means the tenant's own.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { SYSTEM_FIELD } from '../../server/studio/system-field';

const SystemContext = createContext<string | undefined>(undefined);

export function SystemProvider({ systemId, children }: Readonly<{ systemId: string; children: ReactNode }>) {
  return <SystemContext.Provider value={systemId}>{children}</SystemContext.Provider>;
}

/** Put inside every form that acts on a design system. */
export function SystemField() {
  const systemId = useContext(SystemContext);
  return systemId ? <input type="hidden" name={SYSTEM_FIELD} value={systemId} /> : null;
}
