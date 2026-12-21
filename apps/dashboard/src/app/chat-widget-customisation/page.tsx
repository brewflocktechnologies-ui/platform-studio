import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { variantName, type Tenant } from '../../tenants';
import { embedSettings, publishedSystem, repository } from '../../server/design-systems';
import { platformOrigin } from '../../server/embed/config';
import { studioTenant } from '../../server/studio-access';
import { systemWidget } from '../../server/studio/embed-settings';
import { defaultWidget, emptyFieldValues, readStoredWidget, storedWidget, widgetSnippet, widgetValues } from '../../server/studio/widget';
import { ChatWidgetEditor } from '../tenant-ds/chat-widget-form';
import { SystemProvider } from '../tenant-ds/system-context';

export const metadata: Metadata = {
  title: 'Chat widget Customisation · Canonical DS Dashboard',
  description: "Chat widget Customisation: the embedded chat's copy, trigger, greeting and features, and its snippet.",
};

/**
 * The design system the page previews and names in the snippet: the tenant's default, or `?system=`, which must be one
 * of the tenant's published systems (a draft is not served to the embed yet); anything else is undefined (a 404).
 */
function selectedSystem(tenant: Tenant, requested: string | string[] | undefined): string | undefined {
  if (requested === undefined || requested === '') return tenant.systemId;
  return typeof requested === 'string' && tenant.systems.includes(requested) ? requested : undefined;
}

/** The tenant's published systems with their labels, for the picker: its name for its own, a variant's label (or name). */
async function systemChoices(tenant: Tenant): Promise<{ id: string; label: string }[]> {
  return Promise.all(
    tenant.systems.map(async (id) => ({
      id,
      label: id === tenant.systemId ? tenant.name : ((await repository.getDraft(id))?.label ?? variantName(tenant.id, id)),
    })),
  );
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The chat widget's settings, beside the Studio: one set per design system of the tenant. */
export default async function CustomisationPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  // The Studio layout checks too, but a page must never rely on its layout for access control.
  const tenant = await studioTenant();
  // `?system=` is never trusted: only this tenant's published systems are accepted.
  const systemId = selectedSystem(tenant, (await searchParams).system);
  if (!systemId) notFound();
  const origin = platformOrigin(process.env);
  const [settings, system, choices] = await Promise.all([embedSettings.get(tenant), publishedSystem(systemId), systemChoices(tenant)]);
  // Each design system has its own settings; a variant follows the default system's until it is saved on its own.
  const variant = systemId !== tenant.systemId;
  const { widget: stored, own } = systemWidget(settings, tenant, systemId);
  // A saved value this release no longer accepts is dropped alone (at its default) and named below; the rest are kept.
  const { widget, dropped } = readStoredWidget(stored);

  return (
    <>
      {/* Lit components for the preview: an esbuild bundle (scripts/build-lit.mjs), defined in the browser only. */}
      <script type="module" src="/vendor/ds-lit.js" async />
      {/*
        Wide windows: the page is pinned below the header (as tall as the window), the heading and the
        preview stay, and only the form scrolls. Narrow ones: an ordinary page.
      */}
      <div className="flex flex-col gap-xxl lg:fixed lg:inset-x-0 lg:top-20 lg:bottom-0 lg:mx-auto lg:max-w-300 lg:px-xxl" data-testid="customisation-page">
        <div className="flex flex-col gap-xs">
          <h1 className="text-700 leading-600">Chat widget Customisation</h1>
          <p className="text-400 text-foreground-2">
            {tenant.name} on <span className="font-monospace">{tenant.host}</span>. The old customisation form&apos;s settings, in their old places. The widget&apos;s copy and
            features are edited here and reach your sites through the snippet (Code Snippet tab); its looks are your design system&apos;s tokens, edited in the Studio.
          </p>
          {dropped.length ? (
            <p role="status" className="text-300 text-danger-foreground" data-testid="chat-widget-dropped">
              Some saved settings are no longer valid and show their defaults: <span className="font-monospace">{dropped.join(', ')}</span>. Save to keep the
              defaults, or set them again.
            </p>
          ) : null}
          {choices.length > 1 ? (
            // Each system has its own widget settings: the picker changes the settings edited, the preview's look and the snippet.
            <nav aria-label="Design systems" className="flex flex-wrap items-center gap-s" data-testid="system-selector">
              <span className="text-300 text-foreground-2">Design system:</span>
              {choices.map((c) => (
                <a
                  key={c.id}
                  href={c.id === tenant.systemId ? '/chat-widget-customisation' : `/chat-widget-customisation?system=${encodeURIComponent(c.id)}`}
                  aria-current={c.id === systemId ? 'page' : undefined}
                  className={
                    c.id === systemId
                      ? 'rounded-control bg-brand px-m py-xs text-300 font-semibold text-on-brand'
                      : 'rounded-control border-thin border-stroke-2 px-m py-xs text-300 text-brand-foreground underline'
                  }
                  data-testid={`system-option-${c.id}`}
                >
                  {c.label}
                </a>
              ))}
            </nav>
          ) : null}
        </div>
        {/* Save and Reset act on the picked system (resolved again by the actions against this tenant). */}
        <SystemProvider systemId={variant ? systemId : tenant.id}>
          <ChatWidgetEditor
            saved={widgetValues(widget)}
            defaults={widgetValues(variant ? storedWidget(settings.widget) : defaultWidget())}
            emptied={emptyFieldValues()}
            system={system}
            snippet={widgetSnippet(origin, systemId)}
            follows={variant ? { systemId: tenant.systemId, own } : undefined}
          />
        </SystemProvider>
      </div>
    </>
  );
}
