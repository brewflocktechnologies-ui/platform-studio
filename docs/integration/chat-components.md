# Chat components: building a chat widget on `@brewflocktechnologies-ui/lit-components`

The chat widget's presentational components live in `@brewflocktechnologies-ui/lit-components` (the `platform-litcomponents` repository) as token-driven `ds-*` web
components, organised by atomic design (`src/{atoms,molecules,organisms,templates}` in that repository).
They hold no chat state, open no connections and carry no tenant copy: a chat product (for example
the chatwidget at `chatplatform/frontend/chatwidget`) keeps its store, socket and remote config, and
renders these components from that state.

Every visual value is a canonical `--ds-*` token. A tenant published in the Studio restyles all of
them, in light and dark, with no code change: set `data-ds-system` / `data-ds-mode` on an ancestor
(or use `@ds/engine/embed` inside a shadow root) and load that system's `tokens.css`.

See every component in the Lit Storybook (`pnpm storybook:lit`, :6007). **Templates / Chat widget**
is the whole widget assembled from them, with a mock agent. Its controls are the widget's
configuration, grouped like the chatwidget's settings (layout and trigger, launcher, chat bar and
card, greeting, welcome card, header and features, messages, composer, footer and end chat): copy,
features and variants. Its looks are not controls: they are the selected tenant's design system
(the Tenant, Theme and Mode toolbar).

## Components

| Tier | Component | Replaces (chatwidget) | Notes |
|---|---|---|---|
| Atom | `ds-icon` | `cw-icon` | Registry `iconNames`; 1em, `currentColor`; decorative unless `label`. No raw SVG input. |
| Atom | `ds-badge` | `cw-badge` | `count`, `max`, `tone`, `dot`, `pulse`, spoken `label`. |
| Atom | `ds-status-dot` | `cw-status-dot` | `status` online / away / busy / offline. |
| Atom | `ds-spinner` | chat-body spinner | Status region. |
| Atom | `ds-tooltip` | `cw-tooltip` | Wraps its anchor; hover / focus or `trigger="manual"`; `arrow`. |
| Atom | `ds-menu-item` | `cw-menu-item` | `role="menuitem"` on the host. |
| Atom | `ds-select` | `cw-form-field` (select) | Form-associated field. |
| Atom | `ds-button`, `ds-icon-button`, `ds-input`, `ds-textarea` | `cw-button`, `cw-form-field` | Contract components (React parity): `variant` primary / secondary / subtle, `size` small / medium. |
| Atom | `ds-typing-indicator` | `cw-typing-dots` | |
| Molecule | `ds-avatar` | `cw-avatar` | `size`, `presence`, `presence-label`. |
| Molecule | `ds-chat-launcher` | `cw-bubble` | `size` (sm / md / lg), `shape` (circle / rounded / square), `ring` (none / always / hover), `icon` (registry) or an `icon` slot (with `icon-fill` the image covers the button), `open-icon` (close / chevron-down), `hover-dots`, `hide-on-open`, `unread` with `badge-placement`, `badge-tone`, `badge-pulse`, `badge-max`, `badge-dot` or a `badge` slot, `hint` with `hint-placement`, `hint-arrow`, `hint-trigger`, `hint-tone`, `hint-shape`, `hint-size`, `hint-outline` and `hint-elevation`, `attention` (pulse / bounce / float / wiggle), brand gradient. |
| Molecule | `ds-chat-composer` | `cw-composer` | `attachments`, `emoji`, `busy`, `max-length`, `send-icon` (send / arrow-up), `insertText()`. |
| Molecule | `ds-message-bubble` | `cw-message-bubble` | `sender` own / other / system, `delivery`, `attachment` and `avatar` slots. |
| Molecule | `ds-menu` | `cw-attach-menu`, `cw-chat-menu` | Items are slotted `ds-menu-item`s. |
| Molecule | `ds-emoji-picker` | `cw-emoji-picker` | |
| Molecule | `ds-confirm-dialog` | `cw-confirm-dialog` | Native modal dialog. |
| Molecule | `ds-chat-footer` | `cw-chat-footer` | Content is slotted (no default brand). |
| Molecule | `ds-consent-banner` | chat-body consent note | |
| Molecule | `ds-greet-input` | `cw-greet-input` | `layout`; `ds-draft-change` on every edit. |
| Molecule | `ds-welcome-hero` | `cw-welcome-hero` | |
| Molecule | `ds-quick-replies` | (new in the embed) | |
| Organism | `ds-chat-header` | `cw-chat-header` | `presence`, `expandable`; call / video / end buttons go in the `actions` slot. |
| Organism | `ds-message-list` | chat-body message list | `role="log"`; system bubbles serve as date dividers. |
| Organism | `ds-chat-panel` | `cw-chat-panel` | Slot shell: header, body, composer, footer, overlay. |
| Organism | `ds-chat-status` | chat-body boot / queued / offline-sent / closed views | |
| Organism | `ds-chat-form` | `cw-chat-form` + `cw-form-field` | Same schema shape (`id`, `title`, `subtitle`, `fields`). |
| Organism | `ds-welcome-card` | `cw-welcome-card` + `cw-welcome-cta` | |
| Organism | `ds-greet-window` | `cw-greet-window` | `icon`, `media-size`, `media-align`, `media-motion`, `text-align`, `dismiss-placement`, `input`, `input-layout`, `input-placement`, `input-delay`, `placeholder`. |
| Organism | `ds-chatbar` | `cw-chatbar` | `layout` bar / card, `icon` (+ `icon` slot), `size`, `shape` (bar), `tone` and `align` (card), `fill`, `flat`, `hide-on-open`, `truncate`, `hover-zoom`, `attention` (`none` / `pulse` / `bounce` / `float` / `wiggle`: a short motion on the icon while closed), `badge-placement` / `-tone` / `-max` / `-dot` / `-pulse`. |
| Organism | `ds-image-cropper` | `cw-image-cropper` | Pointer and keyboard; `ds-crop` gives a PNG data URL. |
| Template | `ds-chat-widget-layout` | `cw-widget-layout` | Slots `trigger`, `greet`, `panel`; `corner`, `position`. |

