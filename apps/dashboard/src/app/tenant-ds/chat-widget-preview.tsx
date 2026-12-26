'use client';

/**
 * Live preview of the chat widget's customisation, laid out as the old customisation form's: a
 * mock host page in a browser frame with the widget docked in its corner. It behaves like the
 * embed: the greeting arrives after its delay, the launcher (or the chat bar or card) opens the
 * chat window, the welcome card starts the conversation, messages can be sent (no one answers:
 * there is no chat backend here), the options menu, emoji picker, end-chat dialog and expand work,
 * and the chat closes from its header or with Escape. It follows `widget.ts` (the host page) and
 * `panel.ts` (the window) and uses the same Lit components (registered by /vendor/ds-lit.js) with
 * the tenant's published tokens, in light or dark, at a desktop or mobile width. The rules both
 * sides apply (the launcher label, the welcome heading, Escape) come from `@ds/embed/config`, and
 * an icon the registry does not have falls back inside the Lit components, as on the site;
 * e2e/chat-widget.spec.ts compares the preview with the real embed for the same settings.
 *
 * Editing a field shows the part it changes (`focus`): the greeting, the welcome card, the
 * conversation, a pre- or post-chat form, or the closed trigger (with a sample unread count while
 * a badge field is edited). `replay` starts the visit again.
 *
 * The chat backend's features (typing indicator, delivery ticks, calls, pre- and post-chat forms)
 * show here as they will on the site once the backend is connected; the embed's panel reads their
 * settings but does not show them yet. A call or a form's answers go nowhere.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DetailedHTMLProps, type HTMLAttributes, type RefObject } from 'react';
import { cn } from '@ds/react';
import { DesignSystemProvider } from '@ds/engine/react';
import {
  BADGE_DEFAULTS,
  CHATBAR_DEFAULTS,
  iconOverridesOf,
  isDismissKey,
  LAUNCHER_DEFAULTS,
  launcherLabel,
  LAYOUT_DEFAULTS,
  listItems,
  welcomeColorTokens,
  welcomeHeading,
  type EmbedWidget,
} from '@ds/embed/config';
import { cssVarName, type ColorMode, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';

type LitElementProps<T = object> = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & T;
/** A Lit event listener: React 19 adds `on<event name>` on a custom element with addEventListener. */
type On<D = unknown> = (event: CustomEvent<D>) => void;

// The Lit tags this preview renders besides those of preview.tsx.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'ds-chat-launcher': LitElementProps<{
        open?: boolean;
        label?: string;
        size?: string;
        shape?: string;
        ring?: string;
        'hide-on-open'?: boolean;
        'hover-dots'?: boolean;
        'data-flat'?: string;
        attention?: string;
        icon?: string;
        'open-icon'?: string;
        hint?: string;
        'hint-trigger'?: string;
        'hint-placement'?: string;
        'hint-arrow'?: boolean;
        'hint-tone'?: string;
        'hint-shape'?: string;
        'hint-size'?: string;
        'hint-outline'?: boolean;
        'hint-elevation'?: string;
        'icon-fill'?: boolean;
        unread?: number;
        'badge-placement'?: string;
        'badge-tone'?: string;
        'badge-pulse'?: boolean;
        'onds-open-change'?: On<{ open: boolean }>;
      }>;
      'ds-greet-window': LitElementProps<{
        open?: boolean;
        heading?: string;
        text?: string;
        icon?: string;
        'media-size'?: string;
        'media-align'?: string;
        'media-motion'?: string;
        'text-align'?: string;
        'dismiss-placement'?: string;
        input?: boolean;
        'input-layout'?: string;
        'input-placement'?: string;
        'input-delay'?: number;
        placeholder?: string;
        'onds-open'?: On;
        'onds-dismiss'?: On;
        'onds-greet-submit'?: On<{ text: string }>;
      }>;
      'ds-chatbar': LitElementProps<{
        layout?: string;
        open?: boolean;
        'cta-label'?: string;
        icon?: string;
        size?: string;
        shape?: string;
        tone?: string;
        align?: string;
        fill?: string;
        flat?: boolean;
        'hide-on-open'?: boolean;
        truncate?: boolean;
        'hover-zoom'?: boolean;
        attention?: string;
        unread?: number;
        'badge-placement'?: string;
        'badge-tone'?: string;
        'badge-pulse'?: boolean;
        'onds-open-change'?: On<{ open: boolean }>;
      }>;
      'ds-chat-panel': LitElementProps<{ open?: boolean; fill?: boolean; label?: string }>;
      'ds-chat-header': LitElementProps<{
        heading?: string;
        status?: string;
        presence?: string;
        expandable?: boolean;
        expanded?: boolean;
        'onds-close'?: On;
        'onds-expand-toggle'?: On<{ expanded: boolean }>;
      }>;
      'ds-welcome-card': LitElementProps<{
        'data-flat'?: string;
        heading?: string;
        description?: string;
        'start-heading'?: string;
        'start-label'?: string;
        'reply-time'?: string;
        layout?: string;
        fill?: string;
        align?: string;
        icon?: string;
        'heading-size'?: string;
        'start-icon'?: string;
        clamp?: boolean;
        avatars?: { name: string; src?: string }[];
        'avatars-label'?: string;
        'onds-start'?: On;
        'onds-close'?: On;
      }>;
      'ds-chat-form': LitElementProps<{ schema?: ChatFormSchema; 'onds-form-submit'?: On<{ formId: string; values: Record<string, string> }> }>;
      'ds-typing-indicator': LitElementProps<{ label?: string }>;
      'ds-chat-status': LitElementProps<{ state?: string; message?: string; 'onds-start-new'?: On }>;
      'ds-message-list': LitElementProps<{ label?: string }>;
      'ds-consent-banner': LitElementProps<{ 'onds-dismiss'?: On }>;
      'ds-quick-replies': LitElementProps<{ replies?: string[]; 'onds-quick-reply'?: On<{ value: string }> }>;
      'ds-chat-composer': LitElementProps<{
        placeholder?: string;
        'send-icon'?: string;
        'max-length'?: number;
        attachments?: boolean;
        emoji?: boolean;
        'emoji-open'?: boolean;
        'onds-send'?: On<{ text: string }>;
        'onds-attach'?: On;
        'onds-emoji-toggle'?: On;
      }>;
      'ds-menu': LitElementProps<{ open?: boolean; label?: string; 'onds-close'?: On; 'onds-select'?: On<{ value: string }> }>;
      'ds-menu-item': LitElementProps<{ value?: string }>;
      'ds-emoji-picker': LitElementProps<{ open?: boolean; 'onds-close'?: On; 'onds-emoji'?: On<{ emoji: string }> }>;
      'ds-confirm-dialog': LitElementProps<{
        open?: boolean;
        heading?: string;
        message?: string;
        'confirm-label'?: string;
        'cancel-label'?: string;
        'onds-confirm'?: On;
        'onds-cancel'?: On;
      }>;
      'ds-icon-button': LitElementProps<{ variant?: string; label?: string; expanded?: boolean }>;
      'ds-icon': LitElementProps<{ name?: string }>;
      'ds-chat-footer': LitElementProps;
    }
  }
}

