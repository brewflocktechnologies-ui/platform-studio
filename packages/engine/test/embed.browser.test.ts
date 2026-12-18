/**
 * Real-browser proof of the embed isolation rule (proposal 001 §3.2): host-page
 * rules beat `:host` rules, so tokens live on an inner `.ds-root` instead.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { adoptStyles, applyEmbedTokens, EMBED_ROOT_CLASS, embedTokenRule } from '../src/embed';

const system = findSystem('default')!;
const HOSTILE = '#ff0000';

function mountHostilePage() {
  const style = document.createElement('style');
  style.textContent = `
    :root { --ds-color-brand-background: ${HOSTILE}; font-size: 10px; }
    body { font: 20px serif; color: ${HOSTILE}; line-height: 3; }
    test-widget { --ds-color-brand-background: ${HOSTILE}; color: ${HOSTILE};
      -webkit-text-fill-color: ${HOSTILE}; font-feature-settings: 'smcp'; font-variation-settings: 'wght' 900;
      -webkit-font-smoothing: none; text-rendering: optimizeSpeed; hyphens: auto; word-break: break-all;
      overflow-wrap: anywhere; cursor: crosshair; visibility: hidden; writing-mode: vertical-rl;
      caret-color: ${HOSTILE}; letter-spacing: 9px; text-transform: uppercase; white-space: pre; }
  `;
  document.head.append(style);
  const host = document.createElement('test-widget');
  document.body.append(host);
  const shadow = host.attachShadow({ mode: 'open' });
  return { style, host, shadow };
}

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

describe('embed theming in a real browser', () => {
  it('a host rule targeting the widget tag beats :host (why tokens are not on :host)', () => {
    const { style, host, shadow } = mountHostilePage();
    cleanup = () => (style.remove(), host.remove());
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(':host { --ds-color-brand-background: #00ff00; }');
    shadow.adoptedStyleSheets = [sheet];
    expect(getComputedStyle(host).getPropertyValue('--ds-color-brand-background').trim()).toBe(HOSTILE);
  });

  it('tokens and resets on the inner .ds-root win over every hostile host rule', () => {
    const { style, host, shadow } = mountHostilePage();
    cleanup = () => (style.remove(), host.remove());
    const root = document.createElement('div');
    root.className = EMBED_ROOT_CLASS;
    const button = document.createElement('span');
    button.style.background = 'var(--ds-color-brand-background)';
    root.append(button);
    shadow.append(root);

    applyEmbedTokens(shadow, system.tokens.dark, 'dark');

    const rgb = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return `rgb(${r}, ${g}, ${b})`;
    };
    const rootStyle = getComputedStyle(root);
    expect(getComputedStyle(button).backgroundColor).toBe(rgb(system.tokens.dark['color.brand.background']));
    expect(rootStyle.color).toBe(rgb(system.tokens.dark['color.foreground.1']));
    expect(rootStyle.fontSize).toBe(system.tokens.dark['font.size.300']);
    expect(rootStyle.lineHeight).toBe(system.tokens.dark['line-height.300']);
    expect(rootStyle.colorScheme).toBe('dark');
    // `all: initial` resets every other inherited property the host set on the tag.
    expect(rootStyle.webkitTextFillColor).toBe(rootStyle.color);
    expect(rootStyle.fontFeatureSettings).toBe('normal');
    expect(rootStyle.fontVariationSettings).toBe('normal');
    expect(rootStyle.textRendering).toBe('auto');
    expect(rootStyle.hyphens).toBe('manual');
    expect(rootStyle.wordBreak).toBe('normal');
    expect(rootStyle.overflowWrap).toBe('normal');
    expect(rootStyle.cursor).toBe('auto');
    expect(rootStyle.visibility).toBe('visible');
    expect(rootStyle.writingMode).toBe('horizontal-tb');
    expect(rootStyle.caretColor).toBe(rootStyle.color);
    expect(rootStyle.letterSpacing).toBe('normal');
    expect(rootStyle.textTransform).toBe('none');
    expect(rootStyle.whiteSpace).toBe('normal');
  });

  it('keeps direction: dir on .ds-root still applies after the reset', () => {
    const { style, host, shadow } = mountHostilePage();
    cleanup = () => (style.remove(), host.remove());
    const root = document.createElement('div');
    root.className = EMBED_ROOT_CLASS;
    root.dir = 'rtl';
    shadow.append(root);
    applyEmbedTokens(shadow, system.tokens.light, 'light');
    expect(getComputedStyle(root).direction).toBe('rtl');
  });

  it('embedTokenRule overrides validated tokens on a selector, and refuses unknown names and unsafe values', () => {
    expect(embedTokenRule('.x', {})).toBe('');
    expect(embedTokenRule('.x', { 'color.brand.background': '#0095ff' })).toBe('.x { --ds-color-brand-background: #0095ff; }');
    expect(() => embedTokenRule('.x', { 'color.brand.background': 'red; } body { color: red' })).toThrow(/unsafe value/);
    expect(() => embedTokenRule('.x', { 'brand.colour': '#0095ff' } as never)).toThrow(/not a canonical token/);
    // Applied with adoptStyles, the rule wins over the inherited token on matching elements only.
    const card = document.createElement('section');
    card.className = 'override-me';
    const other = document.createElement('section');
    document.body.append(card, other);
    adoptStyles(document, 'test-override', embedTokenRule('.override-me', { 'color.brand.background': '#0095ff' }));
    expect(getComputedStyle(card).getPropertyValue('--ds-color-brand-background').trim()).toBe('#0095ff');
    expect(getComputedStyle(other).getPropertyValue('--ds-color-brand-background').trim()).not.toBe('#0095ff');
    adoptStyles(document, 'test-override', '');
    card.remove();
    other.remove();
  });
});
