/**
 * The Customisation form's fields: every setting the embed reads (`WIDGET_FIELDS`), by its dataset name, with its
 * label, kind, limits and hint. The catalogue (`chat-widget-catalog.ts`) places each one; the form draws them.
 */
import {
  BADGE_CHOICES,
  CHAT_CHOICES,
  CHAT_LABEL_MAX_LENGTH,
  CHAT_MAX_MESSAGE_LENGTH,
  CHAT_REPLIES_MAX,
  CHAT_TEAM_MAX,
  CHATBAR_CHOICES,
  CHAT_NAME_MAX_LENGTH,
  CHAT_TEXT_MAX_LENGTH,
  GREET_CHOICES,
  GREET_HEADING_MAX_LENGTH,
  GREET_PLACEHOLDER_MAX_LENGTH,
  GREET_TEXT_MAX_LENGTH,
  HINT_CHOICES,
  HINT_MAX_LENGTH,
  ICON_NAMES,
  iconSettingKey,
  LAUNCHER_CHOICES,
  LAYOUT_CHOICES,
} from '@ds/embed/config';

export type FieldSpec =
  | { key: string; label: string; kind: 'text'; max: number; hint?: string; placeholder?: string; url?: boolean }
  | { key: string; label: string; kind: 'choice'; options: readonly string[]; hint?: string }
  | { key: string; label: string; kind: 'flag'; hint?: string }
  | { key: string; label: string; kind: 'seconds'; hint?: string }
  | { key: string; label: string; kind: 'count'; max: number; hint?: string }
  | { key: string; label: string; kind: 'color'; hint?: string };

const text = (key: string, label: string, max: number, extra: { hint?: string; placeholder?: string; url?: boolean } = {}): FieldSpec => ({ key, label, kind: 'text', max, ...extra });
/** The longest URL a field takes. */
const URL_MAX = 2048;
/** An image's address: https only (http only on localhost). */
const image = (key: string, label: string, hint: string): FieldSpec => text(key, label, URL_MAX, { hint: `${hint} An https address (http only on localhost).`, placeholder: 'https://', url: true });
/** A feature of the chat backend: saved now, shown on the site once the backend is connected. */
const backend = (key: string, label: string): FieldSpec => flag(key, label, 'Needs the chat backend: saved in the snippet now, shown on your site once the backend is connected. The preview shows it already.');
const choice = (key: string, label: string, options: readonly string[], hint?: string): FieldSpec => ({ key, label, kind: 'choice', options, ...(hint ? { hint } : {}) });
const flag = (key: string, label: string, hint?: string): FieldSpec => ({ key, label, kind: 'flag', ...(hint ? { hint } : {}) });
const seconds = (key: string, label: string, hint?: string): FieldSpec => ({ key, label, kind: 'seconds', ...(hint ? { hint } : {}) });
const count = (key: string, label: string, max: number, hint?: string): FieldSpec => ({ key, label, kind: 'count', max, ...(hint ? { hint } : {}) });
const color = (key: string, label: string, hint: string): FieldSpec => ({ key, label, kind: 'color', hint });

/** Where each icon is drawn, for the Icons section (the field's hint and the catalogue's labels). */
export const ICON_USES: Readonly<Record<(typeof ICON_NAMES)[number], string>> = {
  'alert-circle': 'Reserved for error notices',
  'arrow-up': 'The send button when "Send icon" is arrow-up',
  bell: 'Not drawn by default; available for the launcher, bar and greeting icons',
  camera: 'Not drawn by default; available for the other icon settings',
  chat: 'The launcher and the chat bar when no launcher or bar icon is set',
  'chat-lines': 'Not drawn by default; available for the other icon settings',
  check: 'A sent message’s tick, and the sent-state badge',
  'chevron-down': 'The chat bar’s tab chevron, the select arrow and the launcher’s "chevron-down" open icon',
  close: 'Every close button: the chat window, the greeting, the welcome card, the consent note and dialogs',
  'double-check': 'A delivered or read message’s ticks',
  download: 'The "Download transcript" menu item',
  gift: 'Not drawn by default; available for the other icon settings',
  heart: 'Not drawn by default; available for the other icon settings',
  'help-circle': 'Not drawn by default; available for the launcher, bar and greeting icons',
  image: 'The "Send an image" menu item',
  info: 'The consent note',
  maximize: 'The chat window’s expand button',
  'message-circle': 'Not drawn by default; available for the launcher, bar and greeting icons',
  'message-square': 'The chat status badge',
  minimize: 'The chat window’s collapse button',
  'more-horizontal': 'The chat options menu button',
  paperclip: 'The attach button of the composer',
  phone: 'The voice call button',
  plus: 'Not drawn by default; available for the other icon settings',
  power: 'The "End chat" menu item',
  rotate: 'The image cropper’s rotate button',
  send: 'Every send button, and the welcome card’s start button and the bar’s call to action',
  smile: 'The emoji button of the composer',
  sparkles: 'The greeting’s default icon',
  star: 'Not drawn by default; available for the other icon settings',
  video: 'The video call button',
  volume: 'Not drawn by default; available for the other icon settings',
};
const iconTitle = (name: string): string => name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** An icon replaced everywhere it is drawn: a registry icon name or an https image address. */
const iconSetting = (name: (typeof ICON_NAMES)[number]): FieldSpec =>
  text(iconSettingKey(name), `${iconTitle(name)} icon`, URL_MAX, {
    hint: `${ICON_USES[name]}. A registry icon name (e.g. star) or an image address (https; http only on localhost); empty: the built-in icon.`,
    placeholder: name,
  });

