/**
 * Server-side validation of every Studio form. Each parser turns untrusted
 * FormData into typed values or field errors; nothing from the request reaches
 * the Studio, the compiler or a path unchecked. Values the compiler can judge
 * (token values, documents) are still sanitized again by the compiler.
 */
import { readWidget, type EmbedWidget } from '@ds/embed/config';
import { assertValidVersion, colorModes, presetList, type ColorMode } from '@brewflocktechnologies-ui/design-tokens';
import { inputLimits, sanitizeValue, type DtcgDocument, type ImportInput, type ResolverDocument, type Seed } from '@brewflocktechnologies-ui/design-tokens/compile';
import { normalizeHost, tenantProblems, variantProblem, type Tenant } from '../../tenants';
import { cornerOptions, densityOptions, fontStacks, isOption, type FontStackId } from '../../studio/options';
import { canonicalNames } from '../catalog';
import { convertExportZip, EXPORT_ZIP_LIMITS } from './export-zip';
import { FONT_NAME_PATTERN, MAX_FONT_BYTES, fontWeightProblem, woff2Problem } from './fonts';
import { publishBumps, type PublishBump } from './versions';
import { ICON_SETTING_KEYS } from '@ds/embed/config';
import { datasetKey, WIDGET_FIELDS, WIDGET_URL_FIELDS } from './widget';

/** What a Studio form shows after submitting. */
export interface ActionState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  /** Per form field, why it was rejected. */
  fieldErrors?: Record<string, string>;
  /** A newly issued tenant secret: in this one response only, never stored or shown again. */
  secret?: string;
  /** A design system this action just created: the form goes to its Studio. */
  system?: string;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; state: ActionState };

const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const invalid = (fieldErrors: Record<string, string>, message = 'Check the highlighted fields.'): Parsed<never> => ({
  ok: false,
  state: { status: 'error', message, fieldErrors },
});

/** At most this many extra files referenced by a Resolver document. */
export const MAX_RESOLVER_FILES = 20;
const MAX_FIELD = 200;
const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const text = (form: FormData, name: string): string | undefined => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : undefined;
};
const checked = (form: FormData, name: string) => form.get(name) === 'on';
const file = (form: FormData, name: string): File | undefined => {
  const value = form.get(name);
  // A file input with nothing chosen still submits an empty File (its name varies by
  // encoder), so an empty file counts as no file.
  return value instanceof File && value.size > 0 ? value : undefined;
};

const presetIds = new Set(presetList.map((p) => p.id));

function preset(form: FormData, name: string, errors: Record<string, string>): string {
  const value = text(form, name) ?? '';
  if (!presetIds.has(value)) errors[name] = `Choose one of ${presetList.map((p) => p.label).join(', ')}.`;
  return value;
}

/** An opaque colour the compiler accepts (normalised to `#RRGGBB`). */
function color(form: FormData, name: string, errors: Record<string, string>): string {
  const value = text(form, name) ?? '';
  const sanitized = sanitizeValue('color', value);
  if (!sanitized.ok) {
    errors[name] = `Enter a colour such as a hex value (${sanitized.reason}).`;
    return '';
  }
  return sanitized.value;
}

// ------------------------------------------------------------------ tenants

/** The host a new tenant is reached on: what was typed, `<id>.localhost` when nothing was, and a bare name (no dot) gets `.localhost`. */
export function tenantHost(id: string, typed: string): string {
  if (!typed) return id ? `${id}.localhost` : '';
  return typed.includes('.') || typed === 'localhost' ? typed : `${typed}.localhost`;
}

export function parseCreateTenant(form: FormData): Parsed<Pick<Tenant, 'id' | 'name' | 'host'>> {
  const fields = {
    id: (text(form, 'id') ?? '').toLowerCase(),
    name: text(form, 'name') ?? '',
    host: '',
  };
  fields.host = tenantHost(fields.id, normalizeHost(text(form, 'host')));
  const { systemId: _, ...problems } = tenantProblems({ ...fields, systemId: 'default' });
  return Object.keys(problems).length ? invalid(problems as Record<string, string>) : ok(fields);
}

/** The id of the tenant a form edits or deletes. Only the admin host's forms carry it; the Studio checks it exists. */
function tenantIdField(form: FormData): string {
  return (text(form, 'id') ?? '').toLowerCase();
}