/** `ds-chat-form`'s schema (the fields the form shows), as `@ds/lit` defines it. */
interface ChatFormSchema {
  id: string;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  fields: { name: string; label: string; type: 'text' | 'email' | 'select' | 'textarea'; required?: boolean; placeholder?: string; options?: string[] }[];
}

export const previewDevices = ['desktop', 'mobile'] as const;
export type PreviewDevice = (typeof previewDevices)[number];
/** The part of the widget a field changes, which the preview then shows. */
export type PreviewArea = 'closed' | 'greeting' | 'welcome' | 'chat' | 'prechat' | 'postchat';

/** The part of the widget the field with this dataset name changes. */
export function previewAreaOf(key: string): PreviewArea {
  if (key.startsWith('greet')) return 'greeting';
  if (key.startsWith('welcome')) return 'welcome';
  if (key === 'prechat' || key === 'postchat') return key;
  if (key === 'trigger' || key === 'corner' || ['hint', 'launcher', 'chatbar', 'badge'].some((group) => key.startsWith(group))) return 'closed';
  return 'chat';
}

/** The settings for the chat backend's features: the panel shows them once the backend is connected. */
export const backendKeys: readonly string[] = ['typingIndicator', 'deliveryTicks', 'voiceCall', 'videoCall', 'prechat', 'postchat'];

/** The unread count the preview shows while a badge field is edited (the real count comes from the chat backend). */
const SAMPLE_UNREAD = 2;

type Greeting = NonNullable<EmbedWidget['greeting']>;
type View = 'welcome' | 'prechat' | 'chat' | 'postchat' | 'closed';
type Overlay = '' | 'options' | 'attach' | 'emoji';
interface Message {
  id: number;
  sender: 'own' | 'other' | 'system';
  author: string;
  text: string;
  time: string;
}

