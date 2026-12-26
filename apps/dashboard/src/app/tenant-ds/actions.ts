'use server';

/**
 * Studio Server Actions. Every action:
 *  - is gated like the pages, before it reads its input: a 404 unless the Studio is
 *    enabled and the Host is a registered tenant host (an action can be invoked by
 *    POSTing its id to any route; proxy.ts applies the same rule earlier);
 *  - acts on the tenant of the request's Host; only the admin host may name another one for its design systems
 *    (the hidden `tenant` field, `editedTenant`). Embed and chat widget settings always stay with the Host's tenant;
 *  - validates its FormData server-side (validation.ts) before touching any state.
 * Next.js rejects Server Action requests whose Origin is not the Host (allowedOrigins is empty).
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { PublishBlockedError } from '@brewflocktechnologies-ui/design-tokens/compile';
import type { Tenant } from '../../tenants';
import { embedSettings, publishedSystem, studio, tenantRegistry } from '../../server/design-systems';
import { welcomeContrastProblem } from './welcome-colors';
import { embedAllowsLocalhost, studioMutationsAllowed } from '../../server/embed/config';
import { editedTenant, isStudioAdminRequest, studioTenant } from '../../server/studio-access';
import { createRateLimiter } from '../../server/studio/rate-limit';
import { inspectExportZip, type ExportInspection } from '../../server/studio/export-zip';
import { importInput, seedInput, templateInput } from '../../server/studio/inputs';
import { StudioError } from '../../server/studio/studio';
import { LockTimeoutError } from '../../server/studio/repository';
import { isOwnSystem } from '../../server/studio/embed-settings';
import {
  exportChoice,
  exportZipUpload,
  parseCreateTenant,
  parseDeleteSystem,
  parseDeleteTenant,
  parseDtcgImport,
  parseExportZip,
  parseFix,
  parseFontUpload,
  parseKeyId,
  parseMapping,
  parseOrigin,
  parsePublish,
  parseRollback,
  parseSeed,
  parseShadcnImport,
  parseNewSystem,
  parseRenameSystem,
  parseTemplate,
  parseUpdateTenant,
  parseResetWidget,
  parseWidget,
  systemFieldOf,
  tenantFieldOf,
  type ActionState,
  type Parsed,
} from '../../server/studio/validation';

/** Live seed previews compile on the server: at most 10 at once per tenant, then 2 per second. */
const previewLimit = createRateLimiter({ capacity: 10, refillPerSecond: 2 });

function failure(error: unknown): ActionState {
  if (error instanceof StudioError) return { status: 'error', message: error.message };
  // Another save held the lock past the wait: nothing was changed by this one.
  if (error instanceof LockTimeoutError) return { status: 'error', message: 'Someone else is saving changes to this design system. Try again in a moment.' };
  if (error instanceof PublishBlockedError) {
    const failures = error.report.contrast.filter((r) => !r.pass).length;
    return {
      status: 'error',
      message: `Publishing is blocked by the gate: ${error.report.errors.length} error(s) and ${failures} contrast failure(s). Fix them in the draft, then publish again.`,
    };
  }
  console.error('[studio] action failed', error);
  // It may have failed part-way (e.g. a version written but not made current), so don't claim otherwise.
  return { status: 'error', message: 'Something went wrong. Reload the Studio to see the current state before you try again.' };
}

/**
 * Validates, runs `work` for the request's tenant and design system and refreshes every page (the published system
 * may have changed). The system comes from the form's hidden `system` field and is resolved by the Studio against the
 * tenant (`resolveSystem`): absent means the tenant's own; anything the tenant does not own is refused. Pass a
 * null `form` for actions that are about the tenant, not a system (tenants, embed settings): they act on the Host's
 * tenant unless `scope` is the form that names the tenant.
 */