`cw-widget-root`, the store, the socket client, remote config loading and `CORE_STYLES` / `--cw-*`
tokens stay in the product (see below).

## Events

All events are `CustomEvent`s that bubble and cross shadow roots (`composed`).

| chatwidget | `@brewflocktechnologies-ui/lit-components` | Detail |
|---|---|---|
| `cw:toggle` | `ds-open-change` (launcher, chatbar) | `{ open }` |
| `cw:send` | `ds-send` (composer) | `{ text }` |
| `cw:draft-change` | `ds-draft-change` (composer) | `{ text }` |
| `cw:toggle-attach` | `ds-attach` (composer) | — |
| `cw:toggle-emoji` | `ds-emoji-toggle` (composer) | — |
| `cw:insert-emoji` | `ds-emoji` (emoji picker) | `{ emoji }` |
| `cw:trigger-file-select`, `cw:capture-screenshot`, `cw:download-transcript`, `cw:toggle-sounds` | `ds-select` (menu items) | `{ value }`: the app maps values to actions |
| `cw:close-popups` | `ds-close` (menu, emoji picker) | menu: `{ reason }` select / escape / outside |
| `cw:close-panel` | `ds-close` (header, welcome card) | — |
| `cw:toggle-expand` | `ds-expand-toggle` (header) | `{ expanded }` requested |
| `cw:open-menu`, `cw:voice-call`, `cw:video-call`, `cw:end-chat` | `click` on buttons the app puts in the header's `actions` slot | — |
| `cw:confirm-end`, `cw:confirm-cancel` | `ds-confirm`, `ds-cancel` (confirm dialog) | — |
| `cw:start-chat` | `ds-start` (welcome card) | — |
| `cw:field-change` | `ds-field-change` (chat form) | `{ formId, name, value }` |
| `cw:form-submit`, `cw:submit-prechat` / `-offline` / `-postchat` | `ds-form-submit` (chat form) | `{ formId, values }` |
| `cw:start-new` | `ds-start-new` (chat status) | — |
| `cw:dismiss-consent` | `ds-dismiss` (consent banner) | — |
| `cw:greet-dismiss` | `ds-dismiss` (greet window) | — |
| `cw:greet-submit` | `ds-greet-submit` (greet input) | `{ text }` |
| `cw:greet-input` | `ds-draft-change` (greet input, as the composer) | `{ text }` |
| `cw:image-cropped`, `cw:send-cropped-image` | `ds-crop` (image cropper) | `{ dataUrl, shape, width, height }` |
| `cw:close` (cropper) | `ds-cancel` (image cropper) | — |

