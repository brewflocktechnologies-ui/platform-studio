import { Card } from '@ds/react';
import { canonicalTokens, colorModes, parseArtifacts, presetList, type ColorMode, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import type { CompileReport, Issue } from '@brewflocktechnologies-ui/design-tokens/compile';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { isVariantOf, seedTenants, variantName, type Tenant } from '../../tenants';
import { presets } from '../../server/catalog';
import { embedRegistry, embedSettings, repository, resolvePublished, store, studio, tenantRegistry } from '../../server/design-systems';
import { platformOrigin } from '../../server/embed/config';
import { adminStudioUrl, editedTenant, isStudioAdminRequest, studioTenant, tenantStudioUrl } from '../../server/studio-access';
import { draftFontFaceCss, fontFaces, fontFamilyName } from '../../server/studio/fonts';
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
import { CompileStepper } from './compile-stepper';
import { AddTenant, TenantRowActions, WithoutScript } from './tenant-actions';
import { draftSteps, generatedValues, STEP_TARGETS, valueOrigins, type DraftOrigins } from './compile-steps';
import { AddOriginForm, IssueKeyForm, RemoveOriginForm, RevokeKeyForm } from './embed-forms';
import { DesignSystemPreview } from './preview';
import { DtcgImportForm, ExportZipForm, SeedWizard, ShadcnImportForm, SourcePicker, TemplateForm, type ColorDefaults } from './start-forms';
import { StudioWizard, type WizardStep } from './studio-wizard';
import { SystemProvider, TenantProvider } from './system-context';
import { CodeBlock } from './code-block';
import { Badge, cellClass, headCellClass, headRowClass, linkButtonClass, linkClass, Panel, rowClass, Swatch, tableClass, TableScroll } from './ui';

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


function IssueList({ id, title, issues, tone }: Readonly<{ id: string; title: string; issues: Issue[]; tone: 'danger' | 'warning' }>) {
  if (issues.length === 0) return null;
  return (
    <div id={id} className="flex flex-col gap-xs" data-testid={`diagnostics-${tone}`}>
      <h4 className="flex items-center gap-s text-300 font-semibold">
        {title} <Badge tone={tone}>{issues.length}</Badge>
      </h4>
      <TableScroll>
        <table className={tableClass}>
          <caption className="sr-only">{title} of the draft</caption>
          <thead>
            <tr className={headRowClass}>
              <th scope="col" className={`w-1/3 ${headCellClass}`}>Token</th>
              <th scope="col" className={`w-24 ${headCellClass}`}>Mode</th>
              <th scope="col" className={headCellClass}>Reason</th>
            </tr>
          </thead>
          <tbody>
            {issues.map((issue) => (
              <tr key={`${issue.token}|${issue.mode ?? ''}|${issue.reason}`} className={rowClass}>
                <th scope="row" className={`${cellClass} text-start font-monospace font-regular break-all`}>
                  {issue.token}
                </th>
                <td className={cellClass}>{issue.mode ? modeLabels[issue.mode] : 'Both'}</td>
                <td className={cellClass}>{issue.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </div>
  );
}

const colourTokens = new Set<string>(canonicalTokens.filter((t) => t.type === 'color' || t.type === 'shadow').map((t) => t.name));

/** Every token of the draft with its light and dark value and where each came from, in the canonical order. */
function TokenValues({ system }: Readonly<{ system: DesignSystem }>) {
  const order = new Map(canonicalTokens.map((t, i) => [t.name, i]));
  const types = new Map(canonicalTokens.map((t) => [t.name, t.type]));
  const names = [...new Set([...Object.keys(system.tokens.light), ...Object.keys(system.tokens.dark)])].sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6) || a.localeCompare(b));
  const value = (mode: ColorMode, name: string) => {
    const v = system.tokens[mode][name];
    if (v === undefined) return <span className="text-foreground-3">none</span>;
    return types.get(name) === 'color' ? <Swatch value={v} /> : <span className="font-monospace text-200 break-all">{v}</span>;
  };
  const origin = (name: string) => {
    const [l, d] = [system.manifest.origins.light[name], system.manifest.origins.dark[name]];
    return l === d ? l : `${l ?? 'none'} / ${d ?? 'none'}`;
  };
  return (
    <details open className="flex flex-col gap-s" data-testid="token-values">
      <summary className="cursor-pointer text-300 font-semibold">All tokens ({names.length}) with their light and dark values</summary>
      <TableScroll>
        <table className={tableClass}>
          <caption className="sr-only">Every token of the draft, light and dark</caption>
          <thead>
            <tr className={headRowClass}>
              <th scope="col" className={`w-1/3 ${headCellClass}`}>Token</th>
              <th scope="col" className={headCellClass}>Light</th>
              <th scope="col" className={headCellClass}>Dark</th>
              <th scope="col" className={headCellClass}>Origin</th>
            </tr>
          </thead>
          <tbody>
            {names.map((name) => (
              <tr key={name} className={rowClass} data-testid="token-row">
                <th scope="row" className={`${cellClass} text-start font-monospace text-200 font-regular break-all`}>
                  {name}
                </th>
                <td className={cellClass}>{value('light', name)}</td>
                <td className={cellClass}>{value('dark', name)}</td>
                <td className={`${cellClass} text-200 text-foreground-3`}>{origin(name)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </details>
  );
}

function ContrastReport({ report }: Readonly<{ report: CompileReport }>) {
  const suggestions = new Map(report.suggestions.map((s) => [`${s.mode}|${s.fg}|${s.bg}`, s]));
  return (
    // Focus returns here after a fix is applied (its row disappears).
    <div id="contrast-results" tabIndex={-1} className="flex flex-col gap-l focus:outline-hidden">
      {report.fix ? (
        <p className="text-300">
          {report.fix.passed
            ? 'Applying every suggestion together passes the gate. The values are pinned to your draft, so regeneration keeps them.'
            : 'The joint fix plan does not pass on its own; apply it, then review the remaining pairs.'}
        </p>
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
              <TableScroll>
                <table className={tableClass}>
                  <caption className="sr-only">Failing contrast pairs in {mode} mode</caption>
                  <thead>
                    <tr className={headRowClass}>
                      <th scope="col" className={`w-2/5 ${headCellClass}`}>Pair</th>
                      <th scope="col" className={headCellClass}>Ratio</th>
                      <th scope="col" className={headCellClass}>Suggested fix</th>
                      <th scope="col" className={`w-32 ${headCellClass}`}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {failing.map((r) => {
                      const s = suggestions.get(`${mode}|${r.fg}|${r.bg}`);
                      return (
                        <tr key={`${r.fg}|${r.bg}`} className={rowClass} data-testid="contrast-failure">
                          <th scope="row" className={`${cellClass} text-start font-regular`}>
                            <span className="font-monospace">{r.fg}</span> on <span className="font-monospace">{r.bg}</span>
                          </th>
                          <td className={cellClass}>
                            <Badge tone="danger">
                              {r.ratio.toFixed(2)}:1 (needs {r.min}:1)
                            </Badge>
                          </td>
                          <td className={cellClass}>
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
                          <td className={cellClass}>{s ? <ApplyFixForm mode={mode} fg={r.fg} bg={r.bg} /> : null}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableScroll>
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

/** The failing sections the Publish card links to. */
function publishBlockers(report: CompileReport, hasSystem: boolean): { href: string; label: string }[] {
  const failures = report.contrast.filter((r) => !r.pass).length;
  return [
    ...(report.errors.length ? [{ href: `#${STEP_TARGETS.errors}`, label: `See the ${report.errors.length} error(s)` }] : []),
    ...(failures && hasSystem ? [{ href: `#${STEP_TARGETS.contrast}`, label: `See the ${failures} failing contrast pair(s)` }] : []),
  ];
}

/** For a converted export: how much is the export's own, and how much the converter or a pin set. */
function ValueOriginSummary({ draft }: Readonly<{ draft: DraftOrigins }>) {
  const origins = valueOrigins(draft);
  if (!origins) return null;
  return (
    <div className="flex flex-col gap-xxs" data-testid="value-origins">
    <dl className="flex flex-wrap gap-x-l gap-y-xs text-300">
      {(
        [
          ['From your export', origins.fromExport],
          ['Set by the converter', origins.converter],
          ['Your pins', origins.pins],
        ] as const
      ).map(([label, value]) => (
        <div key={label} className="flex gap-xs">
          <dt className="text-foreground-2">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
      <p className="text-200 text-foreground-2">Counted over light and dark.</p>
    </div>
  );
}

async function TenantsSection({ hostTenantId }: Readonly<{ hostTenantId: string }>) {
  const tenants = await tenantRegistry.all();
  // A tenant's design is edited in its own Studio, on its own host.
  const studioUrls = new Map(await Promise.all(tenants.map(async (t) => [t.id, await tenantStudioUrl(t.host)] as const)));
  const refusal = (t: Tenant) => {
    if (seedTenants.some((s) => s.id === t.id)) return `${t.name} is part of the platform and cannot be deleted.`;
    if (t.id === hostTenantId) return `${t.name} serves this admin page: delete it from another admin host.`;
    return undefined;
  };
  return (
    <Card headingLevel={2} title="Tenants" actions={<AddTenant />} subtitle="Manage tenant opens a tenant's own Studio on its host; this host's own design system is edited here.">
      <div className="flex flex-col gap-l">
        <TableScroll>
          <table id="tenants-table" tabIndex={-1} className={`${tableClass} focus:outline-hidden`} data-testid="tenant-list">
            <caption className="sr-only">Registered tenants</caption>
            <thead>
              <tr className={headRowClass}>
                {['Name', 'Host', 'Id', 'Design system', 'Actions'].map((h) => (
                  <th key={h} scope="col" className={headCellClass}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tenants.map((t) => (
                <tr key={t.id} className={rowClass}>
                  <th scope="row" className={`${cellClass} text-start font-semibold`}>
                    {t.name}
                  </th>
                  <td className={`${cellClass} font-monospace`}>{t.host}</td>
                  <td className={`${cellClass} font-monospace`}>{t.id}</td>
                  <td className={`${cellClass} font-monospace`}>{t.systems.join(', ')}</td>
                  <td className={cellClass}>
                    <div className="flex items-center gap-s">
                      <a href={t.id === hostTenantId ? '/tenant-ds?step=systems' : studioUrls.get(t.id)} className={linkButtonClass} data-testid={`tenant-design-${t.id}`}>
                        Manage tenant<span className="sr-only"> of {t.name}</span>
                      </a>
                      <TenantRowActions id={t.id} name={t.name} host={t.host} refusal={refusal(t)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        <p className="text-300">
          <a href="/tenant-ds/themes" className={linkClass} data-testid="themes-link">
            View every tenant&apos;s theme, light and dark
          </a>
        </p>
        <WithoutScript>
          <TenantForm />
          <section aria-labelledby="manage-tenants-heading" className="flex flex-col gap-s border-t-thin border-stroke-2 pt-l">
            <h3 id="manage-tenants-heading">Edit or delete a tenant</h3>
            {tenants.map((t) => (
              <details key={t.id} className="rounded-surface border-thin border-stroke-2 px-m py-s" data-testid={`tenant-manage-${t.id}`}>
                <summary className="cursor-pointer text-300 font-semibold">
                  {t.name} <span className="font-monospace font-regular">({t.id})</span>
                </summary>
                <div className="flex flex-col gap-l pt-m">
                  <UpdateTenantForm id={t.id} name={t.name} host={t.host} />
                  {refusal(t) ? <p className="text-300 text-foreground-2">{refusal(t)}</p> : <DeleteTenantForm id={t.id} name={t.name} />}
                </div>
              </details>
            ))}
          </section>
        </WithoutScript>
      </div>
    </Card>
  );
}

interface DraftParts {
  /** The draft card: its checks, or why there is none. */
  overview: ReactNode;
  mapping?: ReactNode;
  contrast?: ReactNode;
  preview?: ReactNode;
  font?: ReactNode;
  publish?: ReactNode;
  /** When the draft was saved, and how it stands (for the step layout). */
  stamp?: string;
  report?: CompileReport;
}

async function draftParts(tenant: Tenant, systemId: string, otherTenant?: string): Promise<DraftParts> {
  let compiled: Awaited<ReturnType<typeof studio.compileDraft>>;
  try {
    compiled = await studio.compileDraft(tenant, systemId);
  } catch (error) {
    // A draft that no longer compiles (or a store that cannot be read) must not take the Studio down.
    console.error(`[studio] cannot compile the draft of "${systemId}"`, error);
    return { overview: (
      <Card headingLevel={2} title="Draft">
        <p className="text-300 text-danger-foreground" data-testid="draft-broken">
          The draft could not be compiled. Start a new draft above; your published versions are not affected.
        </p>
      </Card>
    ) };
  }
  if (!compiled) {
    return { overview: (
      <Card headingLevel={2} title="Draft">
        <p className="text-300 text-foreground-2" data-testid="no-draft">
          No draft yet. Start one above.
        </p>
      </Card>
    ) };
  }
  const { draft, result } = compiled;
  const { report, system } = result;
  const mappingRows = sourcePaths(draft.source).other;
  const choices = mappingChoices(draft.mapping);
  const existing = await store.listVersions(systemId);
  const currentVersion = (await studio.versions(tenant, systemId)).find((v) => v.current)?.version;
  const bumps = publishBumps.map((bump) => ({
    bump,
    label: bump === 'minor' ? 'Minor (default)' : 'Major',
    version: nextVersion(existing, bump),
  }));

  const filledFrom = draft.extends ? `, gaps filled from ${presetList.find((p) => p.id === draft.extends)?.label ?? draft.extends}` : '';

  return {
    stamp: draft.updatedAt,
    report,
    overview: (
      <>
        <Card
          headingLevel={2}
          title="Draft"
          subtitle={`${flowLabels[draft.flow]}${filledFrom}. Saved ${new Date(draft.updatedAt).toUTCString()}.`}
          data-testid="draft"
        >
          <div className="flex flex-col gap-l">
            <CompileStepper
              label="Draft checks"
              steps={draftSteps(report, draft, {
                generated: system ? generatedValues(report, system, (token) => colourTokens.has(token)) : [],
                nextVersion: bumps[0]?.version,
                currentVersion,
              })}
            />
            <ValueOriginSummary draft={draft} />
            <p className="text-300" data-testid="gate-status">
              {report.passed ? 'The draft passes the publish gate.' : 'The draft does not pass the publish gate yet.'}
            </p>
            <IssueList id={STEP_TARGETS.errors} title="Errors" issues={report.errors} tone="danger" />
            <IssueList id={STEP_TARGETS.warnings} title="Warnings" issues={report.warnings} tone="warning" />
            {report.unmapped.length ? (
              <p className="text-300 text-foreground-2">{report.unmapped.length} source token(s) are not mapped to a canonical slot.</p>
            ) : null}
          </div>
        </Card>
      </>
    ),
    mapping: mappingRows.length ? (
      <Card headingLevel={2} title="Mapping" subtitle="Choose a canonical slot for source tokens whose names are not canonical. Tokens left unmapped are ignored.">
            <MappingForm rows={mappingRows.map((path) => ({ path, mapped: choices[path] ?? '' }))} groups={canonicalGroups} fieldPrefix={MAPPING_FIELD_PREFIX} />
          </Card>
    ) : null,
    contrast: system ? (
      <Card
              headingLevel={2}
              title="Contrast"
              subtitle="WCAG AA for every pair the components render, per mode."
              actions={report.fix ? <ApplyAllFixesForm /> : undefined}
              data-testid="contrast-report"
            >
              <ContrastReport report={report} />
              <TokenValues system={system} />
            </Card>
    ) : null,
    preview: system ? (
      <>
        {draft.font ? <style>{draftFontFaceCss(systemId, draft.font, otherTenant)}</style> : null}
        <Card headingLevel={2} title="Preview" subtitle="React and Lit components rendered with the draft's tokens, scoped to this preview.">
              <div data-testid="draft-preview">
                <DesignSystemPreview system={system} label="Draft preview" />
              </div>
            </Card>
      </>
    ) : null,
    font: (
      <>
        <Card headingLevel={2} title="Font" subtitle="Upload a web font for the base font family: one file, or one file per weight under the same name. Only .woff2 files you are licensed to embed.">
          <div className="flex flex-col gap-m">
            {draft.font ? (
              <p className="text-300" data-testid="draft-font">
                Current: {draft.font.name}, CSS family <span className="font-monospace">{fontFamilyName(systemId, draft.font.name)}</span>
                {fontFaces(draft.font).length > 1 || fontFaces(draft.font)[0]?.weight
                  ? ` (${fontFaces(draft.font)
                      .map((f) => `${f.weight ?? '400'}${f.style === 'italic' ? ' italic' : ''}`)
                      .join(', ')})`
                  : ''}
                , falling back to {fontStacks[draft.font.fallback].label}.
              </p>
            ) : null}
            <FontForm />
          </div>
        </Card>
      </>
    ),
    publish: (
      <>
        <Card id={STEP_TARGETS.publish} headingLevel={2} title="Publish" subtitle={
            systemId === tenant.id
              ? `Publishing makes the draft the design system of ${tenant.host}.`
              : `Publishing makes ${systemId} available on ${tenant.host}: visitors choose it in Settings, and it can be embedded with data-system.`
          }>
          <PublishForm bumps={bumps} blocked={blockedMessage(report)} blockers={publishBlockers(report, Boolean(system))} />
        </Card>
      </>
    ),
  };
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
        <TableScroll>
          <table id="versions-table" tabIndex={-1} className={`${tableClass} focus:outline-hidden`} data-testid="versions">
            <caption className="sr-only">Published versions of {systemId}</caption>
            <thead>
              <tr className={headRowClass}>
                <th scope="col" className={`w-32 ${headCellClass}`}>Version</th>
                <th scope="col" className={headCellClass}>Published</th>
                <th scope="col" className={`w-32 ${headCellClass}`}>Status</th>
                <th scope="col" className={`w-48 ${headCellClass}`}>Action</th>
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.version} className={rowClass} data-testid={`version-${v.version}`}>
                  <th scope="row" className={`${cellClass} text-start font-monospace font-regular`}>
                    {v.version}
                  </th>
                  <td className={cellClass}>
                    {publishedLabel(v.record)}
                    {v.record ? <span className="block text-200 text-foreground-3">Canonical {v.record.canonicalVersion}</span> : null}
                  </td>
                  <td className={cellClass}>{v.current ? <Badge tone="success">Current</Badge> : <Badge tone="neutral">Not current</Badge>}</td>
                  <td className={cellClass}>{v.current ? null : <RollbackForm version={v.version} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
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

        <Panel id="embed-snippet-heading" title="Snippet">
          <CodeBlock code={snippet} label="the snippet" testid="embed-snippet" />
          <p className="text-300 text-foreground-2">
            The launcher hint, the greeting and the chat window&apos;s copy and features are its data-* attributes:{' '}
            <a
              href={embedded === tenant.systemId ? '/chat-widget-customisation' : `/chat-widget-customisation?system=${encodeURIComponent(embedded)}`}
              className={linkClass}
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
        </Panel>

        <Panel id="embed-origins-heading" title="Allowed origins">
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
        </Panel>

        <Panel id="embed-keys-heading" title="Backend secrets">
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
        </Panel>

        <Panel id="embed-backend-heading" title="Your backend and page">
          <p className="text-300 text-foreground-2">From your server (never the browser), for the signed-in user, bound to the page&apos;s origin:</p>
          <CodeBlock code={tokenExample} label="the token request" testid="embed-backend-example" />
          <p className="text-300 text-foreground-2">On your page, return that token from getToken (tokens are single use: fetch a new one on every call):</p>
          <CodeBlock code={pageExample} label="the page code" />
        </Panel>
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

/** The first step: the address's, or the design systems when it already names a tenant or system. */
function openingStep({ step, tenant, system }: Awaited<SearchParams>): string | undefined {
  if (typeof step === 'string') return step;
  return tenant || system ? 'systems' : undefined;
}

/** The Studio's address for a tenant (named only when it is not the host's) and one of its systems. */
function studioPath(otherTenant?: string, system?: string): string {
  const params = new URLSearchParams();
  if (otherTenant) params.set('tenant', otherTenant);
  if (system) params.set('system', system);
  return params.size ? `/tenant-ds?${params}` : '/tenant-ds';
}

async function SystemsSection({ tenant, systemId, otherTenant }: Readonly<{ tenant: Tenant; systemId: string; otherTenant?: string }>) {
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
                href={studioPath(otherTenant, c.id === tenant.id ? undefined : c.id)}
                aria-current={c.id === systemId ? 'page' : undefined}
                className={
                  c.id === systemId
                    ? 'rounded-control bg-brand px-m py-xs text-300 font-semibold text-on-brand'
                    : linkButtonClass
                }
                data-testid={`system-option-${c.id}`}
              >
                {c.label}
              </a>
            ))}
          </nav>
        ) : null}
        <Panel id="new-system-heading" title="New design system">
          <NewSystemForm tenantId={tenant.id} />
        </Panel>
        {/* The tenant's own system is named after it and removed with it: nothing to manage here. */}
        {systemId === tenant.id ? null : (
          <Panel id="manage-system-heading" title={<>Rename or delete {systemId}</>} data-testid="manage-system">
            <SystemProvider systemId={systemId}>
              <RenameSystemForm label={choices.find((c) => c.id === systemId)?.label ?? variantName(tenant.id, systemId)} />
              <DeleteSystemForm systemId={systemId} />
            </SystemProvider>
          </Panel>
        )}
      </div>
    </Card>
  );
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function StudioPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  // The layout checks too, but a page must never rely on its layout for access control.
  const hostTenant = await studioTenant();
  const params = await searchParams;
  // `?tenant=` works on the admin host only. There, a tenant that is gone (just deleted) leads back to its own page.
  const named = typeof params.tenant === 'string' ? params.tenant : undefined;
  const tenant = Array.isArray(params.tenant) ? undefined : await editedTenant(hostTenant, named);
  if (!tenant) {
    if (await isStudioAdminRequest()) redirect('/tenant-ds');
    notFound();
  }
  const otherTenant = tenant.id === hostTenant.id ? undefined : tenant.id;
  // `?system=` is never trusted: the Studio resolves it against that tenant (a 404 for anything else).
  const requested = params.system;
  // The chat widget was the Studio's second tab; it is its own page now.
  if (params.tab === 'chat') redirect('/chat-widget-customisation');
  const systemId = Array.isArray(requested) ? undefined : await studio.resolveSystem(tenant, requested);
  if (!systemId) notFound();
  const [colors, admin] = await Promise.all([colorDefaults(tenant, systemId), isStudioAdminRequest()]);

  // The admin host opens on the tenants alone; Manage tenant leads into a tenant's design steps (an address that names a step, tenant or system).
  // Every host links to the tenant list: the admin host's own, or the admin host from a tenant's.
  const manageUrl = admin ? '/tenant-ds' : await adminStudioUrl();
  const designing = !admin || Boolean(params.step || params.tenant || params.system);
  if (!designing) {
    return (
      <>
        <div className="flex flex-col gap-xs">
          <h1 className="text-600 leading-400 font-semibold">Design System Studio</h1>
          <p className="text-400 text-foreground-2">Choose a tenant to work on its design system.</p>
        </div>
        <TenantsSection hostTenantId={hostTenant.id} />
      </>
    );
  }

  return (
    <>
      {/* Lit components for the previews: an esbuild bundle (scripts/build-lit.mjs), defined in the browser only. */}
      <script type="module" src="/vendor/ds-lit.js" async />
      <div className="flex flex-col gap-xs">
        <div className="flex flex-wrap items-center justify-between gap-m">
          <h1 className="text-600 leading-400 font-semibold">Design System Studio</h1>
          {manageUrl ? (
            <a
              href={manageUrl}
              className={linkButtonClass}
              data-testid="manage-tenants"
            >
              Manage all tenants
            </a>
          ) : null}
        </div>
        <p className="text-400 text-foreground-2">
          {tenant.name} on <span className="font-monospace">{tenant.host}</span>, rendering <span className="font-monospace">{tenant.systemId}</span>.
        </p>
        {systemId !== tenant.id ? (
          <p className="text-300 text-foreground-2" data-testid="editing-system">
            Editing the design system <span className="font-monospace">{systemId}</span>.
          </p>
        ) : null}
        {otherTenant ? (
          <p className="rounded-control border-thin border-warning-border bg-warning-background px-m py-s text-300 text-warning-foreground" data-testid="editing-tenant">
            You are editing {tenant.name} from the admin host. Publishing changes what {tenant.host} renders.
          </p>
        ) : null}
      </div>

      <DesignTab tenant={tenant} hostTenantId={hostTenant.id} systemId={systemId} colors={colors} step={openingStep(params)} />
    </>
  );
}

/** The design steps, one at a time; the tenants are listed apart (the admin host's opening page). */
async function DesignTab({
  tenant,
  hostTenantId,
  systemId,
  colors,
  step,
}: Readonly<{ tenant: Tenant; hostTenantId: string; systemId: string; colors: ColorDefaults; step?: string }>) {
  const otherTenant = tenant.id === hostTenantId ? undefined : tenant.id;
  const parts = await draftParts(tenant, systemId, otherTenant);
  const startDraft = (
        <Card headingLevel={2} title="Start a draft" subtitle="Each start replaces the current draft's source; an uploaded font is kept.">
          <SourcePicker
            sources={[
              { id: 'zip', label: 'Design tool zip', heading: 'Import a design tool export (Material 3, Fluent 2 .zip)', form: <ExportZipForm presets={presetOptions} /> },
              { id: 'template', label: 'Template', heading: 'From a template', form: <TemplateForm presets={presetOptions} colors={colors} /> },
              { id: 'seed', label: 'Brand basics', heading: 'From brand basics', form: <SeedWizard colors={colors} /> },
              { id: 'dtcg', label: 'DTCG tokens', heading: 'Import DTCG tokens (Figma, Tokens Studio)', form: <DtcgImportForm presets={presetOptions} /> },
              { id: 'shadcn', label: 'shadcn theme', heading: 'Import a shadcn theme', form: <ShadcnImportForm presets={presetOptions} /> },
            ]}
          />
        </Card>
  );
  const systems = <SystemsSection tenant={tenant} systemId={systemId} otherTenant={otherTenant} />;
  const versions = <VersionsSection tenant={tenant} systemId={systemId} />;
  // Origins and secrets stay with the tenant's own host.
  const embed = otherTenant ? (
    <Card headingLevel={2} title="Embed">
      <p className="text-300 text-foreground-2" data-testid="embed-own-host">
        {tenant.name}&apos;s snippet, allowed origins and secrets are managed in its own Studio, on <span className="font-monospace">{tenant.host}</span>.
      </p>
    </Card>
  ) : (
    <EmbedSection tenant={tenant} systemId={systemId} />
  );

  return (
    <TenantProvider tenantId={otherTenant}>
      <SystemProvider systemId={systemId}>
        <StudioWizard initialStep={step} draftStamp={parts.stamp} steps={wizardSteps(parts, { systems, startDraft, versions, embed })} />
      </SystemProvider>
    </TenantProvider>
  );
}

/** The Studio's steps, one per block, each draft step marked with how the draft stands on it. */
function wizardSteps(parts: DraftParts, blocks: { systems: ReactNode; startDraft: ReactNode; versions: ReactNode; embed: ReactNode }): WizardStep[] {
  const { report } = parts;
  const failures = report?.contrast.filter((r) => !r.pass).length ?? 0;
  let draft: WizardStep['mark'];
  let contrast: WizardStep['mark'];
  if (report) {
    draft = report.errors.length ? 'failed' : report.warnings.length ? 'warning' : 'passed';
    if (report.contrast.length) contrast = failures ? 'failed' : 'passed';
  }
  const needsDraft = <p className="text-300 text-foreground-2">Nothing to show yet: start a draft first.</p>;
  return [
    { id: 'systems', label: 'Design systems', content: blocks.systems },
    { id: 'start', label: 'Start', content: blocks.startDraft },
    { id: 'draft', label: 'Draft', mark: draft, content: parts.overview },
    ...(parts.mapping ? [{ id: 'mapping', label: 'Mapping', content: parts.mapping }] : []),
    { id: 'contrast', label: 'Contrast', mark: contrast, content: report?.contrast.length ? parts.contrast : needsDraft },
    { id: 'font', label: 'Font', content: parts.font ?? needsDraft },
    { id: 'preview', label: 'Preview', content: parts.preview ?? needsDraft },
    { id: 'publish', label: 'Publish', mark: report && !report.passed ? 'blocked' : undefined, content: <>{parts.publish ?? needsDraft}{blocks.versions}</> },
    { id: 'embed', label: 'Embed', content: blocks.embed },
  ];
}