/** Edit a tenant: its name and host (the id is fixed). */
export function parseUpdateTenant(form: FormData): Parsed<{ id: string } & Pick<Tenant, 'name' | 'host'>> {
  const fields = { id: tenantIdField(form), name: text(form, 'name') ?? '', host: normalizeHost(text(form, 'host')) };
  const { systemId: _, ...problems } = tenantProblems({ ...fields, systemId: 'default' });
  return Object.keys(problems).length ? invalid(problems as Record<string, string>) : ok(fields);
}

/** Deleting asks for the id typed back: a mistaken click or a stale page deletes nothing. */
function confirmed(form: FormData, expected: string): boolean {
  return (text(form, 'confirm') ?? '') === expected;
}

export function parseDeleteTenant(form: FormData): Parsed<string> {
  const id = tenantIdField(form);
  if (id.length === 0) return invalid({}, 'Unknown tenant.');
  return confirmed(form, id) ? ok(id) : invalid({ confirm: `Type ${id} to confirm.` });
}

// ------------------------------------------------------------------ draft sources

export function parseTemplate(form: FormData): Parsed<{ preset: string; brand?: string }> {
  const errors: Record<string, string> = {};
  const presetId = preset(form, 'preset', errors);
  const brand = checked(form, 'overrideBrand') ? color(form, 'brand', errors) : undefined;
  return Object.keys(errors).length ? invalid(errors) : ok({ preset: presetId, ...(brand ? { brand } : {}) });
}

export function parseSeed(form: FormData): Parsed<Seed> {
  const errors: Record<string, string> = {};
  const primary = color(form, 'primary', errors);
  const secondary = checked(form, 'useSecondary') ? color(form, 'secondary', errors) : undefined;
  const neutral = checked(form, 'useNeutral') ? color(form, 'neutral', errors) : undefined;
  const font = text(form, 'font');
  const corner = text(form, 'corner');
  const density = text(form, 'density');
  if (!isOption(fontStacks, font)) errors.font = 'Choose a font family from the list.';
  if (!isOption(cornerOptions, corner)) errors.corner = 'Choose a corner style.';
  if (!isOption(densityOptions, density)) errors.density = 'Choose a density.';
  if (Object.keys(errors).length) return invalid(errors);
  return ok({
    primary,
    ...(secondary ? { secondary } : {}),
    ...(neutral ? { neutral } : {}),
    fontFamily: fontStacks[font as FontStackId].stack,
    corner: corner as Seed['corner'],
    density: density as Seed['density'],
  });
}

/** Reads an uploaded JSON document: size-limited before it is read, parsed, and an object. */
async function jsonDocument(upload: File, field: string, errors: Record<string, string>): Promise<DtcgDocument | undefined> {
  if (upload.size > inputLimits.bytes) {
    errors[field] = `${upload.name} is larger than ${inputLimits.bytes / 1024} KB.`;
    return undefined;
  }
  try {
    const doc: unknown = JSON.parse(await upload.text());
    if (typeof doc === 'object' && doc !== null && !Array.isArray(doc)) return doc as DtcgDocument;
    errors[field] = `${upload.name} must contain a JSON object.`;
  } catch {
    errors[field] = `${upload.name} is not valid JSON.`;
  }
  return undefined;
}

/** DTCG upload: one file per mode (light and/or dark), or a Resolver document plus the files it references. */
async function parseResolverImport(form: FormData, base: string, errors: Record<string, string>): Promise<Parsed<{ extends: string; source: ImportInput }>> {
  const upload = file(form, 'resolver');
  const extra = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
  if (!upload) errors.resolver = 'Choose the Resolver document.';
  if (extra.length > MAX_RESOLVER_FILES) errors.files = `Upload at most ${MAX_RESOLVER_FILES} referenced files.`;
  const resolver = upload && (await jsonDocument(upload, 'resolver', errors));
  // Keyed by file name for $ref lookups: no prototype, no prototype-like names, no duplicates.
  const files: Record<string, DtcgDocument> = Object.create(null);
  for (const f of extra.slice(0, MAX_RESOLVER_FILES)) {
    if (PROTOTYPE_KEYS.has(f.name) || Object.hasOwn(files, f.name)) {
      errors.files = PROTOTYPE_KEYS.has(f.name) ? `"${f.name}" is not an allowed file name.` : `Two referenced files are named ${f.name}.`;
      continue;
    }
    const doc = await jsonDocument(f, 'files', errors);
    if (doc) files[f.name] = doc;
  }
  if (Object.keys(errors).length || !resolver) return invalid(errors);
  return ok({ extends: base, source: { format: 'dtcg-resolver', resolver: resolver as unknown as ResolverDocument, files } });
}

