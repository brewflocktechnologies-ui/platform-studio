import { Card } from '@ds/react';
import { canonicalTokens, colorModes, parseArtifacts, presetList, type ColorMode } from '@brewflocktechnologies-ui/design-tokens';
import type { CompileReport, Issue } from '@brewflocktechnologies-ui/design-tokens/compile';
import { notFound, redirect } from 'next/navigation';
import { isVariantOf, seedTenants, variantName, type Tenant } from '../../tenants';
import { presets } from '../../server/catalog';
import { embedRegistry, embedSettings, repository, resolvePublished, store, studio, tenantRegistry } from '../../server/design-systems';
import { platformOrigin } from '../../server/embed/config';
import { isStudioAdminRequest, studioTenant } from '../../server/studio-access';
import { draftFontFaceCss, fontFamilyName } from '../../server/studio/fonts';
import { mappingChoices, sourcePaths } from '../../server/studio/inputs';
import type { StudioDraft, VersionRecord } from '../../server/studio/repository';
import { MAPPING_FIELD_PREFIX } from '../../server/studio/validation';
import { nextVersion, publishBumps } from '../../server/studio/versions';
import { widgetSnippet } from '../../server/studio/widget';
import { fontStacks } from '../../studio/options';
import {
  ApplyAllFixesForm,
  ApplyFixForm,
  DeleteSystemForm,
  DeleteTenantForm,
  FontForm,
  MappingForm,
  NewSystemForm,
  PublishForm,
  RenameSystemForm,
  RollbackForm,
  TenantForm,
  UpdateTenantForm,
  type CanonicalGroup,
} from './draft-forms';
import { AddOriginForm, IssueKeyForm, RemoveOriginForm, RevokeKeyForm } from './embed-forms';
import { DesignSystemPreview } from './preview';
import { DtcgImportForm, ExportZipForm, SeedWizard, ShadcnImportForm, TemplateForm, type ColorDefaults } from './start-forms';
import { SystemProvider } from './system-context';
import { CodeBlock } from './code-block';
import { Swatch } from './ui';

const presetOptions = presetList.map((p) => ({ value: p.id, label: p.label }));
const flowLabels: Record<StudioDraft['flow'], string> = {
  template: 'Template',
  seed: 'Brand basics',
  dtcg: 'DTCG import',
  shadcn: 'shadcn theme import',
};
const modeLabels: Record<ColorMode, string> = { light: 'Light', dark: 'Dark' };

const canonicalGroups: CanonicalGroup[] = [...new Set(canonicalTokens.map((t) => t.domain))].map((domain) => ({
  domain,
  names: canonicalTokens.filter((t) => t.domain === domain).map((t) => t.name),
}));

/** The colour pickers start from the tenant's published brand (or the default preset's, if that cannot be read). */
async function colorDefaults(tenant: Tenant, systemId: string): Promise<ColorDefaults> {
  // A variant starts from its own published brand once it has one, else from the tenant's default system.
  const published = await resolvePublished(tenant.systems.includes(systemId) ? systemId : tenant.systemId);
  const { systemId: shownId, version } = published;
  const artifacts = await store.getVersion(shownId, version).catch(() => undefined);
  const light = artifacts ? parseArtifacts(artifacts).tokens.light : presets.find((p) => p.manifest.id === 'default')!.tokens.light;
  return { primary: light['color.brand.background'], secondary: light['color.brand.foreground'], neutral: light['color.foreground.2'] };
}


