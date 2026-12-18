// @ds/lit: component classes (no side effects). Register the tags with
// `@ds/lit/define`, or scope them inside another component with
// `ScopedElementsMixin`.
//
// Sources follow atomic design: atoms compose no other DS element, molecules
// compose atoms, organisms compose molecules, templates lay organisms out.
export { DsElement, emit, focusDelegatingShadowRoot, resetStyles, slotHasContent } from './base/ds-element.ts';
export { ScopedElementsMixin } from './base/scoped-elements.ts';
export { hasNativeScopedRegistries } from './base/scoped-registry.ts';

// Atoms
export { DsButton, type ButtonSize, type ButtonType, type ButtonVariant } from './atoms/button/ds-button.ts';
export { DsIconButton } from './atoms/icon-button/ds-icon-button.ts';
export { DsFieldElement, type FieldValueDetail } from './atoms/field/ds-field-element.ts';
export { DsInput, type InputType } from './atoms/input/ds-input.ts';
export { DsTextarea } from './atoms/textarea/ds-textarea.ts';
export { DsCard } from './atoms/card/ds-card.ts';
export { DsTypingIndicator } from './atoms/typing-indicator/ds-typing-indicator.ts';
export { DsSelect, type SelectOption } from './atoms/select/ds-select.ts';
export { DsIcon } from './atoms/icon/ds-icon.ts';
export { iconNames, isIconName, type IconName } from './base/icon-glyphs.ts';
export { attentionMotions, type AttentionMotion } from './base/attention.ts';
export { DsBadge, type BadgeTone } from './atoms/badge/ds-badge.ts';
export { DsStatusDot, type Presence } from './atoms/status-dot/ds-status-dot.ts';
export { DsSpinner, type SpinnerSize } from './atoms/spinner/ds-spinner.ts';
export {
  DsTooltip,
  type TooltipElevation,
  type TooltipPlacement,
  type TooltipShape,
  type TooltipSize,
  type TooltipTone,
  type TooltipTrigger,
} from './atoms/tooltip/ds-tooltip.ts';
export { DsMenuItem, type MenuSelectDetail } from './atoms/menu-item/ds-menu-item.ts';

// Molecules
export { DsAvatar, initialsOf, type AvatarSize } from './molecules/avatar/ds-avatar.ts';
export {
  DsChatLauncher,
  type LauncherBadgePlacement,
  type LauncherHintTrigger,
  type LauncherOpenIcon,
  type LauncherRing,
  type LauncherShape,
  type LauncherSize,
  type OpenChangeDetail,
} from './molecules/chat-launcher/ds-chat-launcher.ts';
export { DsMessageBubble, type MessageDelivery, type MessageSender } from './molecules/message-bubble/ds-message-bubble.ts';
export { DsChatComposer, type ComposerSendIcon, type SendDetail } from './molecules/chat-composer/ds-chat-composer.ts';
export { DsQuickReplies, type QuickReplyDetail } from './molecules/quick-replies/ds-quick-replies.ts';
export { DsMenu, type MenuCloseDetail, type MenuCloseReason } from './molecules/menu/ds-menu.ts';
export { DsEmojiPicker, defaultEmojis, type EmojiDetail } from './molecules/emoji-picker/ds-emoji-picker.ts';
export { DsConfirmDialog } from './molecules/confirm-dialog/ds-confirm-dialog.ts';
export { DsChatFooter } from './molecules/chat-footer/ds-chat-footer.ts';
export { DsConsentBanner } from './molecules/consent-banner/ds-consent-banner.ts';
export { DsGreetInput, type GreetInputLayout } from './molecules/greet-input/ds-greet-input.ts';
export {
  DsWelcomeHero,
  type HeroAvatar,
  type WelcomeHeroAlign,
  type WelcomeHeroHeadingSize,
  type WelcomeHeroTone,
} from './molecules/welcome-hero/ds-welcome-hero.ts';

// Organisms
export { DsChatHeader, type ExpandDetail } from './organisms/chat-header/ds-chat-header.ts';
export { DsMessageList } from './organisms/message-list/ds-message-list.ts';
export { DsChatPanel } from './organisms/chat-panel/ds-chat-panel.ts';
export { DsChatStatus, type ChatState } from './organisms/chat-status/ds-chat-status.ts';
export {
  DsChatForm,
  type ChatFormField,
  type ChatFormFieldType,
  type ChatFormSchema,
  type ChatFormValues,
  type FieldChangeDetail,
  type FormSubmitDetail,
} from './organisms/chat-form/ds-chat-form.ts';
export { DsWelcomeCard, type WelcomeCardFill, type WelcomeCardLayout } from './organisms/welcome-card/ds-welcome-card.ts';
export {
  DsGreetWindow,
  type GreetDismissPlacement,
  type GreetInputPlacement,
  type GreetMediaAlign,
  type GreetMediaSize,
  type GreetTextAlign,
} from './organisms/greet-window/ds-greet-window.ts';
export {
  DsChatbar,
  type ChatbarAlign,
  type ChatbarFill,
  type ChatbarLayout,
  type ChatbarShape,
  type ChatbarSize,
  type ChatbarTone,
} from './organisms/chatbar/ds-chatbar.ts';
export { DsImageCropper, type CropAspect, type CropDetail, type CropShape } from './organisms/image-cropper/ds-image-cropper.ts';

// Templates
export { DsChatWidgetLayout, type WidgetCorner, type WidgetPosition } from './templates/chat-widget-layout/ds-chat-widget-layout.ts';

export { elements } from './elements.ts';