/** Every setting the embed reads, by its dataset name; the catalogue places each one once. */
export const widgetFieldSpecs: Readonly<Record<string, FieldSpec>> = Object.fromEntries(
  [
    // Chat window
    text('brand', 'Brand', CHAT_NAME_MAX_LENGTH, { hint: 'The header and the panel name; the launcher reads "Chat with …".', placeholder: 'Chat' }),
    text('agentName', 'Agent name', CHAT_NAME_MAX_LENGTH, { placeholder: 'Support' }),
    choice('presence', 'Agent status', CHAT_CHOICES.presence, 'A status dot and text in the header; none hides them.'),
    flag('expandable', 'Can be expanded'),
    flag('welcome', 'Show the welcome screen', 'Off: opening the chat goes straight to the conversation.'),
    text('welcomeHeading', 'Heading', GREET_HEADING_MAX_LENGTH, { hint: 'Empty: "Hi <first name> 👋", or "Hi there 👋".' }),
    text('welcomeDescription', 'Description', CHAT_TEXT_MAX_LENGTH),
    text('welcomeStartHeading', 'Start card heading', GREET_PLACEHOLDER_MAX_LENGTH),
    text('welcomeStartLabel', 'Start button', CHAT_NAME_MAX_LENGTH),
    text('welcomeStartIcon', 'Start button icon', GREET_HEADING_MAX_LENGTH, { hint: 'A registry icon name, e.g. send.' }),
    text('welcomeReplyTime', 'Reply time', GREET_PLACEHOLDER_MAX_LENGTH, { placeholder: 'Typically replies in a few minutes' }),
    text('welcomeIcon', 'Logo icon', GREET_HEADING_MAX_LENGTH, { hint: 'A registry icon name, e.g. sparkles; empty for none.' }),
    image('welcomeLogo', 'Logo image', 'Your logo in the logo’s place, instead of the icon; empty for the icon.'),
    text('welcomeTeam', 'Team names', CHAT_TEAM_MAX * (CHAT_NAME_MAX_LENGTH + 1), { hint: `Up to ${CHAT_TEAM_MAX} names separated by |, shown as avatars; empty for none.`, placeholder: 'Sarah Chen | Omar Haddad' }),
    text('welcomeTeamPhotos', 'Team photos', CHAT_TEAM_MAX * (URL_MAX + 1), { hint: 'Their photos, in the same order, separated by |; an avatar without one shows initials. https addresses.', placeholder: 'https://…/sarah.jpg | https://…/omar.jpg', url: true }),
    choice('welcomeLayout', 'Layout', CHAT_CHOICES.welcomeLayout, 'card, plain (the old normal) or boxed (the old glassy: the text and the start button on a glass panel over the gradient).'),
    choice('welcomeAlign', 'Alignment', CHAT_CHOICES.welcomeAlign),
    choice('welcomeFill', 'Background', CHAT_CHOICES.welcomeFill, 'gradient: the layered brand gradient. solid: one plain colour.'),
    choice('welcomeColors', 'Colours', CHAT_CHOICES.welcomeColors, 'system: the design system’s brand colours. custom: your own colours below, on the welcome card only, in light and dark mode.'),
    color('welcomeTop', 'Top colour (light mode)', 'The gradient’s top, the plain background and the start button. #rrggbb.'),
    color('welcomeBottom', 'Bottom colour (light mode)', 'The gradient’s bottom; empty: the top colour. Not used by the solid background.'),
    color('welcomeTopDark', 'Top colour (dark mode)', 'Empty: the light mode colours.'),
    color('welcomeBottomDark', 'Bottom colour (dark mode)', 'Empty: the dark top colour (or the light bottom, without a dark top).'),
    choice('welcomeHeadingSize', 'Heading size', CHAT_CHOICES.welcomeHeadingSize),
    flag('windowFlat', 'No shadow on the chat window', 'The chat window’s frame and the welcome card have no shadow. Menus and popups inside keep theirs.'),
    flag('welcomeClamp', 'Limit lines', 'The heading at most three lines and the description at most two, ending in ….'),
    text('consent', 'Consent note', CHAT_TEXT_MAX_LENGTH, { hint: 'Shown above the conversation until dismissed; empty for none.' }),
    text('quickReplies', 'Quick replies', CHAT_REPLIES_MAX * (CHAT_LABEL_MAX_LENGTH + 1), { hint: `Up to ${CHAT_REPLIES_MAX} suggested answers under the agent’s first message, separated by |; empty for none.`, placeholder: 'Track my order | Talk to a person' }),
    backend('typingIndicator', 'Typing indicator'),
    backend('deliveryTicks', 'Delivery ticks'),
    backend('voiceCall', 'Voice call'),
    backend('videoCall', 'Video call'),
    backend('prechat', 'Pre-chat form'),
    backend('postchat', 'Post-chat feedback form'),
    text('placeholder', 'Composer placeholder', GREET_PLACEHOLDER_MAX_LENGTH),
    flag('attachments', 'Attachments'),
    flag('emoji', 'Emoji picker'),
    choice('sendIcon', 'Send icon', CHAT_CHOICES.sendIcon),
    count('maxLength', 'Maximum message length', CHAT_MAX_MESSAGE_LENGTH, `Characters, up to ${CHAT_MAX_MESSAGE_LENGTH}; 0: no limit.`),
    flag('transcript', 'Download transcript (chat options menu)'),
    flag('endChat', 'End chat (confirmed in a dialog)'),
    text('endChatMessage', 'End chat question', CHAT_TEXT_MAX_LENGTH),
    text('endChatConfirmLabel', 'Confirm button', CHAT_LABEL_MAX_LENGTH),
    text('endChatCancelLabel', 'Cancel button', CHAT_LABEL_MAX_LENGTH),
    text('poweredBy', 'Powered by', CHAT_NAME_MAX_LENGTH, { hint: 'Empty for no footer.' }),
    text('poweredByLink', 'Powered by link', URL_MAX, { hint: 'https only (http only on localhost); opens in a new tab.', placeholder: 'https://example.com', url: true }),
    // Icons, everywhere they are drawn
    ...ICON_NAMES.map(iconSetting),
    // Trigger and corner
    choice('trigger', 'Trigger', LAYOUT_CHOICES.trigger, 'launcher: the round button. chatbar: a bar at the bottom of the page. chatcard: a card with a heading and a call to action, which becomes the bar once the chat has been opened and closed (no greeting with the card).'),
    choice('corner', 'Corner', LAYOUT_CHOICES.corner, 'end and start follow the text direction (end is the right in left-to-right pages); the top corners open the chat below the trigger.'),
    // Chat bar and card
    text('chatbarText', 'Bar text / card heading', GREET_PLACEHOLDER_MAX_LENGTH, { placeholder: 'Questions? Chat with us' }),
    text('chatbarCardText', 'Card text', CHAT_TEXT_MAX_LENGTH, { hint: 'The card’s supporting line; empty for none.' }),
    text('chatbarCta', 'Card call to action', CHAT_LABEL_MAX_LENGTH, { placeholder: 'Chat now' }),
    text('chatbarIcon', 'Icon', GREET_HEADING_MAX_LENGTH, { hint: 'A registry icon name, e.g. sparkles; empty: the bar’s chat bubble and no card icon.' }),
    choice('chatbarSize', 'Size', CHATBAR_CHOICES.size),
    choice('chatbarShape', 'Bar shape', CHATBAR_CHOICES.shape, 'tab: docked, top corners rounded, a chevron. pill: fully rounded, the icon at the end.'),
    choice('chatbarTone', 'Card colours', CHATBAR_CHOICES.tone, 'surface: the card colours with a brand button; brand: a brand card.'),
    choice('chatbarAlign', 'Card alignment', CHATBAR_CHOICES.align),
    choice('chatbarFill', 'Fill', CHATBAR_CHOICES.fill, 'gradient: the brand gradient behind the bar, and behind the card in brand colours.'),
    flag('chatbarFlat', 'No shadow'),
    flag('chatbarHideOnOpen', 'Hide while the chat is open', 'The chat window’s close button and Escape close it.'),
    flag('chatbarTruncate', 'Bar text on one line', 'Ends in … when the bar is too narrow.'),
    flag('chatbarHoverZoom', 'Zoom on hover', 'Grows slightly on hover; never under reduced motion.'),
    choice('chatbarAttention', 'Icon motion', CHATBAR_CHOICES.attention, 'Moves the icon of the card or bar while the chat is closed: three plays, paused on hover or focus; never under reduced motion. Timing: motion.duration.attention.'),
    image('chatbarImage', 'Icon image', 'Your logo or SVG in the icon’s place; empty for the icon.'),
    // Unread badge (the launcher, the bar and the card)
    choice('badgePlacement', 'Badge corner', BADGE_CHOICES.placement, 'Where the unread count shows on the launcher, the bar or the card. The count comes with the chat backend.'),
    choice('badgeTone', 'Badge tone', BADGE_CHOICES.tone),
    flag('badgePulse', 'Badge pulse', 'Pulses three times when the count appears; never under reduced motion.'),
    // Launcher
    text('launcherIcon', 'Launcher icon', GREET_HEADING_MAX_LENGTH, { hint: 'A registry icon name, e.g. help-circle; empty: the built-in chat bubble.' }),
    image('launcherImage', 'Launcher image', 'Your logo, photo or SVG in the icon’s place while closed; empty for the icon.'),
    flag('launcherIconFill', 'Image fills the launcher', 'The image covers the whole button, clipped to its shape.'),
    choice('launcherOpenIcon', 'Icon while open', LAUNCHER_CHOICES.openIcon),
    choice('launcherSize', 'Launcher size', LAUNCHER_CHOICES.size),
    choice('launcherShape', 'Launcher shape', LAUNCHER_CHOICES.shape, 'circle, rounded or square corners (the corner sizes are radius tokens).'),
    choice('launcherRing', 'Outline ring', LAUNCHER_CHOICES.ring, 'An outline in color.brand.ring: always, only on hover, or none.'),
    flag('launcherHideOnOpen', 'Hide the launcher while the chat is open', 'The chat window’s close button and Escape close it.'),
    flag('launcherFlat', 'No shadow', 'No shadow under the launcher. A hint with the high elevation loses its shadow too.'),
    flag('launcherHoverDots', 'Loading dots on hover', 'Three moving dots replace the icon while the pointer is over the launcher.'),
    choice('launcherAttention', 'Attention motion', LAUNCHER_CHOICES.attention, 'Plays three times after load; never under reduced motion. Timing: motion.duration.attention.'),
    // Launcher hint
    text('hint', 'Hint text', HINT_MAX_LENGTH, { hint: 'A short note beside the launcher until the chat is first opened; empty for none.' }),
    choice('hintTrigger', 'Shown', HINT_CHOICES.trigger, 'always: on screen while closed (the old tooltip); hover: on hover and focus.'),
    choice('hintPlacement', 'Placement', HINT_CHOICES.placement),
    choice('hintSize', 'Size', HINT_CHOICES.size, 'sm or md: the text size and padding.'),
    choice('hintTone', 'Tone', HINT_CHOICES.tone, 'The colours, from the design system.'),
    choice('hintShape', 'Shape', HINT_CHOICES.shape),
    choice('hintElevation', 'Elevation', HINT_CHOICES.elevation),
    flag('hintArrow', 'Arrow'),
    flag('hintOutline', 'Outline'),
    // Greeting
    text('greetHeading', 'Heading', GREET_HEADING_MAX_LENGTH, { hint: 'A heading or a text turns the greeting on.' }),
    text('greet', 'Text', GREET_TEXT_MAX_LENGTH),
    seconds('greetDelay', 'Delay (seconds)'),
    text('greetIcon', 'Icon', GREET_HEADING_MAX_LENGTH, { hint: 'A registry icon name, e.g. sparkles.' }),
    image('greetImage', 'Image', 'A picture in the icon’s place; empty for the icon.'),
    choice('greetMediaSize', 'Icon size', GREET_CHOICES.mediaSize),
    choice('greetMediaAlign', 'Icon alignment', GREET_CHOICES.mediaAlign),
    choice('greetMediaMotion', 'Icon motion', GREET_CHOICES.mediaMotion, 'Plays three times; never under reduced motion.'),
    choice('greetTextAlign', 'Text alignment', GREET_CHOICES.textAlign),
    choice('greetDismissPlacement', 'Dismiss button', GREET_CHOICES.dismissPlacement),
    flag('greetInput', 'First-message field'),
    choice('greetInputLayout', 'Field layout', GREET_CHOICES.inputLayout),
    choice('greetInputPlacement', 'Field placement', GREET_CHOICES.inputPlacement),
    seconds('greetInputDelay', 'Field delay (seconds)'),
    text('greetPlaceholder', 'Field placeholder', GREET_PLACEHOLDER_MAX_LENGTH),
  ].map((spec) => [spec.key, spec]),
);
