/**
 * shadcn/ui theme CSS importer. Reads the custom properties of `:root` (light) and
 * `.dark` (dark) with the CSS tokenizer; everything else is skipped and reported.
 * The CSS is parsed, never passed through: each mapped value is resolved to plain
 * text here and sanitized by the compiler like any other import.
 *
 * Import-time conversions, each reported as a warning:
 *   - `var(--x)` resolves to another declared variable (`.dark` falls back to `:root`)
 *     or to a canonical `--ds-*` token mapped from this stylesheet; fallbacks are not supported;
 *   - bare HSL channels (`222.2 47.4% 11.2%`, shadcn ≤ v3) become `hsl(…)`;
 *   - a rem `--radius` becomes px at shadcn's 16px root;
 *   - translucent colours (shadcn v4 dark `--border: oklch(1 0 0 / 10%)`) are
 *     composited over the mode's `--background`, because canonical colours are opaque.
 */
import { cssVarName, type ColorMode } from '@ds/tokens';
import { parseStylesheet, type Declaration } from '../css/stylesheet';
import { serialize, significant, type CssToken } from '../css/tokenizer';
import { inputLimits } from '../limits';
import { canonicalTypes, errorMessage, own } from '../util';
import { compositeOver, toHex } from '../values/color';
import { parseColorValue } from '../values/sanitize';
import { shadcnBackdrop, shadcnToCanonical } from './shadcn-map';
import { emptyImport, unmappedOf, type ImportedMode, type ImportResult } from './types';

const modeSelectors: Record<string, ColorMode> = { ':root': 'light', '.dark': 'dark' };
const canonicalByVar = new Map(Object.entries(shadcnToCanonical).map(([v, c]) => [cssVarName(c), v]));
const BARE_HSL = /^-?[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%$/;
const PLAIN_REM = /^(\d+(?:\.\d+)?|\.\d+)rem$/;
const ROOT_FONT_SIZE_PX = 16;

type Lookup = (name: string) => CssToken[] | undefined;

/**
 * `name` → its value with every `var(--x)` replaced by the resolved text of `--x`.
 * Each variable is resolved once (memoised), so shared references cost linear time;
 * cycles, chains deeper than `aliasDepth` and expansions beyond `expandedLength` fail.
 */
function varResolver(lookup: Lookup) {
  const done = new Map<string, string | Error>();
  const visiting: string[] = [];

  const resolveName = (name: string): string => {
    const cached = done.get(name);
    if (cached instanceof Error) throw cached;
    if (cached !== undefined) return cached;
    if (visiting.includes(name)) throw new Error(`var() cycle: ${[...visiting.slice(visiting.indexOf(name)), name].join(' → ')}`);
    if (visiting.length >= inputLimits.aliasDepth) throw new Error(`var() chain is deeper than ${inputLimits.aliasDepth}`);
    const target = lookup(name);
    if (!target) throw new Error(`var(${name}) does not resolve to a declared variable or a mapped canonical token`);
    visiting.push(name);
    try {
      const text = expand(target);
      done.set(name, text);
      return text;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      done.set(name, error);
      throw error;
    } finally {
      visiting.pop();
    }
  };

  const expand = (tokens: CssToken[]): string => {
    let out = '';
    let i = 0;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.type !== 'function' || t.value !== 'var') {
        out += t.raw;
      } else {
        const close = tokens.findIndex((x, j) => j > i && x.type === ')');
        const args = significant(tokens.slice(i + 1, close === -1 ? tokens.length : close));
        if (close === -1 || args.length !== 1 || args[0].type !== 'ident' || !args[0].value.startsWith('--')) {
          throw new Error(`unsupported var() "${serialize(tokens.slice(i, close + 1))}" (fallbacks are not supported)`);
        }
        out += resolveName(args[0].value);
        i = close;
      }
      if (out.length > inputLimits.expandedLength) throw new Error(`value expands beyond ${inputLimits.expandedLength} characters`);
      i++;
    }
    return out.trim();
  };

  return resolveName;
}

