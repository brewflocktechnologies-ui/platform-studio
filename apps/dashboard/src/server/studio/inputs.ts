/**
 * Studio inputs → compiler inputs. One function turns a stored input into a
 * `CompileInput`, so the Studio, publish and the recompile CLI compile exactly
 * the same thing from the same record.
 */
import { colorModes } from '@brewflocktechnologies-ui/design-tokens';
import { importSource, type CompileInput, type ImportInput, type ModeValues, type Seed, type TokenMapping } from '@brewflocktechnologies-ui/design-tokens/compile';
import { variantName, type Tenant } from '../../tenants';
import { canonicalNames } from '../catalog';
import { fontFamilyValue, manifestFont } from './fonts';
import type { StudioInput } from './repository';

/** The base every seed extends: it supplies what brand basics do not (type scale, strokes, shadows). */
export const SEED_BASE = 'default';

/** Per mode, `b` over `a`. */
export function mergePins(a: ModeValues | undefined, b: ModeValues): ModeValues {
  return Object.fromEntries(colorModes.map((m) => [m, { ...a?.[m], ...b[m] }]));
}

/** The manifest label: the tenant's name for its default system, "<tenant> - <variant label>" for a variant. */
export function systemLabel(tenant: Pick<Tenant, 'id' | 'name'>, systemId: string, input: Pick<StudioInput, 'label'>): string {
  if (systemId === tenant.id) return tenant.name;
  return `${tenant.name} - ${input.label ?? variantName(tenant.id, systemId)}`;
}

export function compileInputFor(tenant: Pick<Tenant, 'id' | 'name'>, systemId: string, version: string, input: StudioInput): CompileInput {
  // An uploaded font is authored like a pin, in both modes (fonts do not vary by mode), and
  // listed in the manifest so every runtime can load it. Its family and URL are namespaced by system id.
  const font = input.font ? { 'font.family.base': fontFamilyValue(systemId, input.font) } : undefined;
  const pins = font ? mergePins(input.pins, { light: font, dark: font }) : input.pins;
  return {
    id: systemId,
    label: systemLabel(tenant, systemId, input),
    version,
    ...(input.extends ? { extends: input.extends } : {}),
    source: input.source,
    ...(input.mapping ? { mapping: input.mapping } : {}),
    ...(pins ? { pins } : {}),
    ...(input.generate ? { generate: input.generate } : {}),
    ...(input.font ? { fonts: [manifestFont(systemId, input.font)] } : {}),
  };
}

/** A preset as the starting point, optionally with its brand colour replaced (authored in light; dark is generated from it). */
export function templateInput(preset: string, brand?: string): StudioInput {
  const light = brand ? { color: { brand: { background: { $type: 'color', $value: brand } } } } : undefined;
  return { flow: 'template', extends: preset, source: { format: 'dtcg', modes: light ? { light } : {} } };
}

export function seedInput(seed: Seed): StudioInput {
  return { flow: 'seed', extends: SEED_BASE, source: { format: 'seed', seed } };
}

export function importInput(flow: 'dtcg' | 'shadcn', source: ImportInput, extendsPreset: string): StudioInput {
  return { flow, extends: extendsPreset, source };
}

/**
 * Every token path a DTCG source defines, split into paths that already are
 * canonical names (mapped as themselves) and the rest (the mapping UI's rows).
 * An empty mapping maps nothing, so the importer reports every path as unmapped.
 */
export function sourcePaths(source: ImportInput): { canonical: string[]; other: string[] } {
  if (source.format !== 'dtcg' && source.format !== 'dtcg-resolver') return { canonical: [], other: [] };
  const all = importSource(source, {}).unmapped;
  return { canonical: all.filter((p) => canonicalNames.has(p)), other: all.filter((p) => !canonicalNames.has(p)) };
}

/**
 * The compiler mapping for a DTCG source: every canonical-named path as itself,
 * plus the user's choices (`{ source path: canonical name }`), which win.
 */
export function mappingFor(source: ImportInput, choices: Readonly<Record<string, string>>): TokenMapping {
  const mapping: TokenMapping = Object.fromEntries(sourcePaths(source).canonical.map((p) => [p, p]));
  for (const [path, canonical] of Object.entries(choices)) mapping[canonical] = path;
  return mapping;
}

/** `{ source path: canonical name }` the user chose (the mapping minus its identity entries). */
export function mappingChoices(mapping: TokenMapping | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(mapping ?? {}).filter(([canonical, path]) => canonical !== path).map(([c, p]) => [p, c]));
}