// As the embed's panel (panel.ts).
const AGENT_GREETING = 'Hi! How can we help you today?';
/** The forms the chat backend will choose; these show what the pre- and post-chat forms look like. */
const PRECHAT_FORM: ChatFormSchema = {
  id: 'prechat',
  title: 'Before we start',
  subtitle: 'Tell us a little about you so we can help faster.',
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
  ],
};
const POSTCHAT_FORM: ChatFormSchema = {
  id: 'postchat',
  title: 'How did we do?',
  subtitle: 'Your feedback helps us improve.',
  submitLabel: 'Send feedback',
  fields: [
    { name: 'rating', label: 'Rating', type: 'select', required: true, placeholder: 'Choose a rating', options: ['Excellent', 'Good', 'Okay', 'Poor'] },
    { name: 'comment', label: 'Comments', type: 'textarea' },
  ],
};
const presenceText = { online: 'Online', away: 'Away', busy: 'Busy', offline: 'Offline' } as const;
const time = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** The visit's state: what the visitor has done on the page and in the chat window. */
function useVisit(widget: EmbedWidget, greeting: Greeting | undefined, focus: PreviewFocus | undefined, replay: number) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('welcome');
  const [messages, setMessages] = useState<Message[]>([]);
  /** The suggested replies are offered (until the visitor sends a message); which ones is the live setting. */
  const [repliesShown, setRepliesShown] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>('');
  const [expanded, setExpanded] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [consentDismissed, setConsentDismissed] = useState(false);
  /** The visitor sent the post-chat form: the ended chat thanks them. */
  const [feedback, setFeedback] = useState(false);
  const [greetingDue, setGreetingDue] = useState(false);
  const [greetingRetired, setGreetingRetired] = useState(false);
  /** The chat has been opened once: the launcher's hint is retired. */
  const [opened, setOpened] = useState(false);
  /** Counts visits: the trigger is a new element in each (a page load in the embed). */
  const [visitKey, setVisitKey] = useState(0);
  const nextId = useRef(0);
  const { chat } = widget;
  const trigger = (widget.layout ?? LAYOUT_DEFAULTS).trigger;
  // Read by the handlers below, which run after a render.
  const seeded = useRef(false);
  seeded.current = messages.length > 0;

  const push = useCallback((message: Omit<Message, 'id' | 'time'>) => setMessages((list) => [...list, { ...message, id: nextId.current++, time: time() }]), []);
  // As the panel: the agent's first message and the suggested replies, once per conversation.
  const beginChat = useCallback(() => {
    if (!seeded.current) {
      seeded.current = true;
      push({ sender: 'other', author: chat.agentName, text: AGENT_GREETING });
      setRepliesShown(true);
    }
    setOverlay('');
    setView('chat');
  }, [chat.agentName, push]);
  // The pre-chat form first, when there is one and the conversation has not started.
  const startChat = useCallback(() => {
    if (chat.prechat && !seeded.current) {
      setOverlay('');
      setView('prechat');
    } else beginChat();
  }, [chat.prechat, beginChat]);
  const send = (text: string) => {
    if (!text.trim()) return;
    push({ sender: 'own', author: 'You', text });
    setRepliesShown(false);
  };
  /** As the embed on opening: the hint and the greeting are retired (the greeting would take the window's room). */
  const show = () => {
    setOpen(true);
    setOpened(true);
    setGreetingRetired(true);
  };
  const openChat = () => {
    show();
    if (!chat.welcome && view === 'welcome') startChat();
  };
  const closeChat = () => {
    setOpen(false);
    setOverlay('');
  };
  const restartChat = () => {
    setMessages([]);
    seeded.current = false;
    setRepliesShown(false);
    setExpanded(false);
    setConsentDismissed(false);
    setFeedback(false);
    if (chat.welcome) setView('welcome');
    else startChat();
  };

  // The greeting arrives after its delay (again on Replay).
  const delay = greeting?.delay ?? 0;
  useEffect(() => {
    setGreetingDue(false);
    const timer = setTimeout(() => setGreetingDue(true), delay * 1000);
    return () => clearTimeout(timer);
  }, [replay, delay]);

  /** A new visit: the closed widget, no conversation, the hint and the greeting back. */
  const newVisit = () => {
    setOpen(false);
    setOpened(false);
    setView('welcome');
    setMessages([]);
    seeded.current = false;
    setRepliesShown(false);
    setOverlay('');
    setExpanded(false);
    setConfirmOpen(false);
    setConsentDismissed(false);
    setFeedback(false);
    setGreetingRetired(false);
    setVisitKey((k) => k + 1);
  };

  // Replay, or another trigger (a different widget): a new visit.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    newVisit();
  }, [replay, trigger]);

  // An edited field: show the part it changes.
  const lastArea = useRef<PreviewArea | undefined>(undefined);
  useEffect(() => {
    if (!focus) return;
    const previous = lastArea.current;
    lastArea.current = focus.area;
    setOverlay('');
    setConfirmOpen(false);
    switch (focus.area) {
      case 'closed':
        setOpen(false);
        break;
      case 'greeting':
        // The greeting is seen before the chat is opened: a new visit, with the greeting already due. Typing on in
        // the greeting's fields keeps that visit while the greeting is still showing (no new launcher per keystroke).
        if (previous !== 'greeting' || open || greetingRetired) newVisit();
        setGreetingDue(true);
        break;
      case 'welcome':
        show();
        setView('welcome');
        break;
      case 'chat':
        show();
        if (view !== 'chat') beginChat();
        break;
      case 'prechat':
        show();
        if (chat.prechat) setView('prechat');
        else beginChat();
        break;
      case 'postchat':
        show();
        setView(chat.postchat ? 'postchat' : 'closed');
        break;
    }
    // Only a new edit moves the preview, not the visit's own changes.
  }, [focus?.n]);

  return {
    visitKey,
    open,
    view: chat.welcome || view !== 'welcome' ? view : 'chat',
    messages,
    replies: repliesShown ? listItems(chat.quickReplies) : [],
    overlay,
    expanded,
    confirmOpen,
    consentDismissed,
    feedback,
    greetingShown: greetingDue && !open,
    greetingRetired,
    hintShown: !opened,
    openChat,
    closeChat,
    toggle: (next: boolean) => (next ? openChat() : closeChat()),
    startChat,
    beginChat,
    send,
    restartChat,
    setExpanded,
    toggleOverlay: (next: Exclude<Overlay, ''>) => setOverlay((o) => (o === next ? '' : next)),
    closeOverlay: () => setOverlay(''),
    dismissConsent: () => setConsentDismissed(true),
    dismissGreeting: () => setGreetingRetired(true),
    // As the embed: a first message typed in the greeting goes straight into the conversation.
    greetSubmit: (text: string) => {
      openChat();
      beginChat();
      send(text);
    },
    sendFeedback: () => {
      setFeedback(true);
      setView('closed');
    },
    call: (kind: 'Voice' | 'Video') => push({ sender: 'system', author: '', text: `${kind} calls need the chat backend; the preview does not place them` }),
    askEndChat: () => setConfirmOpen(true),
    cancelEndChat: () => setConfirmOpen(false),
    endChat: () => {
      setConfirmOpen(false);
      push({ sender: 'system', author: '', text: 'You ended the chat' });
      setOverlay('');
      setView(chat.postchat ? 'postchat' : 'closed');
    },
    pictureRefused: () => push({ sender: 'system', author: '', text: 'Pictures are sent from your site; the preview does not send them' }),
  };
}