function IssueList({ title, issues, tone }: Readonly<{ title: string; issues: Issue[]; tone: 'danger' | 'warning' }>) {
  if (issues.length === 0) return null;
  return (
    <div className="flex flex-col gap-xs" data-testid={`diagnostics-${tone}`}>
      <h4 className="text-300 font-semibold">
        {title} ({issues.length})
      </h4>
      <ul className={tone === 'danger' ? 'flex flex-col gap-xxs text-300 text-danger-foreground' : 'flex flex-col gap-xxs text-300 text-warning-foreground'}>
        {issues.map((issue) => (
          <li key={`${issue.token}|${issue.mode ?? ''}|${issue.reason}`}>
            <span className="font-monospace">{issue.token}</span>
            {issue.mode ? ` (${issue.mode})` : ''}: {issue.reason}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ContrastReport({ report }: Readonly<{ report: CompileReport }>) {
  const suggestions = new Map(report.suggestions.map((s) => [`${s.mode}|${s.fg}|${s.bg}`, s]));
  return (
    // Focus returns here after a fix is applied (its row disappears).
    <div id="contrast-results" tabIndex={-1} className="flex flex-col gap-l focus:outline-hidden">
      {report.fix ? (
        <div className="flex flex-col gap-s">
          <p className="text-300">
            {report.fix.passed
              ? 'Applying every suggestion together passes the gate. The values are pinned to your draft, so regeneration keeps them.'
              : 'The joint fix plan does not pass on its own; apply it, then review the remaining pairs.'}
          </p>
          <ApplyAllFixesForm />
        </div>
      ) : null}
      {colorModes.map((mode) => {
        const results = report.contrast.filter((r) => r.mode === mode);
        const failing = results.filter((r) => !r.pass);
        return (
          <div key={mode} className="flex flex-col gap-s" data-testid={`contrast-${mode}`}>
            <h4 className="text-300 font-semibold">
              {modeLabels[mode]}: {results.length - failing.length} of {results.length} pairs pass
            </h4>
            {failing.length ? (
              <table className="w-full text-300">
                <caption className="sr-only">Failing contrast pairs in {mode} mode</caption>
                <thead>
                  <tr className="text-200 text-foreground-2">
                    <th scope="col" className="py-xs pe-m text-start font-semibold">
                      Pair
                    </th>
                    <th scope="col" className="py-xs pe-m text-start font-semibold">
                      Ratio
                    </th>
                    <th scope="col" className="py-xs pe-m text-start font-semibold">
                      Suggested fix
                    </th>
                    <th scope="col" className="py-xs text-start font-semibold">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {failing.map((r) => {
                    const s = suggestions.get(`${mode}|${r.fg}|${r.bg}`);
                    return (
                      <tr key={`${r.fg}|${r.bg}`} className="border-t-thin border-stroke-2 align-top" data-testid="contrast-failure">
                        <th scope="row" className="py-xs pe-m text-start font-regular">
                          <span className="font-monospace">{r.fg}</span> on <span className="font-monospace">{r.bg}</span>
                        </th>
                        <td className="py-xs pe-m">
                          {r.ratio.toFixed(2)}:1 (needs {r.min}:1)
                        </td>
                        <td className="py-xs pe-m">
                          {s ? (
                            <span className="flex flex-col gap-xxs">
                              <span className="font-monospace">{s.token}</span>
                              <span className="flex flex-wrap items-center gap-xs">
                                <Swatch value={s.current} /> → <Swatch value={s.suggested} /> ({s.suggestedRatio.toFixed(2)}:1)
                              </span>
                            </span>
                          ) : (
                            'No suggestion'
                          )}
                        </td>
                        <td className="py-xs">{s ? <ApplyFixForm mode={mode} fg={r.fg} bg={r.bg} /> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function blockedMessage(report: CompileReport): string | undefined {
  if (report.passed) return undefined;
  const failures = report.contrast.filter((r) => !r.pass).length;
  return `Publishing is blocked: the draft has ${report.errors.length} error(s) and ${failures} failing contrast pair(s). Fix them above, then publish.`;
}

async function TenantsSection({ hostTenantId }: Readonly<{ hostTenantId: string }>) {
  const tenants = await tenantRegistry.all();
  return (
    <Card headingLevel={2} title="Tenants" subtitle="Hosts and the design system each one renders. Tenants are data: add one here, then open its Studio on its host.">
      <div className="flex flex-col gap-l">
        <table className="w-full text-300" data-testid="tenant-list">
          <caption className="sr-only">Registered tenants</caption>
          <thead>
            <tr className="text-200 text-foreground-2">
              {['Name', 'Host', 'Id', 'Design system'].map((h) => (
                <th key={h} scope="col" className="py-xs pe-m text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tenants.map((t) => (
              <tr key={t.id} className="border-t-thin border-stroke-2">
                <th scope="row" className="py-xs pe-m text-start font-regular">
                  {t.name}
                </th>
                <td className="py-xs pe-m font-monospace">{t.host}</td>
                <td className="py-xs pe-m font-monospace">{t.id}</td>
                <td className="py-xs pe-m font-monospace">{t.systems.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-300">
          <a href="/tenant-ds/themes" className="text-brand-foreground underline" data-testid="themes-link">
            View every tenant&apos;s theme, light and dark
          </a>
        </p>
        <TenantForm />
        <section aria-labelledby="manage-tenants-heading" className="flex flex-col gap-s border-t-thin border-stroke-2 pt-l">
          <h3 id="manage-tenants-heading">Edit or delete a tenant</h3>
          {tenants.map((t) => {
            const seeded = seedTenants.some((s) => s.id === t.id);
            const serving = t.id === hostTenantId;
            return (
              <details key={t.id} className="rounded-control border-thin border-stroke-2 px-m py-s" data-testid={`tenant-manage-${t.id}`}>
                <summary className="cursor-pointer text-300 font-semibold">
                  {t.name} <span className="font-monospace font-regular">({t.id})</span>
                </summary>
                <div className="flex flex-col gap-l pt-m">
                  <UpdateTenantForm id={t.id} name={t.name} host={t.host} />
                  {seeded || serving ? (
                    <p className="text-300 text-foreground-2" data-testid={`tenant-delete-refused-${t.id}`}>
                      {seeded ? `${t.name} is part of the platform and cannot be deleted.` : `${t.name} serves this admin page: delete it from another admin host.`}
                    </p>
                  ) : (
                    <DeleteTenantForm id={t.id} name={t.name} />
                  )}
                </div>
              </details>
            );
          })}
        </section>
      </div>
    </Card>
  );
}

async function DraftSections({ tenant, systemId }: Readonly<{ tenant: Tenant; systemId: string }>) {
  let compiled: Awaited<ReturnType<typeof studio.compileDraft>>;
  try {
    compiled = await studio.compileDraft(tenant, systemId);
  } catch (error) {
    // A draft that no longer compiles (or a store that cannot be read) must not take the Studio down.
    console.error(`[studio] cannot compile the draft of "${systemId}"`, error);
    return (
      <Card headingLevel={2} title="Draft">
        <p className="text-300 text-danger-foreground" data-testid="draft-broken">
          The draft could not be compiled. Start a new draft above; your published versions are not affected.
        </p>
      </Card>
    );
  }
  if (!compiled) {
    return (
      <Card headingLevel={2} title="Draft">
        <p className="text-300 text-foreground-2" data-testid="no-draft">
          No draft yet. Start one above.
        </p>
      </Card>
    );
  }
  const { draft, result } = compiled;
  const { report, system } = result;
  const mappingRows = sourcePaths(draft.source).other;
  const choices = mappingChoices(draft.mapping);
  const existing = await store.listVersions(systemId);
  const bumps = publishBumps.map((bump) => ({
    bump,
    label: bump === 'minor' ? 'Minor (default)' : 'Major',
    version: nextVersion(existing, bump),
  }));

  const filledFrom = draft.extends ? `, gaps filled from ${presetList.find((p) => p.id === draft.extends)?.label ?? draft.extends}` : '';

  return (
    <>
      <Card
        headingLevel={2}
        title="Draft"
        subtitle={`${flowLabels[draft.flow]}${filledFrom}. Saved ${new Date(draft.updatedAt).toUTCString()}.`}
        data-testid="draft"
      >
        <div className="flex flex-col gap-m">
          <p className="text-300" data-testid="gate-status">
            {report.passed ? 'The draft passes the publish gate.' : 'The draft does not pass the publish gate yet.'}
          </p>
          <IssueList title="Errors" issues={report.errors} tone="danger" />
          <IssueList title="Warnings" issues={report.warnings} tone="warning" />
          {report.unmapped.length ? (
            <p className="text-300 text-foreground-2">{report.unmapped.length} source token(s) are not mapped to a canonical slot.</p>
          ) : null}
        </div>
      </Card>

      {mappingRows.length ? (
        <Card headingLevel={2} title="Mapping" subtitle="Choose a canonical slot for source tokens whose names are not canonical. Tokens left unmapped are ignored.">
          <MappingForm rows={mappingRows.map((path) => ({ path, mapped: choices[path] ?? '' }))} groups={canonicalGroups} fieldPrefix={MAPPING_FIELD_PREFIX} />
        </Card>
      ) : null}

      {draft.font ? <style>{draftFontFaceCss(systemId, draft.font)}</style> : null}
      {system ? (
        <>
          <Card headingLevel={2} title="Contrast" subtitle="WCAG AA for every pair the components render, per mode." data-testid="contrast-report">
            <ContrastReport report={report} />
          </Card>
          <Card headingLevel={2} title="Preview" subtitle="React and Lit components rendered with the draft's tokens, scoped to this preview.">
            <div data-testid="draft-preview">
              <DesignSystemPreview system={system} label="Draft preview" />
            </div>
          </Card>
        </>
      ) : null}

      <Card headingLevel={2} title="Font" subtitle="Upload a web font for the base font family. Only .woff2 files you are licensed to embed.">
        <div className="flex flex-col gap-m">
          {draft.font ? (
            <p className="text-300" data-testid="draft-font">
              Current: {draft.font.name}, CSS family <span className="font-monospace">{fontFamilyName(systemId, draft.font.name)}</span>, falling back to{' '}
              {fontStacks[draft.font.fallback].label}.
            </p>
          ) : null}
          <FontForm />
        </div>
      </Card>

      <Card headingLevel={2} title="Publish" subtitle={
          systemId === tenant.id
            ? `Publishing makes the draft the design system of ${tenant.host}.`
            : `Publishing makes ${systemId} available on ${tenant.host}: visitors choose it in Settings, and it can be embedded with data-system.`
        }>
        <PublishForm bumps={bumps} blocked={blockedMessage(report)} />
      </Card>
    </>
  );
}

function publishedLabel(record: Pick<VersionRecord, 'publishedAt' | 'reason'> | undefined): string {
  if (!record) return 'Not from the Studio';
  const suffix = record.reason === 'recompile' ? ' (recompile)' : '';
  return `${new Date(record.publishedAt).toUTCString()}${suffix}`;
}

async function VersionsSection({ tenant, systemId }: Readonly<{ tenant: Tenant; systemId: string }>) {
  const versions = await studio.versions(tenant, systemId);
  return (
    <Card headingLevel={2} title="Versions" subtitle="Published versions are immutable. Making an older one current is a rollback.">
      {versions.length ? (
        // Focus returns here after a rollback (the row that was clicked changes).
        <table id="versions-table" tabIndex={-1} className="w-full text-300 focus:outline-hidden" data-testid="versions">
          <caption className="sr-only">Published versions of {systemId}</caption>
          <thead>
            <tr className="text-200 text-foreground-2">
              {['Version', 'Published', 'Canonical', 'Status'].map((h) => (
                <th key={h} scope="col" className="py-xs pe-m text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.version} className="border-t-thin border-stroke-2" data-testid={`version-${v.version}`}>
                <th scope="row" className="py-xs pe-m text-start font-monospace font-regular">
                  {v.version}
                </th>
                <td className="py-xs pe-m">{publishedLabel(v.record)}</td>
                <td className="py-xs pe-m">{v.record?.canonicalVersion ?? ''}</td>
                <td className="py-xs">{v.current ? <span className="font-semibold text-success-foreground">Current</span> : <RollbackForm version={v.version} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-300 text-foreground-2">Nothing published from the Studio yet.</p>
      )}
    </Card>
  );
}

/** The Embed card, for the design system the Studio edits (`systemId`): its snippet names it once it is published. */
async function EmbedSection({ tenant, systemId }: Readonly<{ tenant: Tenant; systemId: string }>) {
  const origin = platformOrigin(process.env);
  // The embed auth API's own registry decides, so the card never disagrees with the token endpoint.
  const [settings, embeddable] = await Promise.all([embedSettings.get(tenant), embedRegistry.byId(tenant.id).then(Boolean)]);
  // A variant the Studio edits is embedded by its own id once published; until then (a draft), the default's snippet.
  const variant = systemId !== tenant.systemId && isVariantOf(tenant.id, systemId) ? systemId : undefined;
  const embedded = variant && tenant.systems.includes(variant) ? variant : tenant.systemId;
  // Each system's own widget settings (a variant follows the default's until it has its own).
  const snippet = widgetSnippet(origin, embedded);
  const own = tenant.systemId === tenant.id;
  let systemNote = `Until the first publish, ${tenant.host} renders the built-in ${tenant.systemId}. Publishing switches it, once, to its own id "${tenant.id}", which then never changes: update the snippet after the first publish.`;
  if (own) systemNote = `data-system="${tenant.id}" is this tenant's own design system id. It never changes: publishing and rollbacks change what it renders, not the id.`;
  if (embedded === variant) {
    systemNote = `data-system="${variant}" is the design system you are editing, embedded with the same widget settings, origins and secrets as ${tenant.id}. Its id never changes: publishing and rollbacks change what it renders.`;
  }
  const variants = tenant.systems.filter((s) => isVariantOf(tenant.id, s));
  const tokenExample = [
    `curl -X POST ${origin}/api/embed/token \\`,
    '  -H "Authorization: Bearer $DS_EMBED_SECRET" \\',
    '  -H "Content-Type: application/json" \\',
    `  -d '{"tenant":"${tenant.id}","sub":"<your user id>","origin":"${settings.allowedOrigins[0] ?? 'https://shop.example.com'}","name":"<display name>"}'`,
  ].join('\n');
  const pageExample = [
    '<script>',
    '  // Your page asks your own backend for a short-lived token (the secret never reaches the browser).',
    '  window.dsChat = { getToken: () => fetch("/your-backend/embed-token", { method: "POST" }).then((r) => r.ok ? r.json().then((b) => b.token) : undefined) };',
    '</script>',
    snippet,
  ].join('\n');

  return (
    <Card headingLevel={2} title="Embed" subtitle="Put the chat widget on your sites: allow their origins, give your backend a secret, add the snippet.">
      {/* Focus returns here when a removed origin's or revoked key's row disappears. */}
      <div id="embed-settings" tabIndex={-1} className="flex flex-col gap-l focus:outline-hidden">
        {embeddable ? null : (
          <p className="rounded-control border-thin border-warning-border bg-warning-background px-m py-s text-300 text-warning-foreground" data-testid="embed-not-ready">
            The chat can be embedded only with this tenant&apos;s own design system. Publish it first: until then {tenant.host} renders the built-in{' '}
            {tenant.systemId}, which belongs to no tenant. (The platform tenant renders default and cannot embed the chat.)
          </p>
        )}

        <section aria-labelledby="embed-snippet-heading" className="flex flex-col gap-s">
          <h3 id="embed-snippet-heading">Snippet</h3>
          <CodeBlock code={snippet} label="the snippet" testid="embed-snippet" />
          <p className="text-300 text-foreground-2">
            The launcher hint, the greeting and the chat window&apos;s copy and features are its data-* attributes:{' '}
            <a
              href={embedded === tenant.systemId ? '/chat-widget-customisation' : `/chat-widget-customisation?system=${encodeURIComponent(embedded)}`}
              className="text-brand-foreground underline"
              data-testid="embed-customise-link"
            >
              customise them on the Customisation page
            </a>
            .
          </p>
          {variant && embedded !== variant ? (
            <p className="text-300 text-foreground-2" data-testid="embed-variant-draft">
              {variant} is not published yet, so the snippet names {tenant.systemId}: the embed serves published design systems only. Publish {variant} to embed it.
            </p>
          ) : null}
          <p className="text-300 text-foreground-2">
            {systemNote}
          </p>
          {variants.length ? (
            <div className="flex flex-col gap-xs" data-testid="embed-variants">
              <p className="text-300 text-foreground-2">
                This tenant&apos;s other design systems embed the same way: use one of these ids as data-system. Origins and secrets below apply to all of them.
              </p>
              <ul className="flex flex-col gap-xxs font-monospace text-300">
                {variants.map((v) => (
                  <li key={v} data-testid={`embed-variant-${v}`}>
                    data-system=&quot;{v}&quot;
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="embed-origins-heading" className="flex flex-col gap-s">
          <h3 id="embed-origins-heading">Allowed origins</h3>
          <p className="text-300 text-foreground-2">Only these sites can show the chat panel (its frame-ancestors) and get tokens for it.</p>
          {settings.allowedOrigins.length ? (
            <ul className="flex flex-col gap-xs" data-testid="embed-origins">
              {settings.allowedOrigins.map((o) => (
                <li key={o} className="flex flex-wrap items-center justify-between gap-s border-t-thin border-stroke-2 pt-xs">
                  <span className="font-monospace text-300">{o}</span>
                  <RemoveOriginForm origin={o} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-300 text-foreground-2">No origins yet: the chat cannot be embedded anywhere.</p>
          )}
          <AddOriginForm />
        </section>

        <section aria-labelledby="embed-keys-heading" className="flex flex-col gap-s">
          <h3 id="embed-keys-heading">Backend secrets</h3>
          <p className="text-300 text-foreground-2">
            Your backend exchanges a secret for a short-lived token for each signed-in user. Rotate by issuing a new secret, deploying it, then
            revoking the old key.
          </p>
          {settings.keys.length ? (
            <ul className="flex flex-col gap-xs" data-testid="embed-keys">
              {settings.keys.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-s border-t-thin border-stroke-2 pt-xs">
                  <span className="text-300">
                    <span className="font-monospace">{k.id}</span>, issued {new Date(k.createdAt).toUTCString()}
                  </span>
                  <RevokeKeyForm keyId={k.id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-300 text-foreground-2">No active secrets.</p>
          )}
          <IssueKeyForm />
        </section>

        <section aria-labelledby="embed-backend-heading" className="flex flex-col gap-s">
          <h3 id="embed-backend-heading">Your backend and page</h3>
          <p className="text-300 text-foreground-2">From your server (never the browser), for the signed-in user, bound to the page&apos;s origin:</p>
          <CodeBlock code={tokenExample} label="the token request" testid="embed-backend-example" />
          <p className="text-300 text-foreground-2">On your page, return that token from getToken (tokens are single use: fetch a new one on every call):</p>
          <CodeBlock code={pageExample} label="the page code" />
        </section>
      </div>
    </Card>
  );
}

/** The label a design system shows in the selector: the tenant's name for its own, the variant's label (or name) otherwise. */
async function systemChoices(tenant: Tenant, current: string): Promise<{ id: string; label: string }[]> {
  const published = [tenant.id, ...tenant.systems.filter((s) => isVariantOf(tenant.id, s))];
  // Variants with a draft but no publish yet are not in the tenant's list: list them too, so they can be reopened or deleted.
  const unpublished = (await repository.listSystemIds(tenant.id)).filter((id) => isVariantOf(tenant.id, id) && !published.includes(id));
  const ids = [...published, ...unpublished];
  if (!ids.includes(current)) ids.push(current);
  const choices = await Promise.all(
    ids.map(async (id) => ({
      id,
      draft: !published.includes(id),
      label: id === tenant.id ? tenant.name : ((await repository.getDraft(id))?.label ?? variantName(tenant.id, id)),
    })),
  );
  // A listed id without a draft or a registration (the page's own, never saved) has nothing to show.
  return choices.map(({ id, label, draft }) => ({ id, label: draft ? `${label} (draft)` : label }));
}

async function SystemsSection({ tenant, systemId }: Readonly<{ tenant: Tenant; systemId: string }>) {
  const choices = await systemChoices(tenant, systemId);
  return (
    <Card
      headingLevel={2}
      title="Design systems"
      subtitle={`${tenant.name} can have several design systems, each with light and dark. Visitors of ${tenant.host} choose one in Settings once there is more than one.`}
    >
      <div className="flex flex-col gap-l">
        {choices.length > 1 ? (
          <nav aria-label="Design systems" className="flex flex-wrap gap-s" data-testid="system-selector">
            {choices.map((c) => (
              <a
                key={c.id}
                href={c.id === tenant.id ? '/tenant-ds' : `/tenant-ds?system=${encodeURIComponent(c.id)}`}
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
        <section aria-labelledby="new-system-heading" className="flex flex-col gap-m">
          <h3 id="new-system-heading">New design system</h3>
          <NewSystemForm tenantId={tenant.id} />
        </section>
        <section aria-labelledby="manage-system-heading" className="flex flex-col gap-m border-t-thin border-stroke-2 pt-l" data-testid="manage-system">
          <h3 id="manage-system-heading">Rename or delete {systemId}</h3>
          {systemId === tenant.id ? (
            <p className="text-300 text-foreground-2" data-testid="manage-system-default">
              This is {tenant.name}&apos;s own design system. It is named after the tenant and removed with it: edit or delete the tenant on the admin host.
            </p>
          ) : (
            <SystemProvider systemId={systemId}>
              <RenameSystemForm label={choices.find((c) => c.id === systemId)?.label ?? variantName(tenant.id, systemId)} />
              <DeleteSystemForm systemId={systemId} />
            </SystemProvider>
          )}
        </section>
      </div>
    </Card>
  );
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function StudioPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  // The layout checks too, but a page must never rely on its layout for access control.
  const tenant = await studioTenant();
  // `?system=` is never trusted: the Studio resolves it against this host's tenant (a 404 for anything else).
  const params = await searchParams;
  const requested = params.system;
  // The chat widget was the Studio's second tab; it is its own page now.
  if (params.tab === 'chat') redirect('/chat-widget-customisation');
  const systemId = Array.isArray(requested) ? undefined : await studio.resolveSystem(tenant, requested);
  if (!systemId) notFound();
  const [colors, admin] = await Promise.all([colorDefaults(tenant, systemId), isStudioAdminRequest()]);

  return (
    <>
      {/* Lit components for the previews: an esbuild bundle (scripts/build-lit.mjs), defined in the browser only. */}
      <script type="module" src="/vendor/ds-lit.js" async />
      <div className="flex flex-col gap-xs">
        <h1 className="text-700 leading-600">Design System Studio</h1>
        <p className="text-400 text-foreground-2">
          {tenant.name} on <span className="font-monospace">{tenant.host}</span>, rendering <span className="font-monospace">{tenant.systemId}</span>.
        </p>
        {systemId !== tenant.id ? (
          <p className="text-300 text-foreground-2" data-testid="editing-system">
            Editing the design system <span className="font-monospace">{systemId}</span>.
          </p>
        ) : null}
      </div>

      <DesignTab tenant={tenant} systemId={systemId} colors={colors} admin={admin} />
    </>
  );
}

/** The design systems, and the embed's origins and secrets. */
function DesignTab({ tenant, systemId, colors, admin }: Readonly<{ tenant: Tenant; systemId: string; colors: ColorDefaults; admin: boolean }>) {
  return (
    <>
      {admin ? <TenantsSection hostTenantId={tenant.id} /> : null}

      <SystemsSection tenant={tenant} systemId={systemId} />

      <SystemProvider systemId={systemId}>
        <Card headingLevel={2} title="Start a draft" subtitle="Each start replaces the current draft's source; an uploaded font is kept.">
          <div className="flex flex-col gap-xl">
            <section aria-labelledby="start-template" className="flex flex-col gap-m">
              <h3 id="start-template">From a template</h3>
              <TemplateForm presets={presetOptions} colors={colors} />
            </section>
            <section aria-labelledby="start-seed" className="flex flex-col gap-m border-t-thin border-stroke-2 pt-l">
              <h3 id="start-seed">From brand basics</h3>
              <SeedWizard colors={colors} />
            </section>
            <section aria-labelledby="start-dtcg" className="flex flex-col gap-m border-t-thin border-stroke-2 pt-l">
              <h3 id="start-dtcg">Import DTCG tokens (Figma, Tokens Studio)</h3>
              <DtcgImportForm presets={presetOptions} />
            </section>
            <section aria-labelledby="start-zip" className="flex flex-col gap-m border-t-thin border-stroke-2 pt-l">
              <h3 id="start-zip">Import a design tool export (Material 3, Fluent 2 .zip)</h3>
              <ExportZipForm presets={presetOptions} />
            </section>
            <section aria-labelledby="start-shadcn" className="flex flex-col gap-m border-t-thin border-stroke-2 pt-l">
              <h3 id="start-shadcn">Import a shadcn theme</h3>
              <ShadcnImportForm presets={presetOptions} />
            </section>
          </div>
        </Card>

        <DraftSections tenant={tenant} systemId={systemId} />
        <VersionsSection tenant={tenant} systemId={systemId} />
      </SystemProvider>
      <EmbedSection tenant={tenant} systemId={systemId} />
    </>
  );
}