export async function parseDtcgImport(form: FormData): Promise<Parsed<{ extends: string; source: ImportInput }>> {
  const errors: Record<string, string> = {};
  const base = preset(form, 'extends', errors);
  const kind = text(form, 'kind');
  if (kind === 'resolver') return parseResolverImport(form, base, errors);
  if (kind !== 'modes') return invalid({ kind: 'Choose per-mode files or a Resolver document.' });
  const modes: Partial<Record<ColorMode, DtcgDocument>> = {};
  for (const mode of colorModes) {
    const upload = file(form, mode);
    const doc = upload && (await jsonDocument(upload, mode, errors));
    if (doc) modes[mode] = doc;
  }
  if (!file(form, 'light') && !file(form, 'dark')) errors.light = 'Choose a light file, a dark file, or both.';
  return Object.keys(errors).length ? invalid(errors) : ok({ extends: base, source: { format: 'dtcg', modes } });
}

/**
 * A design tool's export as one zip (Material Theme Builder, Fluent 2). It is converted here, server-side, to the two
 * canonical documents, and imported exactly like an uploaded pair of DTCG files. `label` is the tenant's name.
 */
export async function parseExportZip(form: FormData, label: string): Promise<Parsed<{ extends: string; source: ImportInput; vendor: string; warnings: string[] }>> {
  const errors: Record<string, string> = {};
  const base = preset(form, 'extends', errors);
  const upload = file(form, 'zip');
  if (!upload) errors.zip = 'Choose the export (.zip).';
  else if (upload.size > EXPORT_ZIP_LIMITS.zipBytes) errors.zip = `${upload.name} is larger than ${EXPORT_ZIP_LIMITS.zipBytes / 1024 / 1024} MB.`;
  if (Object.keys(errors).length || !upload) return invalid(errors);
  const converted = convertExportZip(new Uint8Array(await upload.arrayBuffer()), { light: text(form, 'light'), dark: text(form, 'dark'), label });
  if (!converted.ok) return invalid({ [converted.field]: converted.reason });
  return ok({ extends: base, source: { format: 'dtcg', modes: { light: converted.light as DtcgDocument, dark: converted.dark as DtcgDocument } }, vendor: converted.vendor, warnings: converted.warnings });
}

/** The zip of the inspect action: present and within the size limit, else a reason. */
export function exportZipUpload(form: FormData): { upload: File } | { error: string } {
  const upload = file(form, 'zip');
  if (!upload) return { error: 'Choose the export (.zip).' };
  if (upload.size > EXPORT_ZIP_LIMITS.zipBytes) return { error: `${upload.name} is larger than ${EXPORT_ZIP_LIMITS.zipBytes / 1024 / 1024} MB.` };
  return { upload };
}

export const exportChoice = (form: FormData): { light?: string; dark?: string } => ({ light: text(form, 'light') || undefined, dark: text(form, 'dark') || undefined });

export function parseShadcnImport(form: FormData): Parsed<{ extends: string; source: ImportInput }> {
  const errors: Record<string, string> = {};
  const base = preset(form, 'extends', errors);
  const css = text(form, 'css') ?? '';
  if (css.length === 0) errors.css = 'Paste the theme CSS (the :root and .dark blocks).';
  else if (css.length > inputLimits.bytes) errors.css = `The CSS is longer than ${inputLimits.bytes / 1024} KB.`;
  return Object.keys(errors).length ? invalid(errors) : ok({ extends: base, source: { format: 'shadcn-css', css } });
}

// ------------------------------------------------------------------ mapping and fixes

/** Mapping rows are `map:<source path>` → canonical name, or empty to leave the path unmapped. */
export const MAPPING_FIELD_PREFIX = 'map:';

export function parseMapping(form: FormData): Parsed<Record<string, string>> {
  const choices: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (!key.startsWith(MAPPING_FIELD_PREFIX)) continue;
    const path = key.slice(MAPPING_FIELD_PREFIX.length);
    if (typeof value !== 'string' || path.length === 0 || path.length > MAX_FIELD) {
      errors[key] = 'Invalid mapping row.';
    } else if (value !== '') {
      if (canonicalNames.has(value)) choices[path] = value;
      else errors[key] = `"${value}" is not a canonical token.`;
    }
  }
  return Object.keys(errors).length ? invalid(errors) : ok(choices);
}