type Visit = ReturnType<typeof useVisit>;

/** The last edited field: the part of the widget it changes, its dataset name, and a count of edits. */
export interface PreviewFocus {
  area: PreviewArea;
  key?: string;
  n: number;
}

/** The conversation as plain text, saved by the browser (as the embed's transcript). */
function downloadTranscript(messages: readonly Message[]) {
  const lines = messages.map((m) => (m.sender === 'system' ? `— ${m.text}` : `[${m.time}] ${m.author}: ${m.text}`));
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'chat-transcript.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** The chat window as the panel shows it: the welcome card, the conversation, or the ended chat. */
/** The welcome card's own colours in `mode` as its custom properties (none: the design system's), as the panel sets them. */
function welcomeStyle(widget: EmbedWidget, mode: ColorMode): Record<string, string> | undefined {
  const properties = Object.entries(welcomeColorTokens(widget.chat, mode)).flatMap(([name, value]) => (value ? [[cssVarName(name), value] as const] : []));
  return properties.length ? Object.fromEntries(properties) : undefined;
}

function ChatWindow({
  widget,
  visit,
  compact,
  mode,
}: Readonly<{ widget: EmbedWidget; visit: Visit; /** A phone: no expand. */ compact: boolean; mode: ColorMode }>) {
  const { chat } = widget;
  const chatting = visit.view === 'chat';
  const status = chatting && chat.presence !== 'none' ? `${chat.agentName} · ${presenceText[chat.presence]}` : '';
  const optionsMenu = chat.transcript || chat.endChat;
  const composer = useRef<HTMLElement & { insertText?: (text: string) => void }>(null);
  const photos = listItems(chat.welcomeTeamPhotos);
  const team = listItems(chat.welcomeTeam).map((name, i) => (photos[i] ? { name, src: photos[i] } : { name }));
  // The agent "types" after each of the visitor's messages (no one answers here).
  const typing = chat.typingIndicator && visit.messages.at(-1)?.sender === 'own';
  const callButton = (kind: 'Voice' | 'Video') => (
    <ds-icon-button slot="actions" variant="subtle" label={`${kind} call`} onClick={() => visit.call(kind)} suppressHydrationWarning>
      <ds-icon name={kind === 'Voice' ? 'phone' : 'video'} suppressHydrationWarning />
    </ds-icon-button>
  );
  return (
    <>
      <ds-chat-panel open fill label={chat.brand} className="min-h-0 flex-auto" suppressHydrationWarning>
        {visit.view === 'welcome' || visit.view === 'prechat' ? null : (
          <ds-chat-header
            slot="header"
            heading={chat.brand}
            status={status}
            presence={status ? chat.presence : ''}
            expandable={chat.expandable && !compact}
            expanded={visit.expanded}
            onds-close={visit.closeChat}
            onds-expand-toggle={(e) => visit.setExpanded(e.detail.expanded)}
            suppressHydrationWarning
          >
            {chatting && chat.voiceCall ? callButton('Voice') : null}
            {chatting && chat.videoCall ? callButton('Video') : null}
            {chatting && optionsMenu ? (
              <ds-icon-button
                slot="actions"
                variant="subtle"
                label="Chat options"
                expanded={visit.overlay === 'options'}
                onClick={() => visit.toggleOverlay('options')}
                suppressHydrationWarning
              >
                <ds-icon name="more-horizontal" suppressHydrationWarning />
              </ds-icon-button>
            ) : null}
          </ds-chat-header>
        )}
        {visit.view === 'welcome' ? (
          <ds-welcome-card
            data-flat={chat.windowFlat ? '' : undefined}
            heading={welcomeHeading(chat.welcomeHeading)}
            description={chat.welcomeDescription}
            start-heading={chat.welcomeStartHeading}
            start-label={chat.welcomeStartLabel}
            reply-time={chat.welcomeReplyTime}
            layout={chat.welcomeLayout}
            fill={chat.welcomeFill}
            style={welcomeStyle(widget, mode)}
            align={chat.welcomeAlign}
            icon={chat.welcomeIcon}
            heading-size={chat.welcomeHeadingSize}
            start-icon={chat.welcomeStartIcon}
            clamp={chat.welcomeClamp}
            avatars={team}
            avatars-label={team.length ? `${chat.brand} team` : ''}
            onds-start={visit.startChat}
            onds-close={visit.closeChat}
            suppressHydrationWarning
          >
            {chat.welcomeLogo ? <img slot="logo" src={chat.welcomeLogo} alt={`${chat.brand} logo`} /> : null}
          </ds-welcome-card>
        ) : visit.view === 'prechat' || visit.view === 'postchat' ? (
          <ds-chat-form
            // A new element per form: each starts empty.
            key={visit.view}
            schema={visit.view === 'prechat' ? PRECHAT_FORM : POSTCHAT_FORM}
            onds-form-submit={visit.view === 'prechat' ? visit.beginChat : visit.sendFeedback}
            suppressHydrationWarning
          />
        ) : visit.view === 'closed' ? (
          <ds-chat-status state="closed" message={visit.feedback ? 'Thanks for your feedback.' : ''} onds-start-new={visit.restartChat} suppressHydrationWarning />
        ) : (
          <ds-message-list label="Conversation" suppressHydrationWarning>
            {chat.consent && !visit.consentDismissed ? (
              <ds-consent-banner onds-dismiss={visit.dismissConsent} suppressHydrationWarning>
                <span>{chat.consent}</span>
              </ds-consent-banner>
            ) : null}
            {visit.messages.map((m) => (
              <ds-message-bubble
                key={m.id}
                sender={m.sender}
                author={m.author}
                time={m.sender === 'system' ? '' : m.time}
                delivery={chat.deliveryTicks && m.sender === 'own' ? 'sent' : ''}
                suppressHydrationWarning
              >
                {m.text}
              </ds-message-bubble>
            ))}
            {typing ? <ds-typing-indicator label={`${chat.agentName} is typing`} suppressHydrationWarning /> : null}
          </ds-message-list>
        )}
        {visit.overlay === 'options' ? (
          <ds-menu
            slot="header-overlay"
            open
            label="Chat options"
            onds-close={visit.closeOverlay}
            onds-select={(e) => (e.detail.value === 'transcript' ? downloadTranscript(visit.messages) : visit.askEndChat())}
            suppressHydrationWarning
          >
            {chat.transcript ? (
              <ds-menu-item value="transcript" suppressHydrationWarning>
                <ds-icon slot="icon" name="download" suppressHydrationWarning />
                Download transcript
              </ds-menu-item>
            ) : null}
            {chat.endChat ? (
              <ds-menu-item value="end" suppressHydrationWarning>
                <ds-icon slot="icon" name="power" suppressHydrationWarning />
                End chat
              </ds-menu-item>
            ) : null}
          </ds-menu>
        ) : null}
        {visit.overlay === 'attach' ? (
          <ds-menu slot="overlay" open label="Attach" onds-close={visit.closeOverlay} onds-select={visit.pictureRefused} suppressHydrationWarning>
            <ds-menu-item value="image" suppressHydrationWarning>
              <ds-icon slot="icon" name="image" suppressHydrationWarning />
              Send an image
            </ds-menu-item>
          </ds-menu>
        ) : null}
        {visit.overlay === 'emoji' ? (
          <ds-emoji-picker
            slot="overlay"
            open
            onds-close={visit.closeOverlay}
            onds-emoji={(e) => {
              visit.closeOverlay();
              composer.current?.insertText?.(e.detail.emoji);
            }}
            suppressHydrationWarning
          />
        ) : null}
        {chatting && visit.replies.length ? (
          <ds-quick-replies slot="composer" className="chat-replies" replies={visit.replies} onds-quick-reply={(e) => visit.send(e.detail.value)} suppressHydrationWarning />
        ) : null}
        {chatting ? (
          <ds-chat-composer
            ref={composer}
            slot="composer"
            placeholder={chat.placeholder}
            send-icon={chat.sendIcon}
            {...(chat.maxLength ? { 'max-length': chat.maxLength } : {})}
            attachments={chat.attachments}
            emoji={chat.emoji}
            emoji-open={visit.overlay === 'emoji'}
            onds-send={(e) => visit.send(e.detail.text)}
            onds-attach={() => visit.toggleOverlay('attach')}
            onds-emoji-toggle={() => visit.toggleOverlay('emoji')}
            suppressHydrationWarning
          />
        ) : null}
        {chat.poweredBy ? (
          <ds-chat-footer slot="footer" suppressHydrationWarning>
            Powered by{' '}
            {chat.poweredByLink ? (
              <a href={chat.poweredByLink} target="_blank" rel="noopener noreferrer">
                {chat.poweredBy}
              </a>
            ) : (
              chat.poweredBy
            )}
          </ds-chat-footer>
        ) : null}
      </ds-chat-panel>
      <ds-confirm-dialog
        open={visit.confirmOpen}
        heading={chat.endChatConfirmLabel}
        message={chat.endChatMessage}
        confirm-label={chat.endChatConfirmLabel}
        cancel-label={chat.endChatCancelLabel}
        onds-confirm={visit.endChat}
        onds-cancel={visit.cancelEndChat}
        suppressHydrationWarning
      />
    </>
  );
}

/** The greeting, as the embed shows it next to the closed trigger. */
function GreetingCard({ greeting, open, visit, sample }: Readonly<{ greeting: Greeting; open: boolean; visit: Visit; sample: boolean }>) {
  return (
    <ds-greet-window
      open={open}
      heading={greeting.heading}
      text={greeting.text}
      icon={greeting.icon}
      media-size={greeting.mediaSize}
      media-align={greeting.mediaAlign}
      media-motion={greeting.mediaMotion}
      text-align={greeting.textAlign}
      dismiss-placement={greeting.dismissPlacement}
      input={greeting.input}
      input-layout={greeting.inputLayout}
      input-placement={greeting.inputPlacement}
      input-delay={greeting.inputDelay}
      placeholder={greeting.placeholder}
      onds-open={visit.openChat}
      onds-dismiss={visit.dismissGreeting}
      onds-greet-submit={(e) => visit.greetSubmit(e.detail.text)}
      // As the embed: a closed greeting is invisible and must not catch clicks meant for the page.
      className={open ? undefined : 'pointer-events-none'}
      data-testid="chat-preview-greeting"
      data-sample={sample || undefined}
      suppressHydrationWarning
    >
      {greeting.image ? <img slot="media" src={greeting.image} alt="" /> : null}
    </ds-greet-window>
  );
}

/**
 * How the dock stacks for each corner, as the loader's `.dock`: it covers the page inset by the
 * margin, the trigger in the corner and the window or greeting next to it (below it in the top corners).
 */
const cornerClass: Record<NonNullable<EmbedWidget['layout']>['corner'], string> = {
  end: 'flex-col items-end',
  start: 'flex-col items-start',
  'top-end': 'flex-col-reverse items-end',
  'top-start': 'flex-col-reverse items-start',
};

/** The widget docked in the page's corner: the window or the greeting next to the trigger. */
function Dock({
  widget,
  visit,
  greeting,
  sample,
  zoom,
  compact,
  unread,
  mode,
}: Readonly<{
  widget: EmbedWidget;
  visit: Visit;
  greeting?: Greeting;
  sample: boolean;
  /** Over the page's zoom. */
  zoom: number;
  /** A phone-sized screen, as the embed's. */
  compact: boolean;
  /** The unread count on the closed trigger (a sample: the real one comes from the chat backend). */
  unread: number;
  mode: ColorMode;
}>) {
  const { layout = LAYOUT_DEFAULTS, chat } = widget;
  // A listener on the dock, not an `onKeyDown` on it: the dock is no control, it only watches the keys of what is inside.
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = dock.current;
    if (!element) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // As the embed: Escape closes a popup first, then the chat (dialogs and menus handle their own).
      if (!isDismissKey(event) || event.defaultPrevented || visit.confirmOpen) return;
      if (visit.overlay) visit.closeOverlay();
      else if (visit.open) visit.closeChat();
    };
    element.addEventListener('keydown', onKeyDown);
    return () => element.removeEventListener('keydown', onKeyDown);
  });
  return (
    <div
      ref={dock}
      // As the embed: the margins, smaller on a phone, where the open window fills the screen.
      className={cn(
        'pointer-events-none absolute flex justify-end gap-m *:pointer-events-auto',
        compact ? (visit.open ? 'inset-0' : 'inset-m') : 'inset-xxl',
        cornerClass[layout.corner],
      )}
      style={zoom === 1 ? undefined : { zoom }}
      data-testid="chat-preview-dock"
      data-corner={layout.corner}
      data-compact={compact ? '' : undefined}
    >
      {visit.open ? (
        // As the loader's frame: its size, shrinking to fit a short page (the trigger keeps its own) and a narrow one.
        <div
          className={cn(
            'flex min-h-0 max-w-full flex-col',
            compact ? 'chat-window-compact flex-1 self-stretch' : cn('chat-window', visit.expanded && 'chat-window-large'),
          )}
          data-testid="chat-preview-window"
          data-view={visit.view}
          data-flat={chat.windowFlat ? '' : undefined}
        >
          <ChatWindow widget={widget} visit={visit} compact={compact} mode={mode} />
        </div>
      ) : null}
      {greeting && !visit.greetingRetired ? <GreetingCard greeting={greeting} open={visit.greetingShown} visit={visit} sample={sample} /> : null}
      {/* Under the open window on a phone, as the embed hides it (kept, not remounted). */}
      <div className={cn('contents', compact && visit.open && 'hidden')}>
        {layout.trigger === 'launcher' ? (
          <Launcher widget={widget} visit={visit} unread={unread} label={launcherLabel(chat.brand)} />
        ) : (
          <Chatbar widget={widget} visit={visit} unread={unread} card={layout.trigger === 'chatcard'} />
        )}
      </div>
    </div>
  );
}