async function run<T>(
  form: FormData | null,
  parse: (tenant: Tenant) => Parsed<T> | Promise<Parsed<T>>,
  work: (tenant: Tenant, value: T, systemId: string) => Promise<string>,
  scope: FormData | null = form,
): Promise<ActionState> {
  const hostTenant = await studioTenant();
  // Defence in depth (production refuses to start with the Studio on): no mutation without admin auth.
  if (!studioMutationsAllowed(process.env)) return { status: 'error', message: 'The Studio cannot change anything in production until admin authentication exists.' };
  const tenant = scope ? await editedTenant(hostTenant, tenantFieldOf(scope)) : hostTenant;
  if (!tenant) return { status: 'error', message: 'Only the admin host can change another tenant.' };
  const systemId = form ? await studio.resolveSystem(tenant, systemFieldOf(form)) : tenant.id;
  if (!systemId) return { status: 'error', message: 'Unknown design system.' };
  const input = await parse(tenant);
  if (!input.ok) return input.state;
  try {
    const message = await work(tenant, input.value, systemId);
    revalidatePath('/', 'layout');
    return { status: 'success', message };
  } catch (error) {
    return failure(error);
  }
}

export async function createTenantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(null, () => parseCreateTenant(form), async (_tenant, fields) => {
    if (!(await isStudioAdminRequest())) throw new StudioError('Tenants are managed from the platform admin host only.');
    const created = await studio.createTenant(fields);
    return `${created.name} is registered on ${created.host}. Open its Studio there to build its design system.`;
  });
}

/** Tenants are managed from the admin host only, and the admin host's own tenant cannot be locked out or removed from it. */
async function manageTenant(hostTenant: Tenant, id: string, { hostChange = false } = {}): Promise<void> {
  if (!(await isStudioAdminRequest())) throw new StudioError('Tenants are managed from the platform admin host only.');
  if (id === hostTenant.id && hostChange) throw new StudioError(`${hostTenant.name} serves this admin page: its host cannot be changed from here, or you would lose access.`);
}

export async function updateTenantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(null, () => parseUpdateTenant(form), async (hostTenant, { id, name, host }) => {
    const current = (await tenantRegistry.all()).find((t) => t.id === id);
    await manageTenant(hostTenant, id, { hostChange: current !== undefined && current.host !== host });
    const updated = await studio.updateTenant(id, { name, host });
    return `${updated.name} is saved: ${updated.host}. Its published design systems keep their names until their next publish.`;
  });
}

/** Deletes a tenant with every design system, draft, font and embed secret it owns. Irreversible: the id must be typed back. */
export async function deleteTenantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(null, () => parseDeleteTenant(form), async (hostTenant, id) => {
    await manageTenant(hostTenant, id);
    if (id === hostTenant.id) throw new StudioError(`${hostTenant.name} serves this admin page and cannot be deleted from it.`);
    await studio.deleteTenant(id);
    return `${id} and all of its design systems are deleted.`;
  });
}

export async function startFromTemplateAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseTemplate(form), async (tenant, { preset, brand }, systemId) => {
    await studio.startDraft(tenant, systemId, templateInput(preset, brand));
    return 'Draft created from the template.';
  });
}

export async function startFromSeedAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseSeed(form), async (tenant, seed, systemId) => {
    await studio.startDraft(tenant, systemId, seedInput(seed));
    return 'Draft generated from your brand basics.';
  });
}

export async function importDtcgAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseDtcgImport(form), async (tenant, { extends: base, source }, systemId) => {
    await studio.startDraft(tenant, systemId, importInput('dtcg', source, base));
    return 'DTCG tokens imported. Review the diagnostics and map any unmapped tokens.';
  });
}

/**
 * A design tool's export as one zip: converted on the server to the canonical light and dark documents, then imported
 * like a pair of DTCG files (so the mapping, the gate and the preview are the ones the DTCG import already has).
 */
export async function importExportZipAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, (tenant) => parseExportZip(form, tenant.name), async (tenant, { extends: base, source, vendor, warnings }, systemId) => {
    await studio.startDraft(tenant, systemId, importInput('dtcg', source, base));
    const note = warnings.length ? ` Check before you publish: ${warnings.join(' ')}` : '';
    return `${vendor} converted and imported. Review the diagnostics and the contrast below.${note}`;
  });
}

