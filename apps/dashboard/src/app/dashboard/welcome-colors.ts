/**
 * The welcome card's own colours (`data-welcome-colors="custom"`) against the design system's text on them: the
 * Customisation form shows each ratio live, and saving refuses colours the text cannot be read on, as the publish gate
 * refuses a design system's.
 */
import { welcomeColors, type EmbedChat } from '@ds/embed/config';
import { colorModes, contrastRatio, type ColorMode, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import presetData from '@brewflocktechnologies-ui/design-tokens/sources/welcome-color-presets.json';

/** WCAG AA for text, the minimum the contrast gate asks of `color.foreground.on-brand` on the brand colours. */
export const WELCOME_MIN_CONTRAST = 4.5;

/**
 * How far the welcome card's gradient layers (the sheens and the glass panel, `ds-welcome-card`) can tint a colour
 * towards the text where small text sits: measured at 3 to 5 %, so 6 % for a margin. Each colour is checked as the
 * text sees it through them.
 */
export const WELCOME_LAYER_TINT = 0.06;

/** `color` mixed `amount` of the way towards `towards`, both #rrggbb. */
function tint(color: string, towards: string, amount: number): string {
  const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const [from, to] = [channels(color), channels(towards)];
  return '#' + from.map((c, i) => Math.round(c + (to[i] - c) * amount).toString(16).padStart(2, '0')).join('');
}

export interface WelcomeContrast {
  mode: ColorMode;
  edge: 'top' | 'bottom';
  /** The welcome card's colour. */
  color: string;
  /** The design system's `color.foreground.on-brand` in `mode`. */
  text: string;
  /** The text's contrast on the colour as the card's layers tint it (`WELCOME_LAYER_TINT`). */
  ratio: number;
}

type Settings = Pick<EmbedChat, 'welcomeFill' | 'welcomeColors' | 'welcomeTop' | 'welcomeBottom' | 'welcomeTopDark' | 'welcomeBottomDark'>;

/** Every colour the card shows text on, in both modes (the bottom only with the gradient); empty for the system's colours. */
export function welcomeContrasts(chat: Settings, system: DesignSystem): WelcomeContrast[] {
  return colorModes.flatMap((mode) => {
    const colors = welcomeColors(chat, mode);
    const text = system.tokens[mode]['color.foreground.on-brand'];
    if (!colors || !text) return [];
    const edges = chat.welcomeFill === 'solid' ? (['top'] as const) : (['top', 'bottom'] as const);
    return edges.map((edge) => ({ mode, edge, color: colors[edge], text, ratio: contrastRatio(text, tint(colors[edge], text, WELCOME_LAYER_TINT)) }));
  });
}

/** Why the colours cannot be saved, or undefined. */
export function welcomeContrastProblem(chat: Settings, system: DesignSystem): string | undefined {
  // Never passed unchecked: a published system always has the text colour (the publish gate needs it), but say so if not.
  const untested = colorModes.filter((mode) => welcomeColors(chat, mode) && !system.tokens[mode]['color.foreground.on-brand']);
  if (untested.length) return `The welcome card's colours cannot be checked: ${system.manifest.id} has no color.foreground.on-brand in ${untested.join(' or ')}. Use the design system's colours.`;
  const failing = welcomeContrasts(chat, system).filter((c) => c.ratio < WELCOME_MIN_CONTRAST);
  if (!failing.length) return undefined;
  const list = failing.map((c) => `the ${c.mode} ${c.edge} colour ${c.color} (${c.ratio.toFixed(2)}:1)`).join(', ');
  return `The welcome card's text (${system.manifest.id}'s color.foreground.on-brand) is not readable on ${list}: each needs at least ${WELCOME_MIN_CONTRAST}:1 under the card's gradient layers. Choose other colours, or use the design system's.`;
}

interface ColorPair {
  top: string;
  bottom: string;
}

/** A one-click colour preset: a deep pair for light on-brand text, a pale pair for dark on-brand text. */
export interface WelcomePreset {
  id: string;
  label: string;
  deep: ColorPair;
  pale: ColorPair;
}

export const WELCOME_PRESETS: readonly WelcomePreset[] = presetData.presets;

/** The settings a preset gives `system`: per mode, the pair its text reads best on (the higher of the two lower ratios). */
export function presetColors(preset: WelcomePreset, system: DesignSystem): Record<'welcomeTop' | 'welcomeBottom' | 'welcomeTopDark' | 'welcomeBottomDark', string> {
  const pairFor = (mode: ColorMode): ColorPair => {
    const text = system.tokens[mode]['color.foreground.on-brand'];
    if (!text) return preset.deep;
    const worst = (pair: ColorPair) => Math.min(contrastRatio(text, pair.top), contrastRatio(text, pair.bottom));
    return worst(preset.pale) > worst(preset.deep) ? preset.pale : preset.deep;
  };
  const light = pairFor('light');
  const dark = pairFor('dark');
  return { welcomeTop: light.top, welcomeBottom: light.bottom, welcomeTopDark: dark.top, welcomeBottomDark: dark.bottom };
}