function Launcher({ widget, visit, unread, label }: Readonly<{ widget: EmbedWidget; visit: Visit; unread: number; label: string }>) {
  const { hint, launcher = LAUNCHER_DEFAULTS, badge = BADGE_DEFAULTS } = widget;
  return (
    <ds-chat-launcher
      // A new element when the motion changes and in each visit, so the preview plays it again (the embed plays it once, after load).
      key={`${launcher.attention}-${visit.visitKey}`}
      open={visit.open}
      label={label}
      size={launcher.size}
      shape={launcher.shape}
      ring={launcher.ring}
      hide-on-open={launcher.hideOnOpen}
      hover-dots={launcher.hoverDots}
      data-flat={launcher.flat ? '' : undefined}
      attention={launcher.attention}
      icon={launcher.icon}
      open-icon={launcher.openIcon}
      // As the embed: the hint is retired once the chat has been opened.
      hint={visit.hintShown ? (hint?.text ?? '') : ''}
      hint-trigger={hint?.trigger}
      hint-placement={hint?.placement}
      hint-arrow={hint?.arrow}
      hint-tone={hint?.tone}
      hint-shape={hint?.shape}
      hint-size={hint?.size}
      hint-outline={hint?.outline}
      hint-elevation={hint?.elevation}
      icon-fill={launcher.iconFill}
      unread={unread}
      badge-placement={badge.placement}
      badge-tone={badge.tone}
      badge-pulse={badge.pulse}
      onds-open-change={(e) => visit.toggle(e.detail.open)}
      data-testid="chat-preview-launcher"
      suppressHydrationWarning
    >
      {launcher.image ? <img slot="icon" src={launcher.image} alt="" /> : null}
    </ds-chat-launcher>
  );
}

