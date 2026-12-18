/**
 * Reading and writing the DTCG shapes every vendor export shares: alias chains across merged files, opaque sRGB
 * colours, px lengths, shadow layers, and the nested document the converters emit.
 */
import { hex } from './colour.ts';

export const isObj = (n: unknown): n is Record<string, any> => n !== null && typeof n === 'object' && !Array.isArray(n);
export const isToken = (n: unknown): n is Record<string, any> => isObj(n) && '$value' in n;

/** Nested DTCG leaves, in a stable order: `{ 'a.b': leaf }` becomes `{ a: { b: leaf } }`. */
export function setPath(doc: Record<string, any>, name: string, token: unknown): void {
  const parts = name.split('.');
  let node = doc;
  for (const part of parts.slice(0, -1)) node = node[part] ??= {};
  node[parts.at(-1)!] = token;
}

/** An opaque DTCG sRGB colour as `#RRGGBB`; `where` names it in the error. Translucent colours are refused. */
export function srgbHex(value: unknown, where: string): string {
  if (!isObj(value) || value.colorSpace !== 'srgb' || !Array.isArray(value.components) || value.components.length !== 3) throw new Error(`${where}: not an srgb colour`);
  if (value.alpha !== undefined && value.alpha !== 1) throw new Error(`${where}: translucent colours are not supported (alpha ${value.alpha})`);
  return hex(value.components.map((c: number) => c * 255));
}

export const px = (n: number): string => `${n}px`;

export const cssLength = (v: { value: number; unit: string }): string => (v.value === 0 ? '0' : `${v.value}${v.unit}`);
const roundAlpha = (a: number) => Number(a.toFixed(4));
const cssColour = (c: { components: number[]; alpha: number }, alphaScale: number) => `rgba(${c.components.map((x) => Math.round(x * 255)).join(', ')}, ${roundAlpha(c.alpha * alphaScale)})`;

/** Shadow layers (DTCG) as one CSS box-shadow value, every layer's alpha scaled by `alphaScale`. */
export function cssShadow(value: unknown, where: string, alphaScale = 1): string {
  const layers = Array.isArray(value) ? value : [value];
  return layers
    .map((l) => {
      if (!isObj(l) || l.inset === true) throw new Error(`${where}: unsupported shadow layer`);
      return [l.offsetX, l.offsetY, l.blur, l.spread].map(cssLength).join(' ') + ` ${cssColour(l.color, alphaScale)}`;
    })
    .join(', ');
}

export function mergeInto(target: Record<string, any>, source: Record<string, any>, where: string): void {
  for (const [key, value] of Object.entries(source)) {
    if (key.startsWith('$')) continue;
    if (!(key in target)) target[key] = value;
    else if (isObj(target[key]) && isObj(value) && !isToken(target[key]) && !isToken(value)) mergeInto(target[key], value, `${where}.${key}`);
    else throw new Error(`${where}.${key} is defined in two of the export's files`);
  }
}

export interface Resolved {
  type: string | undefined;
  value: any;
  path: string;
}

/**
 * `{ resolve(path) }` over several export files merged into one tree (their root names must not collide); aliases
 * (`{a.b}`) are followed. `trace` (optional) collects every token path an alias chain visits.
 */
export function mergedExport(read: (name: string) => any, files: string[], trace?: Set<string>) {
  const merged: Record<string, any> = {};
  for (const file of files) mergeInto(merged, structuredClone(read(`${file}.json`)), file);
  const find = (path: string) => path.split('.').reduce((node: any, key) => (isObj(node) ? node[key] : undefined), merged);
  const resolve = (path: string, hops = 0): Resolved => {
    const token = find(path);
    if (!isToken(token)) throw new Error(`the export has no ${path}`);
    trace?.add(path);
    const alias = typeof token.$value === 'string' ? /^\{([^{}]+)\}$/.exec(token.$value) : null;
    if (!alias) return { type: token.$type, value: token.$value, path };
    if (hops >= 32) throw new Error(`alias chain from ${path} is deeper than 32`);
    return resolve(alias[1]!, hops + 1);
  };
  return { resolve };
}