export function parseFix(form: FormData): Parsed<{ mode: ColorMode; fg: string; bg: string }> {
  const mode = text(form, 'mode');
  const fg = text(form, 'fg') ?? '';
  const bg = text(form, 'bg') ?? '';
  if (!(colorModes as readonly (string | undefined)[]).includes(mode) || !canonicalNames.has(fg) || !canonicalNames.has(bg)) {
    return invalid({}, 'Unknown contrast pair.');
  }
  return ok({ mode: mode as ColorMode, fg, bg });
}

// ------------------------------------------------------------------ fonts

export async function parseFontUpload(form: FormData): Promise<Parsed<{ name: string; fallback: FontStackId; bytes: Uint8Array; weight?: string; style?: 'normal' | 'italic' }>> {
  const errors: Record<string, string> = {};
  const name = text(form, 'name') ?? '';
  const weight = text(form, 'weight')?.trim() || undefined;
  const style = text(form, 'style') || undefined;
  if (weight) {
    const problem = fontWeightProblem(weight);
    if (problem) errors.weight = problem;
  }
  if (style && style !== 'normal' && style !== 'italic') errors.style = 'Choose normal or italic.';
  if (style && !weight) errors.weight = 'Choose the weight this file is for.';
  const fallback = text(form, 'fallback');
  const upload = file(form, 'file');
  if (!checked(form, 'attest')) errors.attest = 'Confirm that your licence allows embedding this font on the web.';
  if (!FONT_NAME_PATTERN.test(name)) errors.name = 'Use letters, digits, spaces and dashes (max 40), starting with a letter.';
  if (!isOption(fontStacks, fallback)) errors.fallback = 'Choose a fallback font stack.';
  let bytes: Uint8Array | undefined;
  if (!upload) errors.file = 'Choose a .woff2 file.';
  else if (upload.size > MAX_FONT_BYTES) errors.file = `The file is larger than ${MAX_FONT_BYTES / 1024 / 1024} MB.`;
  else {
    // The content decides, not the file name or the browser-supplied MIME type.
    bytes = new Uint8Array(await upload.arrayBuffer());
    const problem = woff2Problem(bytes);
    if (problem) errors.file = problem;
  }
  if (Object.keys(errors).length || !bytes) return invalid(errors);
  return ok({ name, fallback: fallback as FontStackId, bytes, ...(weight ? { weight } : {}), ...(style ? { style: style as 'normal' | 'italic' } : {}) });
}

// ------------------------------------------------------------------ publish and rollback

export function parsePublish(form: FormData): Parsed<PublishBump> {
  const bump = text(form, 'bump');
  return (publishBumps as readonly (string | undefined)[]).includes(bump) ? ok(bump as PublishBump) : invalid({ bump: 'Choose a minor or major version.' });
}

export function parseRollback(form: FormData): Parsed<string> {
  const version = text(form, 'version') ?? '';
  try {
    assertValidVersion(version);
    return ok(version);
  } catch {
    return invalid({}, 'Unknown version.');
  }
}

// ------------------------------------------------------------------ embed settings

const MAX_ORIGIN = 2048;
const KEY_ID = /^[\w.-]{1,64}$/;

/** An origin to allow or remove; whether it is an exact origin is decided by the embed policy. */
export function parseOrigin(form: FormData): Parsed<string> {
  const origin = text(form, 'origin') ?? '';
  if (origin.length === 0 || origin.length > MAX_ORIGIN) return invalid({ origin: 'Enter an origin such as https://shop.example.com.' });
  return ok(origin);
}

export function parseKeyId(form: FormData): Parsed<string> {
  const id = text(form, 'keyId') ?? '';
  return KEY_ID.test(id) ? ok(id) : invalid({}, 'Unknown key.');
}

// ------------------------------------------------------------------ chat widget

/** Longest image or link address the Studio saves (the loader reads any length, so snippets out there keep working). */
export const WIDGET_URL_MAX = 2048;
/** A registry icon name (what an icon setting holds when it is not an address). */
const ICON_NAME_FORMAT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The problem with an image or link address field (`|`-separated for a list), or undefined. Stricter than the loader,
 * which reads `http://localhost` anywhere: the Studio saves it only where local addresses are allowed (development),
 * as it does origins, so a production snippet never makes a visitor's browser ask its own machine for an image.
 */