/** The chat bar, or the chat card (it collapses to the bar by itself once the chat has been opened and closed). */
function Chatbar({ widget, visit, unread, card }: Readonly<{ widget: EmbedWidget; visit: Visit; unread: number; card: boolean }>) {
  const chatbar = widget.chatbar ?? CHATBAR_DEFAULTS;
  const badge = widget.badge ?? BADGE_DEFAULTS;
  return (
    <ds-chatbar
      // A new element when the layout or the motion changes and in each visit: a collapsed card stays the bar, which a changed attribute would not undo, and the preview plays the motion again.
      key={`${card ? 'card' : 'bar'}-${chatbar.attention}-${visit.visitKey}`}
      layout={card ? 'card' : 'bar'}
      open={visit.open}
      cta-label={chatbar.cta}
      icon={chatbar.icon}
      size={chatbar.size}
      shape={chatbar.shape}
      tone={chatbar.tone}
      align={chatbar.align}
      fill={chatbar.fill}
      flat={chatbar.flat}
      hide-on-open={chatbar.hideOnOpen}
      truncate={chatbar.truncate}
      hover-zoom={chatbar.hoverZoom}
      attention={chatbar.attention}
      unread={unread}
      badge-placement={badge.placement}
      badge-tone={badge.tone}
      badge-pulse={badge.pulse}
      onds-open-change={(e) => visit.toggle(e.detail.open)}
      data-testid="chat-preview-chatbar"
      suppressHydrationWarning
    >
      {chatbar.text}
      {card && chatbar.cardText ? <span slot="text">{chatbar.cardText}</span> : null}
      {chatbar.image ? <img slot="icon" src={chatbar.image} alt="" /> : null}
    </ds-chatbar>
  );
}