/** Applies the import-time conversions for one mapped value; returns the value to sanitize. */
function convert(text: string, type: string, backdrop: string | undefined, note: (reason: string) => void): string {
  if (type === 'color') {
    const color = BARE_HSL.test(text) ? `hsl(${text})` : text;
    if (color !== text) note(`bare HSL channels read as hsl(${text})`);
    const parsed = parseColorValue(color);
    if (!parsed.ok || parsed.rgba.alpha >= 1) return color;
    const under = backdrop === undefined ? undefined : parseColorValue(backdrop);
    if (!under?.ok || under.rgba.alpha < 1) return color; // the sanitizer reports the translucent value
    const hex = toHex(compositeOver(parsed.rgba, under.rgba));
    note(`translucent ${color} composited over ${shadcnBackdrop} to ${hex}`);
    return hex;
  }
  // Plain decimal rem only; anything else (exponents, calc) reaches the sanitizer, which rejects rem.
  const rem = PLAIN_REM.exec(text);
  if (type === 'dimension' && rem) {
    const px = `${Math.round(Number(rem[1]) * ROOT_FONT_SIZE_PX)}px`;
    note(`${text} converted to ${px} (${ROOT_FONT_SIZE_PX}px root)`);
    return px;
  }
  return text;
}

type DeclaredByMode = Partial<Record<ColorMode, Map<string, Declaration>>>;

function collectDeclarations(sheet: ReturnType<typeof parseStylesheet>, result: ImportResult): DeclaredByMode {
  const declared: DeclaredByMode = {};
  for (const rule of sheet.rules) {
    const mode = own(modeSelectors, rule.selector);
    if (!mode) {
      result.warnings.push({ token: rule.selector, reason: 'rule ignored (only :root and .dark are read)' });
      continue;
    }
    const decls = (declared[mode] ??= new Map());
    for (const d of rule.declarations) decls.set(d.name, d);
  }
  return declared;
}

/** One mode's declarations imported into canonical tokens; records the shadcn names it used. */
function importMode(mode: ColorMode, decls: Map<string, Declaration>, declared: DeclaredByMode, result: ImportResult, used: Set<string>): ImportedMode {
  const lookup: Lookup = (name) => {
    const declaration = decls.get(name) ?? declared.light?.get(name);
    if (declaration) return declaration.value;
    const shadcnName = canonicalByVar.get(name);
    return shadcnName ? lookup(shadcnName) : undefined;
  };
  const resolve = varResolver(lookup);
  // Resolved once per mode; an unusable backdrop just leaves translucent colours for the sanitizer to report.
  let backdrop: string | undefined;
  try {
    backdrop = lookup(shadcnBackdrop) ? resolve(shadcnBackdrop) : undefined;
  } catch {
    backdrop = undefined;
  }
  // As in the cascade, `.dark` only overrides: every `:root` variable also applies in dark.
  const names = new Set([...(declared.light?.keys() ?? []), ...decls.keys()]);
  const imported: ImportedMode = {};
  for (const name of names) {
    const canonical = own(shadcnToCanonical, name);
    if (!canonical) continue;
    used.add(name);
    const note = (reason: string) => result.warnings.push({ token: name, mode, reason });
    try {
      imported[canonical] = { value: convert(resolve(name), canonicalTypes.get(canonical)!, backdrop, note), source: name };
    } catch (err) {
      result.errors.push({ token: name, mode, reason: errorMessage(err) });
    }
  }
  return imported;
}

export function importShadcnCss(css: string): ImportResult {
  const result = emptyImport();
  const sheet = parseStylesheet(css);
  const declared = collectDeclarations(sheet, result);
  result.warnings.push(...sheet.skipped.map((s) => ({ token: 'stylesheet', reason: `skipped ${s}` })));

  const seen: string[] = [];
  const used = new Set<string>();
  for (const mode of ['light', 'dark'] as const) {
    const decls = declared[mode];
    if (!decls) continue;
    seen.push(...decls.keys());
    result.modes[mode] = importMode(mode, decls, declared, result, used);
  }
  result.unmapped = unmappedOf(seen, used);
  return result;
}
