import { DsBadge } from './atoms/badge/ds-badge.ts';
import { DsIcon } from './atoms/icon/ds-icon.ts';
import { DsMenuItem } from './atoms/menu-item/ds-menu-item.ts';
import { DsSelect } from './atoms/select/ds-select.ts';
import { DsSpinner } from './atoms/spinner/ds-spinner.ts';
import { DsStatusDot } from './atoms/status-dot/ds-status-dot.ts';
import { DsTooltip } from './atoms/tooltip/ds-tooltip.ts';
import { DsAvatar } from './molecules/avatar/ds-avatar.ts';
import { DsMenu } from './molecules/menu/ds-menu.ts';
import { DsEmojiPicker } from './molecules/emoji-picker/ds-emoji-picker.ts';
import { DsConfirmDialog } from './molecules/confirm-dialog/ds-confirm-dialog.ts';
import { DsChatFooter } from './molecules/chat-footer/ds-chat-footer.ts';
import { DsConsentBanner } from './molecules/consent-banner/ds-consent-banner.ts';
import { DsGreetInput } from './molecules/greet-input/ds-greet-input.ts';
import { DsWelcomeHero } from './molecules/welcome-hero/ds-welcome-hero.ts';
import { DsButton } from './atoms/button/ds-button.ts';
import { DsCard } from './atoms/card/ds-card.ts';
import { DsChatComposer } from './molecules/chat-composer/ds-chat-composer.ts';
import { DsChatHeader } from './organisms/chat-header/ds-chat-header.ts';
import { DsChatLauncher } from './molecules/chat-launcher/ds-chat-launcher.ts';
import { DsMessageBubble } from './molecules/message-bubble/ds-message-bubble.ts';
import { DsMessageList } from './organisms/message-list/ds-message-list.ts';
import { DsChatPanel } from './organisms/chat-panel/ds-chat-panel.ts';
import { DsChatStatus } from './organisms/chat-status/ds-chat-status.ts';
import { DsChatForm } from './organisms/chat-form/ds-chat-form.ts';
import { DsWelcomeCard } from './organisms/welcome-card/ds-welcome-card.ts';
import { DsGreetWindow } from './organisms/greet-window/ds-greet-window.ts';
import { DsChatbar } from './organisms/chatbar/ds-chatbar.ts';
import { DsImageCropper } from './organisms/image-cropper/ds-image-cropper.ts';
import { DsChatWidgetLayout } from './templates/chat-widget-layout/ds-chat-widget-layout.ts';
import { DsQuickReplies } from './molecules/quick-replies/ds-quick-replies.ts';
import { DsTypingIndicator } from './atoms/typing-indicator/ds-typing-indicator.ts';
import { DsIconButton } from './atoms/icon-button/ds-icon-button.ts';
import { DsInput } from './atoms/input/ds-input.ts';
import { DsTextarea } from './atoms/textarea/ds-textarea.ts';

/** Public tag names of the library (unversioned; embeds version only their entry tags). */
export const elements = {
  'ds-button': DsButton,
  'ds-icon-button': DsIconButton,
  'ds-input': DsInput,
  'ds-textarea': DsTextarea,
  'ds-select': DsSelect,
  'ds-icon': DsIcon,
  'ds-badge': DsBadge,
  'ds-status-dot': DsStatusDot,
  'ds-spinner': DsSpinner,
  'ds-tooltip': DsTooltip,
  'ds-menu-item': DsMenuItem,
  'ds-card': DsCard,
  'ds-avatar': DsAvatar,
  'ds-chat-launcher': DsChatLauncher,
  'ds-chat-header': DsChatHeader,
  'ds-message-list': DsMessageList,
  'ds-message-bubble': DsMessageBubble,
  'ds-chat-composer': DsChatComposer,
  'ds-typing-indicator': DsTypingIndicator,
  'ds-quick-replies': DsQuickReplies,
  'ds-menu': DsMenu,
  'ds-emoji-picker': DsEmojiPicker,
  'ds-confirm-dialog': DsConfirmDialog,
  'ds-chat-footer': DsChatFooter,
  'ds-consent-banner': DsConsentBanner,
  'ds-greet-input': DsGreetInput,
  'ds-welcome-hero': DsWelcomeHero,
  'ds-chat-panel': DsChatPanel,
  'ds-chat-status': DsChatStatus,
  'ds-chat-form': DsChatForm,
  'ds-welcome-card': DsWelcomeCard,
  'ds-greet-window': DsGreetWindow,
  'ds-chatbar': DsChatbar,
  'ds-image-cropper': DsImageCropper,
  'ds-chat-widget-layout': DsChatWidgetLayout,
} as const satisfies Record<string, CustomElementConstructor>;

declare global {
  interface HTMLElementTagNameMap {
    'ds-button': DsButton;
    'ds-icon-button': DsIconButton;
    'ds-input': DsInput;
    'ds-textarea': DsTextarea;
    'ds-select': DsSelect;
    'ds-icon': DsIcon;
    'ds-badge': DsBadge;
    'ds-status-dot': DsStatusDot;
    'ds-spinner': DsSpinner;
    'ds-tooltip': DsTooltip;
    'ds-menu-item': DsMenuItem;
    'ds-card': DsCard;
    'ds-avatar': DsAvatar;
    'ds-chat-launcher': DsChatLauncher;
    'ds-chat-header': DsChatHeader;
    'ds-message-list': DsMessageList;
    'ds-message-bubble': DsMessageBubble;
    'ds-chat-composer': DsChatComposer;
    'ds-typing-indicator': DsTypingIndicator;
    'ds-quick-replies': DsQuickReplies;
    'ds-menu': DsMenu;
    'ds-emoji-picker': DsEmojiPicker;
    'ds-confirm-dialog': DsConfirmDialog;
    'ds-chat-footer': DsChatFooter;
    'ds-consent-banner': DsConsentBanner;
    'ds-greet-input': DsGreetInput;
    'ds-welcome-hero': DsWelcomeHero;
    'ds-chat-panel': DsChatPanel;
    'ds-chat-status': DsChatStatus;
    'ds-chat-form': DsChatForm;
    'ds-welcome-card': DsWelcomeCard;
    'ds-greet-window': DsGreetWindow;
    'ds-chatbar': DsChatbar;
    'ds-image-cropper': DsImageCropper;
    'ds-chat-widget-layout': DsChatWidgetLayout;
  }
}
