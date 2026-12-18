/**
 * The `ds-icon` registry: 24×24 glyphs, either stroked (2 units, round caps and
 * joins) or filled, painted with `currentColor` and sized by `font-size`, so the
 * surrounding text colour and size (both tokens) decide how they look.
 * Shapes adapted from Lucide (ISC licence).
 */
import { svg, type SVGTemplateResult } from 'lit';

interface Glyph {
  /** `stroke` glyphs draw with `currentColor` lines; `fill` glyphs are solid. */
  paint: 'stroke' | 'fill';
  body: SVGTemplateResult;
  /** Points along the inline axis (send, forward): mirrored in right-to-left text. */
  directional?: boolean;
}

const stroke = (body: SVGTemplateResult, directional = false): Glyph => ({ paint: 'stroke', body, directional });
const fill = (body: SVGTemplateResult, directional = false): Glyph => ({ paint: 'fill', body, directional });

const glyphs = {
  'alert-circle': stroke(svg`<circle cx="12" cy="12" r="9"></circle><path d="M12 8v4M12 16h.01"></path>`),
  'arrow-up': stroke(svg`<path d="M12 19V5M5 12l7-7 7 7"></path>`),
  bell: stroke(svg`<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>`),
  camera: stroke(svg`<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"></path><circle cx="12" cy="12" r="3"></circle>`),
  'chat-lines': stroke(svg`<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM7 8h10M7 12h6"></path>`),
  check: stroke(svg`<path d="M20 6 9 17l-5-5"></path>`),
  'chevron-down': stroke(svg`<path d="m6 9 6 6 6-6"></path>`),
  close: stroke(svg`<path d="M18 6 6 18M6 6l12 12"></path>`),
  'double-check': stroke(svg`<path d="M17 6l-8.5 8.5L5 11M22 6l-8.5 8.5-1-1"></path>`),
  download: stroke(svg`<path d="M12 3v12m0 0-4-4m4 4 4-4M4 21h16"></path>`),
  gift: stroke(svg`<path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"></path>`),
  heart: fill(svg`<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"></path>`),
  'help-circle': stroke(svg`<circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"></path>`),
  image: stroke(svg`<rect x="3" y="5" width="18" height="14" rx="2"></rect><circle cx="8.5" cy="10" r="1.5"></circle><path d="m21 15-4.5-4.5L9 18"></path>`),
  info: stroke(svg`<circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4M12 8h.01"></path>`),
  maximize: stroke(svg`<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path>`),
  'message-circle': stroke(svg`<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"></path>`),
  'message-square': stroke(svg`<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>`),
  minimize: stroke(svg`<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7"></path>`),
  'more-horizontal': fill(svg`<circle cx="5" cy="12" r="1.8"></circle><circle cx="12" cy="12" r="1.8"></circle><circle cx="19" cy="12" r="1.8"></circle>`),
  paperclip: stroke(svg`<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>`),
  phone: stroke(svg`<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>`),
  plus: stroke(svg`<path d="M12 5v14M5 12h14"></path>`),
  power: stroke(svg`<path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10"></path>`),
  rotate: stroke(svg`<path d="M21 2v6h-6M21 13a9 9 0 1 1-3-7.7L21 8"></path>`),
  send: fill(svg`<path d="M2.5 21V14l9-2-9-2V3l19.5 9z"></path>`, true),
  smile: stroke(svg`<circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"></path>`),
  sparkles: stroke(svg`<path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3zM5 3v4M3 5h4M19 17v4M17 19h4"></path>`),
  star: fill(svg`<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"></path>`),
  video: stroke(svg`<path d="m23 7-7 5 7 5z"></path><rect x="1" y="5" width="15" height="14" rx="3"></rect>`),
  volume: stroke(svg`<path d="M11 5 6 9H3v6h3l5 4zM16 9a4 4 0 0 1 0 6"></path>`),
} as const satisfies Record<string, Glyph>;

export type IconName = keyof typeof glyphs;

/** Every icon `ds-icon` can draw, in alphabetical order. */
export const iconNames = Object.keys(glyphs) as IconName[];

export const isIconName = (name: string): name is IconName => Object.hasOwn(glyphs, name);

/**
 * `name` if the registry has it, else `fallback`: a component given a name the registry does not have (a saved
 * setting from an older release, a hand-written attribute) draws what it draws by default, never an empty icon.
 */
export const registryIconOr = <F extends IconName | ''>(name: string, fallback: F): IconName | F => (isIconName(name) ? name : fallback);

/** The glyph for `name`, or undefined for an unknown name. */
export function iconGlyph(name: string): Glyph | undefined {
  return isIconName(name) ? glyphs[name] : undefined;
}
