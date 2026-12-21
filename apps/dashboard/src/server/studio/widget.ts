/**
 * The tenant's chat widget settings (the Customisation page, /chat-widget-customisation): the trigger and corner, the
 * launcher, its hint, the chat bar, the unread badge, the greeting and the chat window, as `@ds/embed` reads them from the loader's `data-*`
 * attributes. They reach the widget only through the snippet, so the Studio validates them
 * with the loader's own readers and writes them back as `data-*` attributes.
 */
import {
  BADGE_DEFAULTS,
  CHAT_DEFAULTS,
  CHATBAR_DEFAULTS,
  embedAttributes,
  GREET_DEFAULTS,
  HINT_DEFAULTS,
  LAUNCHER_DEFAULTS,
  LAYOUT_DEFAULTS,
  readWidget,
  readWidgetLeniently,
  type EmbedWidget,
} from '@ds/embed/config';

/** The settings a tenant that never saved any gets: no hint, no greeting, the default trigger, launcher, chat bar, badge and chat window. */
export const defaultWidget = (): EmbedWidget => ({
  layout: { ...LAYOUT_DEFAULTS },
  launcher: { ...LAUNCHER_DEFAULTS },
  chatbar: { ...CHATBAR_DEFAULTS },
  badge: { ...BADGE_DEFAULTS },
  chat: { ...CHAT_DEFAULTS },
});

const prefixed = (prefix: string, key: string) => (prefix ? `${prefix}${key[0]!.toUpperCase()}${key.slice(1)}` : key);

/** The groups whose every setting is a `<prefix><Key>` dataset name (the layout's have no prefix). */
const groups: readonly (readonly [string, Readonly<Record<string, unknown>>])[] = [
  ['', LAYOUT_DEFAULTS],
  ['hint', HINT_DEFAULTS],
  ['launcher', LAUNCHER_DEFAULTS],
  ['chatbar', CHATBAR_DEFAULTS],
  ['badge', BADGE_DEFAULTS],
];

/** The form fields of the Customisation page: the loader's dataset names (`hintTone` is `data-hint-tone`). */
export const WIDGET_FIELDS: readonly string[] = [
  'hint',
  ...groups.flatMap(([prefix, defaults]) => Object.keys(defaults).map((k) => prefixed(prefix, k))),
  'greetHeading',
  'greet',
  ...Object.keys(GREET_DEFAULTS).map((k) => prefixed('greet', k)),
  'greetImage',
  ...Object.keys(CHAT_DEFAULTS),
];

/** The flags among them: a checkbox submits nothing when off, so the form sends `false` explicitly. */
/** The settings that hold image or link addresses (`welcomeTeamPhotos` is a `|`-separated list of them). */
export const WIDGET_URL_FIELDS: readonly string[] = ['launcherImage', 'chatbarImage', 'greetImage', 'welcomeLogo', 'welcomeTeamPhotos', 'poweredByLink'];

export const WIDGET_FLAGS: readonly string[] = [
  ...groups.flatMap(([prefix, defaults]) => Object.entries(defaults).filter(([, v]) => typeof v === 'boolean').map(([k]) => prefixed(prefix, k))),
  ...Object.entries(GREET_DEFAULTS).filter(([, v]) => typeof v === 'boolean').map(([k]) => prefixed('greet', k)),
  ...Object.entries(CHAT_DEFAULTS).filter(([, v]) => typeof v === 'boolean').map(([k]) => k),
];

/**
 * The stored settings as the readers see them again. A value the readers now refuse (stored before a release narrowed
 * it, or edited by hand) is dropped alone, at its default, and named in `dropped` (its `data-…` attribute), so the
 * page can say so; every other saved setting is kept. A file that cannot be read at all is the defaults: a stale or
 * hand-edited file never breaks the Studio.
 */
export function readStoredWidget(widget: EmbedWidget | undefined): { widget: EmbedWidget; dropped: string[] } {
  if (!widget) return { widget: defaultWidget(), dropped: [] };
  try {
    const read = readWidgetLeniently(Object.fromEntries(embedAttributes(widget).map(([name, value]) => [datasetKey(name), value])));
    return { widget: read.widget, dropped: read.dropped.map((d) => d.attribute) };
  } catch {
    return { widget: defaultWidget(), dropped: [] };
  }
}

/** The stored settings as the readers see them again (see `readStoredWidget`). */
export const storedWidget = (widget: EmbedWidget | undefined): EmbedWidget => readStoredWidget(widget).widget;

/** `data-agent-name` → `agentName`. */
export const datasetKey = (attribute: string) => attribute.replace(/^data-/, '').replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** The form's values for `widget`, by dataset name (what `readWidget` reads back to the same settings). */
export function widgetValues(widget: EmbedWidget): Record<string, string> {
  const values: Record<string, string> = {};
  const { layout, hint, launcher, chatbar, badge, greeting, chat } = widget;
  for (const [key, value] of Object.entries({ ...LAYOUT_DEFAULTS, ...layout })) values[key] = String(value);
  for (const [key, value] of Object.entries({ ...LAUNCHER_DEFAULTS, ...launcher })) values[prefixed('launcher', key)] = String(value);
  for (const [key, value] of Object.entries({ ...CHATBAR_DEFAULTS, ...chatbar })) values[prefixed('chatbar', key)] = String(value);
  for (const [key, value] of Object.entries({ ...BADGE_DEFAULTS, ...badge })) values[prefixed('badge', key)] = String(value);
  for (const [key, value] of Object.entries({ ...HINT_DEFAULTS, ...hint })) values[key === 'text' ? 'hint' : prefixed('hint', key)] = String(value);
  if (!hint) values.hint = '';
  for (const [key, value] of Object.entries({ ...GREET_DEFAULTS, heading: '', text: '', image: '', ...greeting })) {
    values[key === 'text' ? 'greet' : prefixed('greet', key)] = String(value);
  }
  // Defaults first: settings stored before a chat setting existed show its default.
  for (const [key, value] of Object.entries({ ...CHAT_DEFAULTS, ...chat })) values[key] = String(value);
  return values;
}

/** `&`, `"`, `<` and `>` escaped: a value can never end the attribute or open a tag. */
/**
 * What each form field reads as when it is left empty, by dataset name: a copy field, an icon or a number takes its
 * default (the form shows it as the placeholder), a list, the hint or the greeting stays empty. A field that cannot be
 * empty (a choice, a flag) is absent.
 */
export function emptyFieldValues(): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of WIDGET_FIELDS) {
    try {
      values[key] = widgetValues(readWidget({ [key]: '' }))[key] ?? '';
    } catch {
      // Empty is not a value of this field.
    }
  }
  return values;
}

export const escapeAttribute = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/**
 * The only thing a site pastes: the loader tag for `system`. The chat widget's look is the Studio's saved settings, which the
 * loader fetches at runtime (`/api/embed/config`), so a change reaches the live chat without a new paste.
 */
export function widgetSnippet(origin: string, system: string): string {
  return `<script src="${origin}/embed/v1/loader.js" data-system="${escapeAttribute(system)}" async></script>`;
}
