/** Test helpers: mount markup into the document, wait for Lit, clean up after each test. */
import { afterEach, beforeAll } from 'vitest';
import { commands } from '@vitest/browser/context';
import type { LitElement } from 'lit';
import { applyTokens } from '@ds/engine';
import { findSystem } from '@ds/tokens/catalog';
import type { ColorMode, DesignSystem } from '@ds/tokens';

declare module '@vitest/browser/context' {
  interface BrowserCommands {
    emulateMedia(media: { reducedMotion?: 'reduce' | 'no-preference'; colorScheme?: 'light' | 'dark' }): Promise<void>;
  }
}

const mounted: HTMLElement[] = [];

// Components drop their transitions under reduced motion, so computed styles are final values.
beforeAll(() => commands.emulateMedia({ reducedMotion: 'reduce' }));

afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

/** Mounts markup in a fresh container themed with a built-in design system (inline tokens). */
export async function mount<T extends Element = HTMLElement>(
  markup: string,
  { system = 'default', mode = 'light' as ColorMode, dir }: { system?: string; mode?: ColorMode; dir?: 'ltr' | 'rtl' } = {},
): Promise<T> {
  const container = document.createElement('div');
  applyTokens(container, systemTokens(system, mode));
  if (dir) container.dir = dir;
  container.innerHTML = markup;
  document.body.append(container);
  mounted.push(container);
  await settle(container);
  return container.firstElementChild as T;
}

/**
 * A synthetic second design system (a "tenant"): Default with a different brand, radii, text, surface and
 * status colours. Tests mount components in both systems to prove a value comes from a token, not a literal.
 */
export const altSystem: DesignSystem = (() => {
  const base = findSystem('default')!;
  const overrides: Record<ColorMode, Partial<DesignSystem['tokens'][ColorMode]>> = {
    light: {
      'color.brand.background': '#B45309',
      'color.brand.foreground': '#9A3412',
      'color.foreground.1': '#1E1B4B',
      'color.surface.card': '#FFFBEB',
      'color.stroke.2': '#C7D2FE',
      'color.status.presence': '#0E7490',
      'color.status.danger.foreground': '#9D174D',
      'color.status.danger.background': '#FCE7F3',
      'color.background.1-hover': '#EEF2FF',
      'color.foreground.on-brand': '#FFF7ED',
      'color.stroke.1': '#A5B4FC',
      'color.surface.raised': '#F5F3FF',
      'color.brand.background-gradient-end': '#7C3AED',
      'color.brand.background-gradient-mid': '#9A3412',
      'color.brand.ring': '#6D28D9',
      'color.message.own.background': '#7C2D12',
      'color.message.other.background': '#ECFEFF',
      'color.status.info.background': '#EFF6FF',
      'color.status.info.foreground': '#1E40AF',
    },
    dark: {
      'color.brand.background': '#FBBF24',
      'color.brand.foreground': '#FDBA74',
      'color.foreground.1': '#E0E7FF',
      'color.surface.card': '#1C1917',
      'color.stroke.2': '#3730A3',
      'color.status.presence': '#67E8F9',
      'color.status.danger.foreground': '#F9A8D4',
      'color.status.danger.background': '#500724',
      'color.background.1-hover': '#312E81',
      'color.foreground.on-brand': '#1C1917',
      'color.stroke.1': '#4338CA',
      'color.surface.raised': '#1E1B4B',
      'color.brand.background-gradient-end': '#C4B5FD',
      'color.brand.background-gradient-mid': '#FDBA74',
      'color.brand.ring': '#DDD6FE',
      'color.message.own.background': '#FDBA74',
      'color.message.other.background': '#083344',
      'color.status.info.background': '#172554',
      'color.status.info.foreground': '#BFDBFE',
    },
  };
  const tweak = (mode: ColorMode) => ({
    ...base.tokens[mode],
    ...overrides[mode],
    'radius.control': '2px',
    'radius.medium': '2px',
    'gradient.brand.angle': '135',
    'motion.scale.hover': '1.1',
  });
  return {
    ...base,
    manifest: { ...base.manifest, id: 'alt', label: 'Alt' },
    tokens: { light: tweak('light'), dark: tweak('dark') },
  } as DesignSystem;
})();

type TokenName = keyof DesignSystem['tokens'][ColorMode];

/**
 * Tenant check: mounts `markup` under Default and under `altSystem`, and asserts that the computed `property`
 * of the part named `partName` equals `token` in each (colours compared as `rgb()`). Returns the token's value in each system. The token must differ
 * between the two systems, so a hard-coded value cannot pass.
 */
export async function expectTokenDriven(
  markup: string,
  partName: string,
  property: string,
  token: TokenName,
  { mode = 'light' as ColorMode }: { mode?: ColorMode } = {},
): Promise<string[]> {
  const seen: string[] = [];
  for (const system of ['default', altSystem.manifest.id]) {
    const value = systemTokens(system, mode)[token];
    const host = await mount(markup, { system, mode });
    const actual = getComputedStyle(part(host, partName)).getPropertyValue(property);
    const expected = value.startsWith('#') ? rgb(value) : value;
    if (actual !== expected) throw new Error(`${system}: ${property} of part "${partName}" is "${actual}", expected ${token} = "${expected}"`);
    seen.push(value);
  }
  if (seen[0] === seen[1]) throw new Error(`${token} is the same in both systems; the check would not catch a literal`);
  return seen;
}

export function systemTokens(id: string, mode: ColorMode) {
  const system = id === altSystem.manifest.id ? altSystem : findSystem(id);
  if (!system) throw new Error(`unknown system ${id}`);
  return system.tokens[mode];
}

/** Waits until every Lit element in the subtree (including nested shadow roots) has rendered. */
export async function settle(root: ParentNode): Promise<void> {
  let seen = -1;
  for (let pass = 0; pass < 10; pass++) {
    const elements = [...deepElements(root)].filter((el): el is LitElement => 'updateComplete' in el);
    const results = await Promise.all(elements.map((el) => el.updateComplete));
    if (results.every(Boolean) && elements.length === seen) return;
    seen = elements.length;
  }
}

function* deepElements(root: ParentNode): Generator<Element> {
  for (const el of root.querySelectorAll('*')) {
    yield el;
    if (el.shadowRoot) yield* deepElements(el.shadowRoot);
  }
}

/** The focused element, following shadow roots down (`document.activeElement` stops at the outer host). */
export function deepActiveElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/** `#rrggbb` → `rgb(r, g, b)`, the computed-style form. */
export function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** The inner element with `part="<name>"` in an element's shadow root. */
export function part<T extends Element = HTMLElement>(host: Element, name: string): T {
  const el = host.shadowRoot?.querySelector<T & Element>(`[part~="${name}"]`);
  if (!el) throw new Error(`<${host.localName}> has no part "${name}"`);
  return el;
}