/** Reading a zip is cheap but not free: at most 10 at once per tenant, then 2 per second. */
const inspectLimit = createRateLimiter({ capacity: 10, refillPerSecond: 2 });

/** What the zip form shows once a file is chosen: the vendor, the scheme folders to pick from, and any warning. Saves nothing. */
export async function inspectExportZipAction(form: FormData): Promise<ExportInspection> {
  const tenant = await studioTenant();
  if (!inspectLimit(tenant.id)) return { error: 'Too many requests. Wait a moment, then choose the file again.', schemes: [], warnings: [] };
  const checked = exportZipUpload(form);
  if ('error' in checked) return { error: checked.error, stage: 'upload', schemes: [], warnings: [] };
  return inspectExportZip(new Uint8Array(await checked.upload.arrayBuffer()), exportChoice(form));
}

export async function importShadcnAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseShadcnImport(form), async (tenant, { extends: base, source }, systemId) => {
    await studio.startDraft(tenant, systemId, importInput('shadcn', source, base));
    return 'shadcn theme imported. Review the diagnostics below.';
  });
}

export async function saveMappingAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseMapping(form), async (tenant, choices, systemId) => {
    await studio.setMapping(tenant, systemId, choices);
    return 'Mapping saved.';
  });
}

/** No fields but the system: the values come from the compiler's fix plan for the stored draft. */
export async function applyAllFixesAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => ({ ok: true, value: null }), async (tenant, _value, systemId) => {
    await studio.applyAllFixes(tenant, systemId);
    return 'All suggested fixes are pinned.';
  });
}

export async function applyFixAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseFix(form), async (tenant, pair, systemId) => {
    await studio.applyFix(tenant, systemId, pair);
    return `Fix pinned for ${pair.fg} on ${pair.bg} (${pair.mode}).`;
  });
}

export async function uploadFontAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseFontUpload(form), async (tenant, font, systemId) => {
    await studio.setFont(tenant, systemId, font);
    return font.weight ? `${font.name} ${font.weight}${font.style === 'italic' ? ' italic' : ''} is part of the draft's base font.` : `${font.name} is the draft's base font.`;
  });
}

export async function publishAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parsePublish(form), async (tenant, bump, systemId) => {
    const version = await studio.publish(tenant, systemId, bump);
    return `Published ${version}. ${tenant.host} now renders it.`;
  });
}

export async function rollbackAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseRollback(form), async (tenant, version, systemId) => {
    await studio.rollback(tenant, systemId, version);
    return `${version} is now current.`;
  });
}

export interface SeedPreview {
  system?: DesignSystem;
  errors: string[];
}

/** The seed wizard's live preview: compiles the brand basics without saving anything. */
export async function previewSeedAction(form: FormData): Promise<SeedPreview> {
  const hostTenant = await studioTenant();
  if (!previewLimit(hostTenant.id)) return { errors: ['Too many preview requests. Wait a moment, then change a field again.'] };
  const tenant = await editedTenant(hostTenant, tenantFieldOf(form));
  if (!tenant) return { errors: ['Only the admin host can change another tenant.'] };
  const systemId = await studio.resolveSystem(tenant, systemFieldOf(form));
  if (!systemId) return { errors: ['Unknown design system.'] };
  const parsed = parseSeed(form);
  if (!parsed.ok) return { errors: Object.values(parsed.state.fieldErrors ?? {}) };
  try {
    const { system, report } = await studio.preview(tenant, systemId, seedInput(parsed.value));
    return { ...(system ? { system } : {}), errors: report.errors.map((e) => `${e.token}: ${e.reason}`) };
  } catch (error) {
    return { errors: [failure(error).message!] };
  }
}

// ------------------------------------------------------------------ embed settings

export async function addEmbedOriginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(null, () => parseOrigin(form), async (tenant, origin) => {
    await embedSettings.addOrigin(tenant, origin);
    return `${origin} can now embed the chat.`;
  });
}

