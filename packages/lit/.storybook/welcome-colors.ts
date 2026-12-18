/**
 * Story-only preview of the welcome card's colours, as the Customisation page sets them
 * (`data-welcome-colors`, `data-welcome-top` / `-bottom` / `-top-dark` / `-bottom-dark`):
 * the design system's brand colours, or custom ones that override the brand tokens on the welcome
 * card only, per mode. The fallbacks are the embed's (`welcomeColors` in `@ds/embed/config`, which
 * `@ds/lit` cannot import): an empty bottom is its mode's top; without a dark top, dark uses the
 * light colours (and the dark bottom, when set). Written through the engine's validated
 * `adoptStyles`, on `.story-welcome-colors` under the story's `data-ds-mode`.
 */
import type { InputType } from 'storybook/internal/types';
import { adoptStyles, embedTokenRule } from '@ds/engine/embed';
import { contrastRatio, type CanonicalTokenMap, type ColorMode } from '@ds/tokens';
import presetData from '@ds/tokens/sources/welcome-color-presets.json';

interface ColorPair {
  top: string;
  bottom: string;
}

/** The Customisation page's one-click presets (shared data): a deep pair for light on-brand text, a pale one for dark. */
const PRESETS: readonly { id: string; label: string; deep: ColorPair; pale: ColorPair }[] = presetData.presets;

export interface WelcomeColorArgs {
  /** A preset id: its colours replace the custom ones below (empty: none). */
  welcomePreset?: string;
  welcomeColors: 'system' | 'custom';
  welcomeTop?: string;
  welcomeBottom?: string;
  welcomeTopDark?: string;
  welcomeBottomDark?: string;
}

/** Put this class on the welcome card the controls preview. */
export const WELCOME_COLORS_CLASS = 'story-welcome-colors';

/** The six controls (a preset, the source and four colours), in `table` (a Controls category, plus any `if` for the source control). */
export function welcomeColorArgTypes(extra: Pick<InputType, 'table' | 'if'>): Record<keyof WelcomeColorArgs, InputType> {
  const custom = { ...extra, if: { arg: 'welcomeColors', eq: 'custom' } };
  return {
    welcomePreset: {
      name: 'Colour preset',
      control: { type: 'select', labels: { '': 'None', ...Object.fromEntries(PRESETS.map((p) => [p.id, p.label])) } },
      options: ['', ...PRESETS.map((p) => p.id)],
      description:
        'One click, as on the Customisation page: the preset’s pair the design system’s on-brand text reads best on in this mode (deep for light text, pale for dark). Replaces Colours and the colours below. None: they apply.',
      ...extra,
    },
    welcomeColors: {
      name: 'Colours',
      control: 'inline-radio',
      options: ['system', 'custom'],
      description: 'system: the design system’s brand colours. custom: the colours below, on the welcome card only (`data-welcome-colors`).',
      ...extra,
    },
    welcomeTop: { name: 'Top colour (light)', control: 'color', description: 'The gradient’s top, the solid fill and the start button (`data-welcome-top`). Empty: the design system’s.', ...custom },
    welcomeBottom: { name: 'Bottom colour (light)', control: 'color', description: 'The gradient’s bottom (`data-welcome-bottom`). Empty: the top colour.', ...custom },
    welcomeTopDark: { name: 'Top colour (dark)', control: 'color', description: '`data-welcome-top-dark`. Empty: the light colours.', ...custom },
    welcomeBottomDark: { name: 'Bottom colour (dark)', control: 'color', description: '`data-welcome-bottom-dark`. Empty: the dark top (or the light bottom, without a dark top).', ...custom },
  };
}

/** The welcome card's colours in `mode`, as the embed resolves them; undefined: the design system's. */
function colorsIn(args: WelcomeColorArgs, mode: ColorMode): { top: string; bottom: string } | undefined {
  if (args.welcomeColors !== 'custom' || !args.welcomeTop) return undefined;
  const light = { top: args.welcomeTop, bottom: args.welcomeBottom || args.welcomeTop };
  if (mode === 'light') return light;
  if (!args.welcomeTopDark) return { top: light.top, bottom: args.welcomeBottomDark || light.bottom };
  return { top: args.welcomeTopDark, bottom: args.welcomeBottomDark || args.welcomeTopDark };
}

/** The preset's pair for the on-brand text the story renders in its current mode, read once the story is on the page. */
function presetPair(id: string): { mode: ColorMode; colors: ColorPair } | undefined {
  const preset = PRESETS.find((p) => p.id === id);
  const story = document.querySelector<HTMLElement>('.ds-story[data-ds-mode]') ?? document.querySelector<HTMLElement>('[data-ds-mode]');
  if (!preset || !story) return undefined;
  const mode: ColorMode = story.dataset.dsMode === 'dark' ? 'dark' : 'light';
  const text = getComputedStyle(story).getPropertyValue('--ds-color-foreground-on-brand').trim();
  if (!/^#[0-9a-f]{6}$/i.test(text)) return { mode, colors: preset.deep };
  const worst = (pair: ColorPair) => Math.min(contrastRatio(text, pair.top), contrastRatio(text, pair.bottom));
  return { mode, colors: worst(preset.pale) > worst(preset.deep) ? preset.pale : preset.deep };
}

/** Writes the controls' colours (or the preset's) as the welcome card's brand tokens, one rule per mode (none for the system's). */
export function previewWelcomeColors(args: WelcomeColorArgs): void {
  if (args.welcomePreset) {
    // The story's mode and text colour are on the page only after it renders.
    requestAnimationFrame(() => {
      const picked = presetPair(args.welcomePreset!);
      const tokens = picked && tokensOf(picked.colors);
      adoptStyles(document, WELCOME_COLORS_CLASS, tokens ? embedTokenRule(`[data-ds-mode='${picked.mode}'] .${WELCOME_COLORS_CLASS}`, tokens) : '');
    });
    return;
  }
  const rules = (['light', 'dark'] as const).map((mode) => {
    const colors = colorsIn(args, mode);
    if (!colors) return '';
    try {
      return embedTokenRule(`[data-ds-mode='${mode}'] .${WELCOME_COLORS_CLASS}`, tokensOf(colors));
    } catch {
      // A value a CSS declaration cannot hold safely: show the system's own colours.
      return '';
    }
  });
  adoptStyles(document, WELCOME_COLORS_CLASS, rules.join('\n'));
}

/** The welcome card's brand tokens for a top and bottom colour (the start button takes the top). */
function tokensOf(colors: ColorPair): Partial<CanonicalTokenMap> {
  return {
    'color.brand.background': colors.top,
    'color.brand.background-hover': colors.top,
    'color.brand.background-pressed': colors.top,
    'color.brand.background-gradient-end': colors.bottom,
  };
}