function urlProblem(value: string, allowLocalhost: boolean): string | undefined {
  for (const url of value.split('|').map((item) => item.trim()).filter(Boolean)) {
    if (url.length > WIDGET_URL_MAX) return `An address is longer than ${WIDGET_URL_MAX} characters.`;
    if (!allowLocalhost && !url.toLowerCase().startsWith('https://')) return `Use an https address: "${url.slice(0, 80)}" is not.`;
  }
  return undefined;
}

/**
 * The Customisation page's settings, checked by the loader's own readers (`readWidget`), so the
 * Studio accepts exactly what the widget accepts, and its image and link addresses as above.
 * Fields absent from the form take their defaults; for a flag the form sends `false` before its
 * checkbox, so the last value wins.
 */
export function parseWidget(form: FormData, { allowLocalhost = false }: { allowLocalhost?: boolean } = {}): Parsed<EmbedWidget> {
  const dataset: Record<string, string> = {};
  for (const key of WIDGET_FIELDS) {
    const values = form.getAll(key).filter((v): v is string => typeof v === 'string');
    if (values.length) dataset[key] = values.at(-1)!;
  }
  let widget: EmbedWidget;
  try {
    widget = readWidget(dataset);
  } catch (error) {
    const message = error instanceof Error ? error.message.replace(/^\[ds-chat\] /, '') : String(error);
    const attribute = /data-[a-z-]+/.exec(message)?.[0];
    return invalid(attribute ? { [datasetKey(attribute)]: message } : {}, attribute ? 'Check the highlighted fields.' : message);
  }
  const urlErrors = Object.fromEntries(
    [...WIDGET_URL_FIELDS, ...ICON_SETTING_KEYS].flatMap((key) => {
      const value = dataset[key];
      // An icon setting is a registry icon name or an address: only an address is checked as one.
      const problem = value && !(ICON_SETTING_KEYS.includes(key as never) && ICON_NAME_FORMAT.test(value.trim())) ? urlProblem(value, allowLocalhost) : undefined;
      return problem ? [[key, problem]] : [];
    }),
  );
  return Object.keys(urlErrors).length ? invalid(urlErrors) : ok(widget);
}

/** Reset replaces every chat widget setting of a design system and cannot be undone: its box must be ticked. */
export function parseResetWidget(form: FormData): Parsed<null> {
  return text(form, 'confirm') === 'reset' ? ok(null) : invalid({ confirm: 'Tick the box: a reset replaces every setting and cannot be undone.' });
}

// ------------------------------------------------------------------ design systems

import { SYSTEM_FIELD, TENANT_FIELD } from './system-field';
export { SYSTEM_FIELD };

export const systemFieldOf = (form: FormData): string | undefined => text(form, SYSTEM_FIELD);
export const tenantFieldOf = (form: FormData): string | undefined => text(form, TENANT_FIELD);

const MAX_LABEL = 60;

const labelProblem = (label: string): string | undefined =>
  label.length === 0 || label.length > MAX_LABEL || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(label) ? `Use 1–${MAX_LABEL} characters without control characters.` : undefined;

/** The "New design system" form: a variant name (becomes `<tenant>--<name>`) and a display label. */
export function parseNewSystem(form: FormData, tenantId: string): Parsed<{ variant: string; label: string }> {
  const variant = (text(form, 'variant') ?? '').toLowerCase();
  const label = text(form, 'label') ?? '';
  const errors: Record<string, string> = {};
  const problem = variantProblem(tenantId, variant);
  if (problem) errors.variant = problem;
  const labelError = labelProblem(label);
  if (labelError) errors.label = labelError;
  return Object.keys(errors).length ? invalid(errors) : ok({ variant, label });
}

/** The "Rename" form of a design system: its display label. */
export function parseRenameSystem(form: FormData): Parsed<string> {
  const label = text(form, 'label') ?? '';
  const problem = labelProblem(label);
  return problem ? invalid({ label: problem }) : ok(label);
}

/** The "Delete" form of a design system: the system's id typed back (no system field means the tenant's own). */
export function parseDeleteSystem(form: FormData, tenantId: string): Parsed<null> {
  const systemId = systemFieldOf(form) || tenantId;
  return confirmed(form, systemId) ? ok(null) : invalid({ confirm: `Type ${systemId} to confirm.` });
}