export async function removeEmbedOriginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(null, () => parseOrigin(form), async (tenant, origin) => {
    await embedSettings.removeOrigin(tenant, origin);
    return `${origin} can no longer embed the chat.`;
  });
}

/** Issues a tenant secret. It is in this response only: the Studio never shows it again. */
export async function issueEmbedKeyAction(): Promise<ActionState> {
  let issued: { id: string; secret: string } | undefined;
  const state = await run(null, () => ({ ok: true, value: null }), async (tenant) => {
    issued = await embedSettings.issueKey(tenant);
    return `Key ${issued.id} is active. Copy its secret now: it is shown only once.`;
  });
  return issued && state.status === 'success' ? { ...state, secret: issued.secret } : state;
}

export async function revokeEmbedKeyAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(null, () => parseKeyId(form), async (tenant, keyId) => {
    await embedSettings.revokeKey(tenant, keyId);
    return `Key ${keyId} is revoked: its secret no longer mints tokens.`;
  });
}

// ------------------------------------------------------------------ chat widget

/** Saves the chat widget settings of the form's design system (each system of the tenant has its own). */
export async function saveWidgetAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseWidget(form, { allowLocalhost: embedAllowsLocalhost(process.env) }), async (tenant, widget, systemId) => {
    // The welcome card's own colours must keep the design system's text on them readable, in both modes.
    const problem = welcomeContrastProblem(widget.chat, await publishedSystem(systemId));
    if (problem) throw new StudioError(problem);
    await embedSettings.saveWidget(tenant, widget, systemId);
    return isOwnSystem(tenant, systemId) ? 'Chat widget settings saved. Live chats pick them up within about a minute.' : `Chat widget settings of ${systemId} saved. Live chats pick them up within about a minute.`;
  }, null);
}

/** The form's design system back to the defaults: the built-in ones for the tenant's own, the default system's for a variant. */
export async function resetWidgetAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseResetWidget(form), async (tenant, _value, systemId) => {
    await embedSettings.resetWidget(tenant, systemId);
    return isOwnSystem(tenant, systemId)
      ? 'Chat widget settings are back to the defaults. Live chats pick them up within about a minute.'
      : `Chat widget settings of ${systemId} follow ${tenant.systemId}'s again. Live chats pick them up within about a minute.`;
  }, null);
}

// ------------------------------------------------------------------ design systems

/**
 * Starts a new design system of the host tenant (`<tenant>--<variant>`) with a draft from the Default template. It is
 * registered with the tenant, and served, only when its first version is published.
 */
export async function createSystemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let created: string | undefined;
  const state = await run(null, (tenant) => parseNewSystem(form, tenant.id), async (tenant, { variant, label }) => {
    created = await studio.createSystem(tenant, variant, label);
    return `${label} draft created. Build it below, then publish it.`;
  }, form);
  return created && state.status === 'success' ? { ...state, system: created } : state;
}

/** Changes the label of the design system being edited (a variant; the default is named after the tenant). */
export async function renameSystemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return run(form, () => parseRenameSystem(form), async (tenant, label, systemId) => {
    await studio.renameSystem(tenant, systemId, label);
    return `Renamed to ${label}. Published versions show the new name after the next publish.`;
  });
}

/**
 * Deletes the design system being edited (a variant), with its drafts, versions and fonts. Irreversible: its id must be
 * typed back. The page it was shown on is gone afterwards, so a success goes to the tenant's own Studio.
 */
export async function deleteSystemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let after = '/tenant-ds';
  const state = await run(form, (tenant) => parseDeleteSystem(form, tenant.id), async (tenant, _value, systemId) => {
    const named = tenantFieldOf(form);
    if (named) after = `/tenant-ds?tenant=${encodeURIComponent(tenant.id)}`;
    // With its own chat widget settings (removed by the delete itself).
    await studio.deleteSystem(tenant, systemId);
    return `${systemId} is deleted.`;
  });
  // `redirect` throws, so it stays outside `run`'s error handling.
  if (state.status === 'success') redirect(after);
  return state;
}