/** A stand-in for the tenant's own site, drawn with its design system's neutral tokens. */
function HostPage({ device, zoom }: Readonly<{ device: PreviewDevice; /** Over the frame's zoom, as the widget's. */ zoom: number }>) {
  return (
    <div className="flex flex-col gap-xl p-l text-foreground-1" style={zoom === 1 ? undefined : { zoom }} aria-hidden="true">
      <div className="flex items-center justify-between gap-m">
        <span className="font-semibold">Your company</span>
        {device === 'desktop' ? (
          <span className="flex gap-l text-300 text-foreground-2">
            <span>Solutions</span>
            <span>Pricing</span>
            <span>About</span>
          </span>
        ) : null}
        <span className="rounded-control bg-brand px-m py-xs text-300 text-on-brand">Get started</span>
      </div>
      <div className="flex max-w-md flex-col gap-s">
        <span className="text-600 font-bold">Your website</span>
        <span className="text-300 text-foreground-2">The chat widget sits in the corner of every page of your site.</span>
      </div>
      <div className={cn('grid gap-m', device === 'desktop' ? 'grid-cols-3' : 'grid-cols-1')}>
        {['Features', 'Customers', 'Support'].map((name) => (
          <div key={name} className="flex flex-col gap-xs rounded-surface border-thin border-stroke-2 bg-surface-card p-m">
            <span className="font-semibold">{name}</span>
            <span className="text-200 text-foreground-3">Sample page content.</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ChatWidgetPreviewProps {
  system: DesignSystem;
  widget: EmbedWidget;
  /**
   * The greeting with sample copy, shown while its fields are edited and the settings have no heading
   * or text (so no greeting on the site). Never with the chat card.
   */
  sampleGreeting?: Greeting;
  /** The last edited field: its part of the widget and its name; `n` counts edits. */
  focus?: PreviewFocus;
  /** Counts Replay presses: each starts a new visit. */
  replay: number;
  mode: ColorMode;
  device: PreviewDevice;
  /** Zoom, 0.5 to 1.5, or `fit`: as large as fits the window's height, up to 100 %. */
  zoom: number | 'fit';
  /** The zoom in use (what `fit` came to). */
  onScale?: (scale: number) => void;
}

/** The smallest scale the widget is drawn at in the preview, however small its page. */
const WIDGET_MIN = 0.75;

/**
 * The smallest zoom `fit` goes down to. Low: the widget and the sample page are drawn at
 * WIDGET_MIN however small the frame, so even a short window shows the whole preview legibly.
 */
const MIN_FIT = 0.25;

/**
 * The zoom at which the whole frame fits in the window below its top, so it is in view all the
 * time (the page is pinned to the window and only the form scrolls), less the room under it. Only the preview is scaled (CSS `zoom` on its
 * frame): the widget on a site never is. Undefined until measured (on the server too), measured
 * before the first paint in the browser.
 */
function useFitScale(frameRef: RefObject<HTMLDivElement | null>, on: boolean): number | undefined {
  const [scale, setScale] = useState<number>();
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!on || !frame) return;
    // The page pinned to the window (a wide one: only the form scrolls) holds the frame where it is.
    let pinned: HTMLElement | null = frame.parentElement;
    while (pinned && getComputedStyle(pinned).position !== 'fixed') pinned = pinned.parentElement;
    const shell = frame.parentElement!;
    const measure = () => {
      const rect = frame.getBoundingClientRect();
      const natural = rect.height / (Number(getComputedStyle(frame).zoom) || 1);
      // Pinned, the frame never moves: below its top. Otherwise (a narrow window: the preview below
      // the form, the page scrolling) the whole window's height.
      const top = pinned ? rect.top : 0;
      const shellStyle = getComputedStyle(shell);
      // Under the frame: the shell's padding and border, and as much again as a margin.
      const below = 2 * (Number.parseFloat(shellStyle.paddingBlockEnd) + Number.parseFloat(shellStyle.borderBlockEndWidth));
      const fit = Math.min(1, Math.max(MIN_FIT, (innerHeight - top - below) / natural));
      setScale((s) => (s !== undefined && Math.abs(s - fit) < 0.005 ? s : Math.round(fit * 100) / 100));
    };
    measure();
    // The notes above the frame come and go; the window resizes.
    const observer = new ResizeObserver(measure);
    observer.observe(pinned ?? shell);
    // The frame's own size changes with the device (a phone is shorter than the laptop screen).
    observer.observe(frame);
    addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      removeEventListener('resize', measure);
    };
  }, [frameRef, on]);
  return scale;
}

export function ChatWidgetPreview({ system, widget, sampleGreeting, focus, replay, mode, device, zoom, onScale }: Readonly<ChatWidgetPreviewProps>) {
  const systems = useMemo(() => [system], [system]);
  const frameRef = useRef<HTMLDivElement>(null);
  const fitted = useFitScale(frameRef, zoom === 'fit');
  // Hidden until fit is measured, so a reload never flashes the preview at full size first.
  const scale = zoom === 'fit' ? fitted : zoom;
  useEffect(() => {
    if (scale !== undefined) onScale?.(scale);
  }, [scale, onScale]);
  // The widget is drawn at WIDGET_MIN at least, larger than a page scaled further down, so its copy
  // stays legible; its window shrinks to the page's height as on a short screen.
  // A phone is scaled as one (its own size is a real phone's), never with the widget enlarged in it.
  const phone = device === 'mobile';
  const widgetZoom = !phone && scale !== undefined && scale < WIDGET_MIN ? Math.round((WIDGET_MIN / scale) * 100) / 100 : 1;
  const card = (widget.layout ?? LAYOUT_DEFAULTS).trigger === 'chatcard';
  const showSample = !widget.greeting && focus?.area === 'greeting';
  // The embed never shows the greeting with the chat card: the card takes its place.
  const greeting = card ? undefined : (widget.greeting ?? (showSample ? sampleGreeting : undefined));
  const visit = useVisit(widget, greeting, focus, replay);
  // The icon settings replace icons everywhere in the preview, as `data-icon-*` do on the site (the library keeps them in one place).
  const iconOverrides = JSON.stringify(iconOverridesOf(widget.chat));
  useEffect(() => {
    let current = true;
    void customElements.whenDefined('ds-icon').then(() => {
      if (current) (window as unknown as { dsSetIconOverrides?: (icons: Record<string, string>) => void }).dsSetIconOverrides?.(JSON.parse(iconOverrides) as Record<string, string>);
    });
    return () => {
      current = false;
    };
  }, [iconOverrides]);
  // A badge field shows a sample count on the closed trigger.
  const sampleUnread = focus?.key?.startsWith('badge') ?? false;
  const note =
    card && focus?.area === 'greeting'
      ? 'The greeting is not shown with the chat card: the card takes its place. Choose the launcher or the chat bar to show it.'
      : showSample
        ? 'Sample copy: add a heading or text to show the greeting on your site.'
        : sampleUnread
          ? 'Sample count: the unread count on your site comes from the chat backend.'
          : focus?.key && backendKeys.includes(focus.key)
            ? 'Needs the chat backend: shown here as it will look; your site shows it once the backend is connected.'
            : '';
  return (
    <section aria-label="Chat widget preview" className="flex min-w-0 flex-col gap-s" data-testid="chat-preview">
      {note ? (
        <p className="text-300 text-foreground-2" data-testid="chat-preview-note">
          {note}
        </p>
      ) : null}
      <div className="overflow-auto rounded-surface border-thin border-stroke-2 bg-background-3 p-m">
        <div
          className={cn('mx-auto flex flex-col overflow-hidden rounded-surface border-thin border-stroke-2 shadow-8', phone ? 'w-fit' : 'w-full', scale === undefined && 'invisible')}
          ref={frameRef}
          style={scale === undefined ? undefined : { zoom: scale }}
          data-testid="chat-preview-frame"
          data-device={device}
        >
          <div className="flex items-center gap-m border-b-thin border-stroke-2 bg-background-2 px-m py-s" aria-hidden="true">
            <span className="flex gap-xs">
              {[0, 1, 2].map((dot) => (
                <span key={dot} className="size-s rounded-circular bg-background-3" />
              ))}
            </span>
            <span className="flex-1 truncate rounded-circular bg-background-1 px-m py-xxs text-200 text-foreground-2">yourcompany.com</span>
          </div>
          <DesignSystemProvider scope="local" systems={systems} system={system.manifest.id} mode={mode}>
            {/* A laptop screen tall enough for the window at its full size above the trigger, or a phone's. */}
            <div className={cn('relative overflow-hidden bg-surface-canvas', phone ? 'chat-phone' : 'h-200')}>
              <HostPage device={device} zoom={widgetZoom} />
              <Dock widget={widget} visit={visit} greeting={greeting} sample={showSample} zoom={widgetZoom} compact={phone} unread={sampleUnread ? SAMPLE_UNREAD : 0} mode={mode} />
            </div>
          </DesignSystemProvider>
        </div>
      </div>
    </section>
  );
}
