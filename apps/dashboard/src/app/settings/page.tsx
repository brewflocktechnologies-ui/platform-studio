import type { Metadata } from 'next';
import { Card } from '@ds/react';
import { parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { store } from '../../server/design-systems';
import { requestSystemId, requestTenant } from '../../server/request';
import { ModePicker } from './mode-picker';
import { SystemPicker, type SystemOption } from './system-picker';

export const metadata: Metadata = {
  title: 'Settings · Canonical DS Dashboard',
  description: 'Choose the colour mode and, where the site has several, the design system this browser uses.',
};

/** A system's display name from its published manifest (its id when it cannot be read). */
async function labelOf(id: string): Promise<string> {
  try {
    const version = await store.getCurrent(id);
    const artifacts = version ? await store.getVersion(id, version) : undefined;
    return artifacts ? parseArtifacts(artifacts).manifest.label : id;
  } catch {
    return id;
  }
}

export default async function SettingsPage() {
  const tenant = await requestTenant();
  const current = await requestSystemId(tenant);
  // The picker is for tenants with more than one design system.
  const systems: SystemOption[] =
    tenant.systems.length > 1 ? await Promise.all(tenant.systems.map(async (id) => ({ id, label: await labelOf(id) }))) : [];
  return (
    <>
      <h1 className="text-700 leading-600">Settings</h1>
      <Card headingLevel={2} title="Appearance" subtitle="Colour mode for this browser" className="max-w-120">
        <ModePicker />
      </Card>
      {systems.length > 1 ? (
        <Card headingLevel={2} title="Design system" subtitle="Which of this site's design systems to use in this browser" className="max-w-120">
          <SystemPicker systems={systems} current={current} />
        </Card>
      ) : null}
    </>
  );
}
