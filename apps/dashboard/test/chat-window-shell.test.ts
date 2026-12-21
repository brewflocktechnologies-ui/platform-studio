/**
 * The Studio's chat widget preview draws the open window with the embed's own frame and shell
 * (globals.css `chat-window`, `chat-window-large`, `chat-replies`), so it looks as on a site. The
 * embed keeps them in the loader (`.dock > .panel` in widget.ts) and the panel page (panel.css):
 * this keeps the copies equal.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The workspace package's sources (its exports point at them; `./config` is src/config.ts).
const embedSrc = dirname(createRequire(import.meta.url).resolve('@ds/embed/config'));
const read = (file: string) => readFileSync(file, 'utf8');
const widget = read(join(embedSrc, 'widget.ts'));
const panel = read(join(embedSrc, 'panel', 'panel.css'));
const globals = read(join(__dirname, '..', 'src', 'app', 'globals.css'));

/** The declarations of the first rule whose selector is `selector` (nested rules left out). */
function rule(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  let depth = 0;
  let body = '';
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}' && --depth === 0) break;
    else if (depth === 1) body += css[i];
  }
  return Object.fromEntries([...body.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const pick = (declarations: Record<string, string>, names: string[]) => Object.fromEntries(names.map((n) => [n, declarations[n]]));

describe('the preview window is the embed’s', () => {
  it('the frame: size, border, radius, shadow and background', () => {
    const names = ['inline-size', 'block-size', 'border-radius', 'box-shadow', 'background-color'];
    const embed = rule(widget, '.dock > .panel');
    const studio = rule(globals, '@utility chat-window');
    expect(names.every((n) => embed[n])).toBe(true);
    expect(pick(studio, names)).toEqual(pick(embed, names));
    // App utilities take token-only longhands (conformance): the same border as the embed's shorthand.
    expect([studio['border-width'], studio['border-style'], studio['border-color']].join(' ')).toBe(embed.border);
    // The embed's frame is an iframe in a shadow root reset to the initial values: its border lies outside its size.
    expect(embed['box-sizing']).toBeUndefined();
    expect(studio['box-sizing']).toBe('content-box');
  });

  it('expanded: the wider frame', () => {
    expect(rule(globals, '@utility chat-window-large')['inline-size']).toBe(rule(widget, ".dock > .panel[data-size='large']")['inline-size']);
  });

  it('the shell inside the frame draws no border or shadow of its own', () => {
    expect(rule(globals, '& > ds-chat-panel::part(panel)')).toEqual(rule(panel, '.panel > ds-chat-panel::part(panel)'));
  });

  it('the suggested replies', () => {
    expect(rule(globals, '@utility chat-replies')).toEqual(rule(panel, '.replies'));
  });

  it('the margin around the dock', () => {
    expect(rule(widget, '.dock').inset).toBe('var(--ds-spacing-xxl)');
    expect(rule(widget, '.dock[data-compact]').inset).toBe('var(--ds-spacing-m)');
    const preview = read(join(__dirname, '..', 'src', 'app', 'tenant-ds', 'chat-widget-preview.tsx'));
    // Regular, and on a phone (compact): smaller, none while the window fills the screen.
    expect(preview).toContain("compact ? (visit.open ? 'inset-0' : 'inset-m') : 'inset-xxl'");
  });

  it('on a phone the window fills the screen with no frame of its own, as the embed', () => {
    const panel = rule(widget, '.dock[data-compact] > .panel');
    expect(panel).toMatchObject({ inset: '0', 'border-style': 'none', 'border-radius': '0', 'box-shadow': 'none' });
    expect(rule(globals, '@utility chat-window-compact')).toMatchObject({ 'border-style': 'none', 'border-radius': '0', 'box-shadow': 'none' });
    // The preview's phone is narrower than the embed's compact breakpoint, so it shows the phone layout.
    expect(rule(globals, '@utility chat-phone')['inline-size']).toBe('calc(var(--ds-spacing-xxxl) * 12)');
    const measure = rule(widget, '.measure')['inline-size'];
    expect(measure).toBe('calc(var(--ds-spacing-xxxl) * 12 + var(--ds-spacing-xxl) * 2)');
  });
});