## Config keys become tokens

The chatwidget styled itself through ~190 per-tenant config keys written into inline styles. In the
design system the tenant's look is its published design system; components take no colour, size or
radius props. A tenant's existing config maps onto canonical tokens once, in the Studio:

| chatwidget config | Canonical token |
|---|---|
| `accentColor`, `bubble.bgColor`, `sendButtonBgActive`, `confirmBg` | `color.brand.background` (+ `-hover`, `-pressed`) |
| `headerTextColor` on the accent, `sendButtonColorActive` | `color.foreground.on-brand` |
| a second gradient colour (`bubble.gradient`; the welcome card's `bgGradient` is not carried over) | `color.brand.background-gradient-end` |
| a middle gradient stop, `bubble.gradientAngle` | `color.brand.background-gradient-mid`, `gradient.brand.angle` (degrees; the launcher and the chat bar's gradients; the welcome card's gradient is always top to bottom) |
| `bubble.outlineRing.color` | `color.brand.ring` |
| `bubble.hoverScale`, badge pulse scale | `motion.scale.hover`, `motion.scale.pulse` |
| `bubble.idleAnim.duration`, dot timing | `motion.duration.attention` (capped so three plays stay under five seconds), `motion.duration.loop` |
| `visitorBubbleBg`, `visitorBubbleColor` | `color.message.own.background`, `color.message.own.foreground` |
| `agentBubbleBg`, `agentBubbleColor` | `color.message.other.background`, `color.message.other.foreground` |
| `--cw-ink`, `modalMessageColor`, `inputTextColor` | `color.foreground.1` |
| `--cw-muted`, `inputPlaceholderColor`, `footerTextColor` | `color.foreground.2` / `.3` |
| `--cw-surface`, `modalCardBg`, `inputBg` | `color.surface.card`, `color.background.1` |
| `--cw-border`, `inputBorderColor` | `color.stroke.1` / `.2` |
| `inputFocusBorderColor` | `color.brand.stroke`, `color.focus.*` |
| `--cw-success` (online dot) | `color.status.presence` |
| badge `backgroundColor` | `color.status.danger.*` (or `tone="brand"`) |
| modal overlay `rgba(0,0,0,.4)` | `color.overlay.scrim` + `opacity.scrim` |
| `borderRadius`, `widgetBorderRadius`, `inputBorderRadius` | `radius.*` (`radius.control`, `radius.input`, `radius.xlarge`) |
| font sizes, paddings, gaps | `font.size.*`, `spacing.*` |
| `animationOpeningSec`, transition timings | `motion.duration.*`, `motion.easing.*` |

The canonical 1.3.0 tokens (middle stop, angle, ring, attention and loop durations, hover and pulse scales) carry their derive rule as a `var()` fallback in the components, so a tenant version published before 1.3.0 renders with the token defaults until `pnpm studio:recompile` refreshes it.

Behaviour keys stay props (copy and features are the product's per-widget configuration):

| chatwidget config | Design system |
|---|---|
| `bubble.idleAnim.type`, greet `iconAnimation` | `attention` on `ds-chat-launcher`, `media-motion` on `ds-greet-window`: plays three times (under five seconds, WCAG 2.2.2), pauses on hover and focus, never under reduced motion |
| `bubble.tooltip.enabled`, `.text`, `.position`, `.arrowEnabled` | `hint`, `hint-placement` (logical: start / end / top / bottom), `hint-arrow`, `hint-trigger` (`always`: on screen while closed, as the old tooltip; `hover`, the default: on hover and focus). The old tooltip went away after the visitor's first message: the host clears `hint` then (the Templates/Chat widget story does; the embed does it itself) |
| `bubble.tooltip.backgroundColor`, `.textColor` | `hint-tone`: `inverse` (default; `color.foreground.1` fill, `color.surface.card` text), `surface` (the card colours, the old light bubble) or `brand` (`color.brand.background`, `color.foreground.on-brand`); exact colours come from the design system |
| `bubble.tooltip.borderRadius` (one value or per corner) | `hint-shape`: `rounded` (`radius.medium`), `bubble` (`radius.xlarge`, with `radius.small` at the corner nearest the launcher, as the old default) or `pill` (`radius.circular`) |
| `bubble.tooltip.borderWidth`, `.borderColor` | `hint-outline` (`stroke.width.thin` in `color.stroke.1`, the control border; the arrow then takes the stroke colour) |
| `bubble.tooltip.fontSize`, `.padding` | `hint-size`: `sm` (`font.size.200`, `spacing.xs` × `spacing.s`) or `md` (`font.size.300`, `spacing.s` × `spacing.l`, the old 14 px and 8 × 16 px) |
| `bubble.tooltip.boxShadow` | `hint-elevation`: `none`, `low` (`shadow.4`), `medium` (default, `shadow.8`) or `high` (`shadow.16`) |
| `bubble.tooltip.*` in the embed (remote config) | the loader's `data-hint` and `data-hint-*` attributes (same names and values); the widget retires the hint when the visitor first opens the chat (it stays hidden after the panel closes) |
| `bubble.width` / `.height`, `.borderRadius`, `.outlineRing.enabled`, `.hideOnOpen`, `.dots`, `.idleAnim` in the embed (remote config) | the loader's `data-launcher-size` (`md` / `sm` / `lg`), `data-launcher-shape` (`circle` / `rounded` / `square`), `data-launcher-ring` (`none` / `always` / `hover`), `data-launcher-hide-on-open`, `data-launcher-hover-dots`, `data-launcher-flat` (no shadow: the launcher's shadow is the `shadow.16` token, set to none on the element, so a hint with the `high` elevation loses its shadow too) and `data-launcher-attention` (`none` / `pulse` / `bounce` / `float` / `wiggle`): the `ds-chat-launcher` attributes and values. Hidden while open, the launcher comes back when the panel closes (its close button or Escape) and takes focus once it is shown again. `data-launcher-icon` (a registry name; empty: the built-in chat bubble) and `data-launcher-open-icon` (`close` / `chevron-down`) are its `icon` and `open-icon`; `data-launcher-image` (an absolute https URL, http only on localhost) puts the tenant's logo, photo or SVG in its `icon` slot, and `data-launcher-icon-fill` makes it cover the button (`icon-fill`). The unread badge's `data-badge-placement` (`top-end` / `top-start` / `bottom-end` / `bottom-start`), `data-badge-tone` (`danger` / `brand` / `info` / `success`) and `data-badge-pulse` are set on the launcher and the chat bar (`badge-*`); the count itself comes with the chat backend |
| `chatbar.*`, `chatbar.enabled`, `bubble.position` in the embed (remote config) | the loader's `data-trigger` (`launcher` / `chatbar` / `chatcard`) and `data-corner` (`end` / `start` / `top-end` / `top-start`, logical), and `data-chatbar-*` for `ds-chatbar`: `text` (the bar text and card heading, default "Questions? Chat with us"), `card-text`, `cta` (its `cta-label`, default "Chat now"), `icon`, `size`, `shape` (`tab` / `pill`), `tone` and `align` (the card), `fill` (`solid` / `gradient`), `flat`, `hide-on-open`, `truncate`, `hover-zoom`, and `image` (an https URL in its `icon` slot, `iconImageUrl`). The card collapses to the bar once the chat has been opened and closed (built into `ds-chatbar`); the hint goes with the launcher only, and the greeting never shows with the card. The bar's offsets (`cardOffset*`, `barOffset*`) are not carried over: the dock places it in the corner |
| `chatWindow.welcome` line clamp, the composer's maximum length | `data-welcome-clamp` (`clamp` on `ds-welcome-card`), `data-window-flat` (no shadow on the chat window's frame and on the welcome card: the frame's `box-shadow` is dropped, and `shadow.8` and `shadow.16` are set to none on the card; menus and popups inside keep theirs) and `data-max-length` (0 to 2000, 0: no limit; `max-length` on `ds-chat-composer`), passed to the panel in its URL like the other chat window settings |
| `greetWindow.*` in the embed (remote config) | the loader's `data-greet` (the text), `data-greet-heading` and `data-greet-*` attributes (the `ds-greet-window` names and values; `data-greet-delay` is `openingTimeAfterInitialLoadSec`, default 2 s; `data-greet-image` is `imageUrl`, an absolute https URL). The widget retires the greeting when the visitor opens the chat, dismisses it or sends a message, and does not show it again after the panel closes (the old `hideOnOpen: false`, a greeting beside the open panel, is not ported). A message typed in it opens the chat past the welcome card and is sent once the session is authenticated (`greet-message`); text typed but not sent is not carried into the composer |
| `chatWindow.*`, `chatWindow.welcome.*`, `features.closeChatVisitor` in the embed (remote config) | the loader's chat window attributes, passed to the panel in its URL and checked again there: `data-brand` (`clientName`: the header and panel name; the launcher becomes "Chat with …"), `data-agent-name` (`agentName`), `data-presence` (the `activeDot`, with its status text), `data-expandable`, `data-transcript`, `data-end-chat` (`closeChatVisitor`), `data-end-chat-message` / `-confirm-label` / `-cancel-label`, `data-welcome` (`welcome.enabled`), `data-welcome-heading` (`title`), `-description`, `-start-label` (`buttonText`), `-reply-time` (`buttonSubtext`), `-layout` (`cardLayout`: `card` / `plain` / `boxed`), `-fill` (`bgGradient`), `-align` (`cardAlign`), `-heading-size`, `-start-heading`, `-icon`, `-start-icon`, `data-consent` (the `modernUi` consent note), `data-placeholder`, `data-attachments` (`attachmentsEnabled`), `data-emoji`, `data-send-icon` (`sendIconType`), `data-powered-by` and `data-powered-by-link` (`poweredByText`, `poweredByLink`), `data-welcome-logo` (an https URL in the card's `logo` slot), `data-welcome-team` and `data-welcome-team-photos` (`welcome.avatars`: up to 5 names, and their photos in the same order, each list separated by `\|`; the panel's CSP allows https images for them), and `data-quick-replies` (up to 4 suggested answers under the agent's first message, separated by `\|`; empty: none; absent: the built-in two). The switches of the chat backend's features are read and carried now, and the panel shows them once the backend lands: `data-typing-indicator`, `data-delivery-ticks` (`ticksEnabled`), `data-voice-call`, `data-video-call` (`voiceCallMaster`, `videoCallMaster`), `data-prechat` and `data-postchat` (`forms.preChat.enabled`, `forms.postChat.enabled`; choosing a form's fields comes with the backend). Not in the embed: `agentAvatarUrl` (the agent's profile, from the backend), `activeDot.animate` (the status dot's pulse never stops, WCAG 2.2.2) |
| The chatwidget-customization form (`chatwidget-customization`: Appearance, Layout, Features tabs; saved as `cdnConfig`) | the tenant's **Customisation** page ("Chat widget Customisation", `/studio/customisation`, beside the Studio in the dashboard's navigation), laid out as the old form: its eight tabs, the Appearance accordions and section cards, and every old control in its old place (`chat-widget-catalog.ts`: each of the 341 config paths once, classified as an editable setting, a look mapped to canonical tokens, needs the chat backend, or not carried over; the form shows only the settings). The settings above that the embed reads (the trigger and corner, the launcher, the chat bar and card, the unread badge, the hint, the greeting, the chat window, the images as https addresses, and the switches of the backend's features) are editable, with a live preview like the old one: a sample host page with the widget docked in its corner, which behaves like the embed: the greeting (with sample copy while it has none) arrives after its delay, the trigger opens the chat, the welcome card starts the conversation, messages can be sent (no one answers: no chat backend), and the options menu, end-chat dialog, emoji picker and Escape work. The backend's features show as they will once it is connected, with a note: the pre-chat form before the conversation, typing dots and delivery ticks after the visitor's messages, call actions in the header, and the feedback form after the chat ends; a badge field shows a sample unread count on the closed trigger. Editing a field shows the part it changes, Replay starts a new visit; light or dark, desktop or mobile (a phone's screen, showing the widget's phone layout) and zoom are toolbar options (zoom starts at Fit, the whole preview in the window's height, scaled as one; the real widget is never scaled). As the old widget at 480 px or less, the embed has a phone layout: on a screen narrower than the window beside its margins, the margins shrink, the open window fills the screen and expand is hidden. It is built from the same Lit components and the tenant's published tokens. It is checked by the loader's own readers (`readWidget` in `@ds/embed/config`), saved with the tenant's embed settings (`EmbedSettings.widget` for its default system, `systemWidgets` for its variants), and reaches the widget only as the snippet's `data-*` attributes (`embedAttributes`: the values that differ from the defaults, HTML-escaped), shown on the tab and in the Embed card; a site re-pastes the snippet after a change. Reset to defaults clears it and keeps the origins and secrets. Each design system of the tenant has its own settings: a tenant with several published systems picks one above the form (`?system=`), which chooses the settings edited, the preview's look and the snippet's `data-system` (a draft-only system is not offered: the embed serves published systems only). A variant uses the default system's settings until it is saved on its own; its Reset makes it follow them again, and deleting the variant deletes its settings. Left out of the tab for now: colours, sizes, radii, fonts, shadows, gradients and effects (the looks the design system's tokens control, edited in the Studio; a section of looks only, such as the message bubbles, is not shown). Shown but not editable, with the reason: the agent's avatar, messages, notifications, per-role call options and queue times (they need the chat backend), image sizing and blending, the footer's SVG logo (markup could run in the panel), offsets, animation timings, the chatbar trigger, the JSON editor and Quick Share |
| `bubble.width` / `.height` | `size` (`sm` / `md` / `lg`: `size.control-height` × 1.25 / 1.5 / 1.75) |
| `bubble.borderRadius` | `shape` (`circle` / `rounded` / `square`: `radius.circular` / `.xlarge` / `.medium`) |
| `bubble.outlineRing.enabled` | `ring` (`always`, or `hover`; colour `color.brand.ring`, width `stroke.width.thick`, with a gap in the card colour; the focus outline is drawn outside it) |
| `bubble.iconType` + `lucideIcon` | `icon` (a registry name; empty: the built-in chat bubble) |
| `chatbar.lucideIcon` | `icon` on `ds-chatbar` (the bar's glyph, empty: `message-circle`; above the card's heading when set) |
| `chatbar.iconType` image / custom SVG, `iconImageUrl`, `iconFit`, `iconOpacity`, `iconBlend`, `iconWidth` / `iconHeight` | the `icon` slot of `ds-chatbar` (an `<img>` or `<svg>`, sized to the icon at each `size`) |
| `chatbar.width` / `.height` / `.textSize` | `size` on `ds-chatbar` (`sm` / `md` / `lg`: text, icon and card width from `font.size.*` and `spacing.xxxl` multiples) |
| `chatbar.borderRadius` (bar), text then icon | `shape="pill"` on the bar (`radius.circular`, text first, the icon at the end, no chevron); `tab`, the default, is docked with its top corners rounded |
| `chatbar.bgColor` card fill, `buttonBg` / `buttonTextColor`, centred card | `tone="brand"` (`color.brand.background`, `color.foreground.on-brand`; the button in `color.surface.card` with `color.brand.foreground`) and `align="center"` on the card |
| `chatbar.gradientEnabled`, `.gradientStops`, `.gradientAngle` | `fill="gradient"`: the brand gradient tokens behind the bar, or the card with `tone="brand"` (`linear` only) |
| `chatbar.shadow: false` | `flat` |
| `chatbar.hideOnOpen` | `hide-on-open` (the panel then owns closing) |
| `chatbar.badge` (position, colours, animation) | the launcher's badge options on `ds-chatbar`: `badge-placement` (four logical corners), `badge-tone` (status tokens), `badge-max`, `badge-dot`, `badge-pulse` |
| bar text on one line with `…` (newlines become spaces) | `truncate` (bar only; the accessible name stays whole) |
| hover `scale(1.02)` | `hover-zoom` (`motion.scale.hover`; none under reduced motion) |
| card collapses to the bar (`activeTriggerOverride = 'chatbar'`, `checkCardToBarCollapse`) | built into `ds-chatbar`: the card is the first view; once the chat it opened closes (by the trigger or the app setting `open` back to false), `layout` becomes `bar` and stays so. The old widget waited for the visitor's first message; this collapses on the first close |
| greeting with any trigger (`greetWindow.enabled`) | the app decides, from the trigger: one **Show greeting** switch for the launcher and the chat bar; never with the chat card, which is the first view and takes the greeting's place (the Templates/Chat widget story shows the switch as unavailable, with a warning, while the trigger is the chat card) |
| `bubble.iconType` `image` / `customSvg` | the `icon` slot (`<img slot="icon">` or `<svg slot="icon">`): sized like the registry icon, or covering the whole button, clipped to `shape`, with `icon-fill`. The embed's launcher takes no custom image yet. |
| the chevron while open | `open-icon` (`close` / `chevron-down`) |
| `bubble.dots` (on hover) | `hover-dots` (still under reduced motion) |
| `bubble.hideOnOpen` | `hide-on-open` (call `focus()` on the launcher after the panel closes) |
| `bubble.badge.position`, `.animation`, `.backgroundColor`, `.borderWidth` | `badge-placement` (top / bottom, start / end), `badge-pulse` (three times), `badge-tone`, `badge-max`, `badge-dot`, a `badge` slot for custom content; a card-coloured ring always separates it from the fill |
| `bubble.position` (four corners) | `corner` on `ds-chat-widget-layout` (`end`, `start`, `top-end`, `top-start`). The app sets the launcher's `hint-placement` from the corner, so the hint opens toward the page: `start` in an end corner, `end` in a start corner (the Templates/Chat widget story does, with no placement control) |
| greet `iconAlign`, `inputBox.layout` (`integrated` / `separated`) | `media-align`, `input-layout` (`joined` / `separated`) |
| greet `lucideIcon`, `imageUrl`, `iconSize` / `imageHeight` / `imageWidth` | `icon` (registry name), the `media` slot, `media-size` (`sm` / `md` / `lg`) |
| greet `textAlign` | `text-align` (`start` / `center` / `end`) |
| greet input box below the card, `inputBox.openingTimeAfterInitialLoadSec` | `input-placement` (`inside` / `below`), `input-delay` (seconds after the greeting opens) |
| greet floating close button | `dismiss-placement="outside"`: a small round button above the card, in the inverse colours |
| `sendIconType` (`send` / `arrow`) | `send-icon` (`send` / `arrow-up`) |
| `welcome.buttonSubtext` | `reply-time` on `ds-welcome-card` (under the start heading, or the start button's second line in `plain` and `boxed`) |
| `welcome.cardLayout` `normal` / `glassy` | `layout="plain"` (one large start button on the brand fill) / `layout="boxed"` (the logo on the brand fill, then the text and a large start button on the glass panel the gradient shows through, as `card`'s); `card`, the default, has a start card with `start-heading`. The blur is not carried over |
| `welcome.cardAlign`, `textAlign`, `logoAlign`, `avatarAlign` | `align` (`start` / `center`) on `ds-welcome-card` and `ds-welcome-hero`: logo, text and avatars together |
| `welcome.logoUrl`, the fallback `MessageCircle` logo | the `logo` slot; `icon` (a registry name) shows while the slot is empty |
| welcome `bgGradient` (the whole card on the gradient) | one fixed layered background on every welcome card, only its colours from the design system: a top-to-bottom gradient `color.brand.background` → `color.brand.background-gradient-end` (a colour hint at 61 %; flat until a system authors the end), a diagonal sheen at the top and one at the bottom (`color.foreground.on-brand` fading to transparent), and a curved wave in `color.brand.background-pressed`; the `card` layout puts the hero text and the start card on a translucent glass panel under the logo. `data-welcome-fill` picks `gradient` (default) or `solid` (one plain colour, no layers; the old `bands` reads as `gradient`). `data-welcome-colors="custom"` replaces the design system's colours on the welcome card only with `data-welcome-top` / `-bottom` and `-top-dark` / `-bottom-dark` (`#rrggbb`; an empty bottom is its top, without a dark top dark uses the light colours): the panel sets them as the brand tokens on `ds-welcome-card` per `data-ds-mode` (`welcomeColorTokens`, `embedTokenRule`), and the Studio refuses to save colours the system's `color.foreground.on-brand` is below 4.5:1 on, in either mode, as the text sees them through the card's gradient layers (`WELCOME_LAYER_TINT`, 6 %: the sheens, glass and wave are faint so that small text keeps 4.5:1; `welcome-colors.ts`). One-click presets (`@brewflocktechnologies-ui/design-tokens/sources/welcome-color-presets.json`, also a Storybook control) fill the four colours: each has a deep pair for light text and a pale pair for dark text, and the pair the system's text reads best on is taken per mode |
| `welcome.titleFontSize`, `descriptionFontSize` | `heading-size` (`sm` / `md` / `lg`: `font.size.500` / `.600` / `.700`) |
| title cut at three lines, description at two | `clamp` (opt-in: cut text is lost at high zoom) |
| welcome button icon (`ChatLines`) | `start-icon` (default `send`) |
| `welcome.avatars` image URLs | `avatars` items with `src` |
| voice / video call, close chat, pre- and post-chat | `actions` slot of `ds-chat-header`, `ds-menu` items, `ds-chat-form` schemas (the story has a post-chat rating) |

Not carried over: glass / backdrop blur, neon glow, inner shadow, background overlays and blend
modes, per-element shadow and border values (the contrast gate cannot check text on a translucent
blurred surface; borders and shadows are the tenant's tokens), free gradient CSS (type, angle, more
than two stops), hover scale factors, pixel sizes and offsets, custom SVG strings in config (use the
`icon` slot), and hard-coded tenant copy. Copy is props or slots on each component, with English defaults.

## The platform's embed panel

The chat embed's panel (`packages/embed/src/panel/panel.ts`, the iframe the loader opens) is built
from these components too, in a `ds-chat-panel` with `fill`: welcome (`ds-welcome-card`, greeting
the visitor by the session's verified `name`) → conversation (`ds-chat-header` with expand and a
"Chat options" `ds-menu`, `ds-message-list`, `ds-quick-replies`, `ds-chat-composer` with emoji and
image attachments cropped in `ds-image-cropper`) → closed (`ds-chat-status`, after
`ds-confirm-dialog` confirms "End chat") → welcome again. Expand asks the loader for the `large`
frame size. The host's backend already identified the visitor; the pre-chat form (`data-prechat`)
waits for the chat backend, like the other features it serves. The
launcher and the panel are separate documents, so `ds-chat-widget-layout` is not used there: the
loader's own dock places the launcher and the frame.

## Rebuilding the product's root

`cw-widget-root` stays in the product and becomes a thin view over its store:

```html
<ds-chat-widget-layout corner="end">
  <ds-greet-window slot="greet" ...></ds-greet-window>
  <ds-chat-panel slot="panel" label="Chat with Acme" open>
    <ds-chat-header slot="header" heading="Acme support" presence="online" expandable>
      <ds-icon-button slot="actions" variant="subtle" label="Chat options"><ds-icon name="more-horizontal"></ds-icon></ds-icon-button>
    </ds-chat-header>
    <ds-message-list label="Conversation">…ds-message-bubble per message…</ds-message-list>
    <ds-chat-composer slot="composer" attachments emoji></ds-chat-composer>
    <ds-chat-footer slot="footer">Powered by …</ds-chat-footer>
  </ds-chat-panel>
  <ds-chat-launcher slot="trigger" label="Chat with Acme"></ds-chat-launcher>
</ds-chat-widget-layout>
```

- **State stays in the store.** Map store state to properties (`open`, `view` → which body,
  messages → bubbles, `delivery`, `unread`), and listen for the events above to call store actions.
  `src/templates/chat-widget-layout/chat-widget.stories.ts` in `platform-litcomponents` is a working example of
  that wiring.
- **Feature flags stay in the app.** Show the call, video or end-chat buttons by rendering them in the
  header's `actions` slot or not; show the composer's tools with `attachments` / `emoji`.
- **Copy and language.** Every visible and spoken string is a prop (`label`, `*-label`, `heading`,
  `message`, `placeholder`) or a slot.
- **Focus.** The confirm dialog and the image cropper are native modal dialogs (focus trap,
  Escape). The product no longer needs its own cross-shadow-root focus trap.
- **Registering.** `import '@brewflocktechnologies-ui/lit-components/define'` registers every tag; inside your own shadow roots,
  scope the ones you use with `ScopedElementsMixin`.

## Replacing any icon

`data-icon-<name>` (for each icon of the Lit registry: `data-icon-close`, `data-icon-send`, `data-icon-chevron-down`, `data-icon-more-horizontal`, …) replaces that icon everywhere it is drawn, in the page (launcher, chat bar, greeting) and in the chat window, by a registry icon name or an image address (https, http only on localhost; an image keeps its own colours). Empty: the built-in icon. They are the `chat` settings `iconClose`, `iconSend`, … and the Customisation page puts each next to the place the icon is drawn (the close icon in the chat window's Header, the send icon under Input Action Buttons, the call icons under Features, and so on). The loader hands them to `setIconOverrides` of `lit-components`; an icon setting made for one place (`data-launcher-icon`, `data-chatbar-icon`, `data-greet-icon`, `data-welcome-icon`, `data-welcome-start-icon`) still wins there. Needs `lit-components` 0.3.0 or later.
