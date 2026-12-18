/**
 * Embed helpers (`@ds/engine/embed`): theme a shadow root on a third-party page.
 *
 * Host-page rules beat `:host` rules for normal declarations, and `all: initial`
 * does not reset custom properties. So the complete token set and the inherited
 * property resets are written on an inner `.ds-root` element inside the shadow
 * root, never on the host element (proposal 001 §3.2).
 *
 * Embeds run on pages we don't control, so token names and values are checked
 * here too (defence in depth behind the publish gate): only canonical names, and
 * values that cannot break out of their declaration.
 */
import { canonicalTokenNames, cssVarName, type CanonicalTokenMap } from '@brewflocktechnologies-ui/design-tokens';

export const EMBED_ROOT_CLASS = 'ds-root';

const KNOWN = new Set<string>(canonicalTokenNames);
/** Characters and functions that could end a declaration, open a rule, or fetch or read a resource. */
const UNSAFE_VALUE = /[;{}<>\\]|\/\*|url\(|src\(|attr\(|image\(|image-set\(|@import|expression\(/i;

/** Validated `--ds-*` declarations, in canonical order. Throws on anything unsafe. */
export function embedDeclarations(tokens: Partial<CanonicalTokenMap>): [string, string][] {
  return Object.entries(tokens).map(([name, value]) => {
    if (!KNOWN.has(name)) throw new Error(`[embed] not a canonical token: ${name}`);
    if (typeof value !== 'string' || UNSAFE_VALUE.test(value)) throw new Error(`[embed] unsafe value for ${name}`);
    return [cssVarName(name), value];
  });
}

/**
 * `all: initial` first: it resets every inherited (and non-inherited) property
 * a host page could leak in, including ones nobody thinks to list
 * (`-webkit-text-fill-color`, `writing-mode`, `visibility`, `hyphens`…). It
 * leaves custom properties, `direction` and `unicode-bidi` alone, so tokens
 * and `dir` keep working. Then the properties the embed needs are re-declared.
 */
const RESET_ALL: [string, string] = ['all', 'initial'];
const RESETS: [string, string][] = [
  ['display', 'block'],
  ['font', 'normal var(--ds-font-weight-regular) var(--ds-font-size-300) / var(--ds-line-height-300) var(--ds-font-family-base)'],
  ['color', 'var(--ds-color-foreground-1)'],
  ['cursor', 'auto'],
  ['visibility', 'visible'],
];

export function embedStyleText(tokens: Partial<CanonicalTokenMap>, colorScheme: 'light' | 'dark'): string {
  const declarations = [RESET_ALL, ...embedDeclarations(tokens), ...RESETS, ['color-scheme', colorScheme]];
  const body = declarations.map(([k, v]) => `${k}: ${v}`).join('; ');
  return `.${EMBED_ROOT_CLASS} { ${body}; }`;
}

/**
 * One rule setting validated `tokens` on `selector`, for overriding a few tokens on part of an embed (empty when there
 * are none). `selector` must be the caller's own constant, never host or tenant input.
 */
export function embedTokenRule(selector: string, tokens: Partial<CanonicalTokenMap>): string {
  const declarations = embedDeclarations(tokens);
  return declarations.length ? `${selector} { ${declarations.map(([k, v]) => `${k}: ${v}`).join('; ')}; }` : '';
}

type StyleTarget = Document | ShadowRoot;
const sheets = new WeakMap<StyleTarget, Map<string, CSSStyleSheet>>();

const constructable = (target: StyleTarget) =>
  'adoptedStyleSheets' in target && typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype;

/**
 * Sets the stylesheet named `key` on a document or shadow root. The single place
 * embeds write styles (conformance bans style writes elsewhere). Uses a
 * constructable stylesheet when available (also the only option on strict-CSP
 * hosts: `style-src` blocks `<style>` elements but not constructed sheets), else a
 * `<style data-ds-embed="key">` element for browsers without constructable sheets.
 * Calling it again with the same key replaces that sheet, and re-adopts it if
 * something else replaced `adoptedStyleSheets`.
 *
 * `css` must already be validated: callers pass `embedStyleText` output or
 * `fontFaceRule` output from `@ds/tokens`, never raw tenant or host input.
 */
export function adoptStyles(target: StyleTarget, key: string, css: string): void {
  if (constructable(target)) {
    const byKey = sheets.get(target) ?? new Map<string, CSSStyleSheet>();
    sheets.set(target, byKey);
    const sheet = byKey.get(key) ?? new CSSStyleSheet();
    byKey.set(key, sheet);
    sheet.replaceSync(css);
    if (!target.adoptedStyleSheets.includes(sheet)) target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
    return;
  }
  // nodeType, not instanceof: the panel's document belongs to another realm than the loader's.
  const isDocument = target.nodeType === 9;
  const parent = isDocument ? (target as Document).head : (target as ShadowRoot);
  const owner = isDocument ? (target as Document) : (target as ShadowRoot).ownerDocument;
  let style = [...parent.querySelectorAll<HTMLStyleElement>('style[data-ds-embed]')].find(
    (s) => s.dataset.dsEmbed === key,
  );
  if (!style) {
    style = owner.createElement('style');
    style.dataset.dsEmbed = key;
    parent.prepend(style);
  }
  style.textContent = css;
}

/** Applies tokens to a shadow root (mode or system switch replaces the sheet). */
export function applyEmbedTokens(root: ShadowRoot, tokens: Partial<CanonicalTokenMap>, colorScheme: 'light' | 'dark'): void {
  adoptStyles(root, 'tokens', embedStyleText(tokens, colorScheme));
}
