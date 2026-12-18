import type { ArgTypes, Meta, StoryObj } from '@storybook/web-components-vite';
import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { useArgs } from 'storybook/preview-api';
import { withActions } from 'storybook/actions/decorator';
import { expect, userEvent, waitFor } from 'storybook/test';
import type {
  AttentionMotion,
  BadgeTone,
  ChatFormSchema,
  ComposerSendIcon,
  CropDetail,
  DsChatComposer,
  GreetDismissPlacement,
  GreetInputLayout,
  GreetInputPlacement,
  GreetMediaAlign,
  GreetMediaSize,
  GreetTextAlign,
  IconName,
  ChatbarAlign,
  ChatbarFill,
  ChatbarShape,
  ChatbarSize,
  ChatbarTone,
  LauncherBadgePlacement,
  LauncherOpenIcon,
  LauncherHintTrigger,
  LauncherRing,
  LauncherShape,
  LauncherSize,
  MessageDelivery,
  MessageSender,
  Presence,
  TooltipElevation,
  TooltipPlacement,
  TooltipShape,
  TooltipSize,
  TooltipTone,
  WelcomeCardFill,
  WelcomeCardLayout,
  WelcomeHeroAlign,
  WelcomeHeroHeadingSize,
  WidgetCorner,
} from '../../index.ts';
import { iconNames } from '../../index.ts';
import { BRAND_GRADIENT_CLASS, brandGradientArgTypes, previewBrandGradient, type BrandGradientArgs } from '../../../.storybook/brand-gradient.ts';
import { previewWelcomeColors, WELCOME_COLORS_CLASS, welcomeColorArgTypes, type WelcomeColorArgs } from '../../../.storybook/welcome-colors.ts';
import { findByRole, host, spyOn } from '../../../.storybook/play.ts';

/**
 * The whole chat widget, assembled from the design system's components the way a chat
 * product would: this story's small demo element holds the state (what the product's
 * store does) and the components only render it and report events. A mock agent
 * answers; there is no network.
 *
 * Flow: greeting → launcher → welcome card → pre-chat form → conversation (typing,
 * delivery ticks, quick replies, emoji, attach → crop, calls) → header menu → end chat
 * (confirm) → post-chat feedback → closed → start again.
 *
 * The controls are the widget's configuration: copy, features and variants, grouped
 * like a chat product's settings. Colours, sizes, radii, fonts and motion are not
 * controls here: they are the tenant's design system. Switch Tenant, Theme and Mode
 * in the toolbar and everything follows it. The one exception is a story-only preview
 * of the brand gradient tokens (Launcher group), which the launcher and welcome card share.
 */

type Trigger = 'launcher' | 'chatbar' | 'chatcard';

/** The widget's configuration: every control of the story (`BrandGradientArgs`, `WelcomeColorArgs`: story-only token previews). */
interface WidgetConfig extends BrandGradientArgs, WelcomeColorArgs {
  corner: WidgetCorner;
  trigger: Trigger;
  brand: string;
  launcherSize: LauncherSize;
  launcherShape: LauncherShape;
  launcherRing: LauncherRing;
  launcherIcon: IconName | '';
  /** Story only: an uploaded image for the launcher's icon slot (blob URLs from the file control). */
  launcherImage?: string[];
  launcherIconFill: boolean;
  launcherOpenIcon: LauncherOpenIcon;
  launcherHoverDots: boolean;
  launcherHideOnOpen: boolean;
  launcherHint: string;
  hintArrow: boolean;
  hintTrigger: LauncherHintTrigger;
  hintTone: TooltipTone;
  hintShape: TooltipShape;
  hintSize: TooltipSize;
  hintOutline: boolean;
  hintElevation: TooltipElevation;
  attention: AttentionMotion;
  unread: number;
  badgePlacement: LauncherBadgePlacement;
  badgeTone: BadgeTone;
  badgePulse: boolean;
  chatbarText: string;
  chatcardText: string;
  chatcardCta: string;
  chatbarIcon: IconName | '';
  /** Story only: an uploaded image for the bar's or card's icon slot (blob URLs from the file control). */
  chatbarImage?: string[];
  chatbarSize: ChatbarSize;
  chatbarShape: ChatbarShape;
  chatcardTone: ChatbarTone;
  chatcardAlign: ChatbarAlign;
  chatbarFill: ChatbarFill;
  chatbarFlat: boolean;
  chatbarHideOnOpen: boolean;
  chatbarTruncate: boolean;
  chatbarHoverZoom: boolean;
  /** The greeting, with the launcher or the chat bar; never with the chat card (see `greets`). */
  greet: boolean;
  /** Story only: no value. The read-only row that replaces Show greeting while the trigger is the chat card. */
  greetOnChatcard?: never;
  greetDelay: number;
  greetHeading: string;
  greetText: string;
  greetIcon: IconName;
  /** Story only: an uploaded image for the greeting's media slot (blob URLs from the file control). */
  greetImage?: string[];
  greetMediaSize: GreetMediaSize;
  greetMediaAlign: GreetMediaAlign;
  greetMediaMotion: AttentionMotion;
  greetTextAlign: GreetTextAlign;
  greetDismissPlacement: GreetDismissPlacement;
  greetInput: boolean;
  greetInputLayout: GreetInputLayout;
  greetInputPlacement: GreetInputPlacement;
  greetInputDelay: number;
  greetPlaceholder: string;
  welcome: boolean;
  welcomeHeading: string;
  welcomeDescription: string;
  welcomeStartHeading: string;
  welcomeStartLabel: string;
  welcomeReplyTime: string;
  welcomeTeam: boolean;
  welcomeTeamPhotos?: string[];
  welcomeLayout: WelcomeCardLayout;
  welcomeFill: WelcomeCardFill;
  welcomeAlign: WelcomeHeroAlign;
  welcomeIcon: IconName | '';
  welcomeLogo?: string[];
  welcomeHeadingSize: WelcomeHeroHeadingSize;
  welcomeClamp: boolean;
  welcomeStartIcon: IconName;
  agentName: string;
  presence: Presence;
  expandable: boolean;
  voiceCall: boolean;
  videoCall: boolean;
  transcript: boolean;
  endChat: boolean;
  prechat: boolean;
  postchat: boolean;
  consent: boolean;
  consentText: string;
  typingIndicator: boolean;
  deliveryTicks: boolean;
  quickReplies: boolean;
  placeholder: string;
  attachments: boolean;
  emoji: boolean;
  sendIcon: ComposerSendIcon;
  maxLength: number;
  poweredBy: string;
  poweredByLink: string;
  endChatMessage: string;
  endChatConfirmLabel: string;
  endChatCancelLabel: string;
}

const defaults: WidgetConfig = {
  corner: 'end',
  trigger: 'launcher',
  brand: 'Acme',
  launcherSize: 'md',
  launcherShape: 'circle',
  launcherRing: 'none',
  launcherIcon: '',
  launcherImage: [],
  launcherIconFill: false,
  launcherOpenIcon: 'close',
  launcherHoverDots: false,
  launcherHideOnOpen: false,
  launcherHint: 'Chat with us',
  hintArrow: true,
  hintTrigger: 'hover',
  hintTone: 'inverse',
  hintShape: 'rounded',
  hintSize: 'sm',
  hintOutline: false,
  hintElevation: 'medium',
  attention: 'none',
  unread: 0,
  badgePlacement: 'top-end',
  badgeTone: 'danger',
  badgePulse: false,
  chatbarText: 'Questions? Chat with us',
  chatcardText: 'We typically reply in a few minutes.',
  chatcardCta: 'Chat now',
  chatbarIcon: '',
  chatbarImage: [],
  chatbarSize: 'md',
  chatbarShape: 'tab',
  chatcardTone: 'surface',
  chatcardAlign: 'start',
  chatbarFill: 'solid',
  chatbarFlat: false,
  chatbarHideOnOpen: false,
  chatbarTruncate: false,
  chatbarHoverZoom: false,
  greet: true,
  // Listed here (without a value) so its read-only row sits at the top of the Greeting group, where Show greeting is.
  greetOnChatcard: undefined,
  greetDelay: 0,
  greetHeading: 'Need help with your plan?',
  greetText: 'We are online and happy to help.',
  greetIcon: 'sparkles',
  greetImage: [],
  greetMediaSize: 'md',
  greetMediaAlign: 'start',
  greetMediaMotion: 'none',
  greetTextAlign: 'start',
  greetDismissPlacement: 'inside',
  greetInput: true,
  greetInputLayout: 'joined',
  greetInputPlacement: 'inside',
  greetInputDelay: 0,
  greetPlaceholder: 'Write your message…',
  welcome: true,
  welcomeHeading: 'Hi there 👋',
  welcomeDescription: 'Ask us anything, or share your feedback.',
  welcomeStartHeading: 'Start a conversation',
  welcomeStartLabel: 'Send us a message',
  welcomeReplyTime: 'Typically replies in 5 minutes',
  welcomeTeam: true,
  welcomeTeamPhotos: [],
  welcomeLayout: 'card',
  welcomeFill: 'gradient',
  welcomePreset: '',
  welcomeColors: 'system',
  welcomeAlign: 'start',
  welcomeIcon: '',
  welcomeLogo: [],
  welcomeHeadingSize: 'md',
  welcomeClamp: false,
  welcomeStartIcon: 'send',
  agentName: 'Sarah',
  presence: 'online',
  expandable: true,
  voiceCall: false,
  videoCall: false,
  transcript: true,
  endChat: true,
  prechat: true,
  postchat: false,
  consent: true,
  consentText: 'By chatting you agree to our terms.',
  typingIndicator: true,
  deliveryTicks: true,
  quickReplies: true,
  placeholder: 'Write a message…',
  attachments: true,
  emoji: true,
  sendIcon: 'send',
  maxLength: 0,
  poweredBy: 'Acme',
  poweredByLink: 'https://example.com/',
  endChatMessage: 'Are you sure you want to end this chat?',
  endChatConfirmLabel: 'End chat',
  endChatCancelLabel: 'Cancel',
};

interface Message {
  id: number;
  sender: MessageSender;
  author: string;
  text: string;
  time: string;
  delivery?: MessageDelivery;
  image?: string;
}

type View = 'welcome' | 'prechat' | 'chat' | 'postchat' | 'closed';

/** The chat card is the first view and already takes the greeting's place, so the greeting never shows with it. */
const greets = (c: WidgetConfig): boolean => c.greet && c.trigger !== 'chatcard';

const prechatSchema: ChatFormSchema = {
  id: 'prechat',
  title: 'Before we start',
  subtitle: 'Tell us a little about you so we can help faster.',
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'topic', label: 'Topic', type: 'select', placeholder: 'Choose a topic', options: ['Billing', 'Sales', 'Technical support'] },
  ],
};

const postchatSchema: ChatFormSchema = {
  id: 'postchat',
  title: 'How did we do?',
  subtitle: 'Your feedback helps us improve.',
  submitLabel: 'Send feedback',
  fields: [
    { name: 'rating', label: 'Rating', type: 'select', required: true, placeholder: 'Choose a rating', options: ['Excellent', 'Good', 'Okay', 'Poor'] },
    { name: 'comment', label: 'Comments', type: 'textarea' },
  ],
};

const replies = ['Pricing', 'Billing question', 'Talk to sales'];
const presenceText: Record<Presence, string> = { online: 'Online', away: 'Away', busy: 'Busy', offline: 'Offline' };
const team = [{ name: 'Sarah Chen' }, { name: 'Omar Haddad' }, { name: 'Lea Martin' }];
const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A sample picture painted with the current design system's tokens (no network, no colour literals). */
function samplePicture(from: Element): string {
  const token = (name: string) => getComputedStyle(from).getPropertyValue(`--ds-${name}`).trim();
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = token('color-brand-background');
  ctx.fillRect(0, 0, 480, 320);
  ctx.fillStyle = token('color-surface-card');
  ctx.fillRect(40, 40, 400, 240);
  ctx.fillStyle = token('color-status-warning-foreground');
  ctx.beginPath();
  ctx.arc(240, 160, 70, 0, Math.PI * 2);
  ctx.fill();
  return canvas.toDataURL('image/png');
}

function slotImage(slot: string, src: string | undefined, alt: string): TemplateResult | typeof nothing {
  return src ? html`<img slot=${slot} alt=${alt} src=${src} />` : nothing;
}

function typingIndicator(agent: string): TemplateResult {
  return html`<ds-typing-indicator label=${agent + ' is typing'}></ds-typing-indicator>`;
}

// No decorators here: Storybook's story indexer parses this file and does not read them.
class StoryChatWidget extends LitElement {
  static override readonly properties = {
    config: { attribute: false },
    open: { state: true },
    expanded: { state: true },
    greetOpen: { state: true },
    view: { state: true },
    messages: { state: true },
    typing: { state: true },
    unread: { state: true },
    visitor: { state: true },
    menu: { state: true },
    emojiOpen: { state: true },
    confirmOpen: { state: true },
    cropSrc: { state: true },
    sounds: { state: true },
    showReplies: { state: true },
    feedback: { state: true },
  };

  declare config: WidgetConfig;
  declare private open: boolean;
  declare private expanded: boolean;
  declare private greetOpen: boolean;
  declare private view: View;
  declare private messages: Message[];
  declare private typing: boolean;
  declare private unread: number;
  declare private visitor: string;
  declare private menu: '' | 'options' | 'attach';
  declare private emojiOpen: boolean;
  declare private confirmOpen: boolean;
  declare private cropSrc: string;
  declare private sounds: boolean;
  declare private showReplies: boolean;
  declare private feedback: boolean;

  constructor() {
    super();
    this.config = defaults;
    this.open = false;
    this.expanded = false;
    this.greetOpen = false;
    this.view = 'welcome';
    this.messages = [];
    this.typing = false;
    this.unread = 0;
    this.visitor = '';
    this.menu = '';
    this.emojiOpen = false;
    this.confirmOpen = false;
    this.cropSrc = '';
    this.sounds = true;
    this.showReplies = false;
    this.feedback = false;
    this.#greetDraft = '';
  }

  #next = 1;
  #greetTimer: ReturnType<typeof setTimeout> | undefined;
  /** Text typed in the greeting but not sent: the composer starts with it, as the chat platform's draft did. */
  #greetDraft = '';
  /** Bumped by every restart, so replies still pending from the previous conversation are dropped. */
  #conversation = 0;

  // Light DOM: the Storybook layout classes apply, as they would to a product's own markup.
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.#greetTimer);
  }

  // A changed control applies at once; the flow restarts only when its shape changes.
  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('config')) return;
    const previous = changed.get('config') as WidgetConfig | undefined;
    const cur = this.config;
    if (!previous || greets(previous) !== greets(cur) || previous.greetDelay !== cur.greetDelay) this.#scheduleGreeting();
    if (previous?.unread !== cur.unread) this.unread = this.open ? 0 : cur.unread;
    if (previous?.welcome !== cur.welcome || previous?.prechat !== cur.prechat) this.#restart();
    if (!cur.expandable) this.expanded = false;
  }

  #scheduleGreeting(): void {
    clearTimeout(this.#greetTimer);
    this.greetOpen = false;
    if (!greets(this.config)) return;
    this.#greetTimer = setTimeout(() => (this.greetOpen = true), this.config.greetDelay * 1000);
  }

  #push(message: Omit<Message, 'id' | 'time'>): number {
    const id = this.#next++;
    this.messages = [...this.messages, { ...message, id, time: now() }];
    if (!this.open && message.sender === 'other') this.unread += 1;
    return id;
  }

  #setDelivery(id: number, delivery: MessageDelivery): void {
    if (this.config.deliveryTicks) this.messages = this.messages.map((m) => (m.id === id ? { ...m, delivery } : m));
  }

  async #agentReply(text: string): Promise<void> {
    const conversation = this.#conversation;
    await wait(500);
    if (conversation !== this.#conversation) return;
    this.typing = this.config.typingIndicator;
    await wait(1200);
    this.typing = false;
    if (conversation !== this.#conversation || this.view !== 'chat') return;
    this.#push({ sender: 'other', author: this.config.agentName, text });
  }

  async #send(text: string, image?: string): Promise<void> {
    this.showReplies = false;
    const id = this.#push({ sender: 'own', author: this.visitor || 'You', text, image, delivery: this.config.deliveryTicks ? 'sending' : '' });
    await wait(300);
    this.#setDelivery(id, 'sent');
    await wait(400);
    this.#setDelivery(id, 'delivered');
    await wait(400);
    this.#setDelivery(id, 'read');
    const thanksName = this.visitor ? `, ${this.visitor}` : '';
    await this.#agentReply(image ? 'Thanks, I can see the picture.' : `Thanks${thanksName}! Let me check that for you.`);
  }

  #toggle(open: boolean): void {
    this.open = open;
    clearTimeout(this.#greetTimer);
    this.greetOpen = false;
    if (open) this.unread = 0;
  }

  /** After the welcome card (or straight away without one): the pre-chat form, or the conversation. */
  #proceed(): void {
    if (this.config.prechat) this.view = 'prechat';
    else void this.#start({});
  }

  #finishFeedback(): void {
    this.feedback = true;
    this.view = 'closed';
  }

  #toggleAttach(): void {
    this.emojiOpen = false;
    this.menu = this.menu === 'attach' ? '' : 'attach';
  }

  #toggleEmoji(): void {
    this.menu = '';
    this.emojiOpen = !this.emojiOpen;
  }

  async #start(values: Record<string, string>): Promise<void> {
    const { agentName, quickReplies } = this.config;
    this.visitor = values.name ?? '';
    this.view = 'chat';
    this.#push({ sender: 'system', author: '', text: `${agentName} joined the chat` });
    const topic = values.topic ? ` with ${values.topic.toLowerCase()}` : '';
    const hiName = this.visitor ? ` ${this.visitor}` : '';
    await this.#agentReply(`Hi${hiName}! How can I help${topic}?`);
    this.showReplies = quickReplies && this.view === 'chat';
  }

  #endChat(): void {
    this.confirmOpen = false;
    this.showReplies = false;
    this.#push({ sender: 'system', author: '', text: 'You ended the chat' });
    this.view = this.config.postchat ? 'postchat' : 'closed';
  }

  #call(kind: 'voice' | 'video'): void {
    this.#push({ sender: 'system', author: '', text: `${kind === 'voice' ? 'Voice' : 'Video'} call requested: ${this.config.agentName} will call you back` });
  }

  #onMenuSelect(value: string): void {
    this.menu = '';
    if (value === 'transcript') this.#push({ sender: 'system', author: '', text: 'Transcript downloaded' });
    else if (value === 'sounds') this.sounds = !this.sounds;
    else if (value === 'end') this.confirmOpen = true;
    else if (value === 'image' || value === 'screenshot') this.cropSrc = samplePicture(this);
  }

  #restart(): void {
    this.#conversation += 1;
    this.messages = [];
    this.visitor = '';
    this.typing = false;
    this.showReplies = false;
    this.feedback = false;
    this.menu = '';
    this.emojiOpen = false;
    if (this.config.welcome) this.view = 'welcome';
    else this.#proceed();
  }

  #renderTrigger(): TemplateResult {
    const c = this.config;
    const onChange = (e: CustomEvent<{ open: boolean }>) => this.#toggle(e.detail.open);
    // The hint retires after the visitor's first message, as the chat platform's bubble tooltip did.
    const hint = this.messages.some((m) => m.sender === 'own') ? '' : c.launcherHint;
    // The hint opens beside the launcher, toward the page, so it never leaves the screen: from the end corner it opens at
    // the launcher's start side, from the start corner at its end side.
    const hintPlacement: TooltipPlacement = c.corner === 'start' ? 'end' : 'start';
    if (c.trigger === 'chatbar' || c.trigger === 'chatcard') {
      const card = c.trigger === 'chatcard';
      return html`<ds-chatbar slot="trigger" layout=${card ? 'card' : 'bar'} cta-label=${c.chatcardCta} icon=${c.chatbarIcon}
        size=${c.chatbarSize} shape=${c.chatbarShape} tone=${c.chatcardTone} align=${c.chatcardAlign} fill=${c.chatbarFill}
        ?flat=${c.chatbarFlat} ?hide-on-open=${c.chatbarHideOnOpen} ?truncate=${c.chatbarTruncate} ?hover-zoom=${c.chatbarHoverZoom}
        badge-placement=${c.badgePlacement} badge-tone=${c.badgeTone} ?badge-pulse=${c.badgePulse} ?open=${this.open} unread=${this.unread} @ds-open-change=${onChange}
        >${c.chatbarText}${card ? html`<span slot="text">${c.chatcardText}</span>` : nothing}${c.chatbarImage?.[0]
          ? html`<img slot="icon" alt="" src=${c.chatbarImage[0]} />`
          : nothing}</ds-chatbar
      >`;
    }
    return html`<ds-chat-launcher slot="trigger" label=${'Chat with ' + c.brand} size=${c.launcherSize} shape=${c.launcherShape}
      ring=${c.launcherRing} icon=${c.launcherIcon} open-icon=${c.launcherOpenIcon} ?hover-dots=${c.launcherHoverDots}
      ?hide-on-open=${c.launcherHideOnOpen} hint=${hint} hint-placement=${hintPlacement} hint-trigger=${c.hintTrigger} .hintArrow=${c.hintArrow}
      hint-tone=${c.hintTone} hint-shape=${c.hintShape} hint-size=${c.hintSize} ?hint-outline=${c.hintOutline} hint-elevation=${c.hintElevation}
      attention=${c.attention} badge-placement=${c.badgePlacement} badge-tone=${c.badgeTone} ?badge-pulse=${c.badgePulse}
      ?icon-fill=${c.launcherIconFill} ?open=${this.open} unread=${this.unread} @ds-open-change=${onChange}
      >${c.launcherImage?.[0] ? html`<img slot="icon" alt="" src=${c.launcherImage[0]} />` : nothing}</ds-chat-launcher
    >`;
  }

  #renderBody(): TemplateResult {
    const c = this.config;
    switch (this.view) {
      case 'welcome':
        return html`<ds-welcome-card class=${WELCOME_COLORS_CLASS} heading=${c.welcomeHeading} description=${c.welcomeDescription} start-heading=${c.welcomeStartHeading}
          start-label=${c.welcomeStartLabel} reply-time=${c.welcomeReplyTime} avatars-label="Our support team"
          layout=${c.welcomeLayout} fill=${c.welcomeFill} align=${c.welcomeAlign} icon=${c.welcomeIcon} heading-size=${c.welcomeHeadingSize}
          ?clamp=${c.welcomeClamp} start-icon=${c.welcomeStartIcon}
          .avatars=${c.welcomeTeam ? team.map((member, i) => ({ ...member, src: c.welcomeTeamPhotos?.[i] })) : []}
          @ds-start=${() => this.#proceed()} @ds-close=${() => this.#toggle(false)}
          >${slotImage('logo', c.welcomeLogo?.[0], c.brand + ' logo')}</ds-welcome-card
        >`;
      case 'prechat':
        return html`<ds-chat-form .schema=${prechatSchema}
          @ds-form-submit=${(e: CustomEvent<{ values: Record<string, string> }>) => this.#start(e.detail.values)}></ds-chat-form>`;
      case 'postchat':
        return html`<ds-chat-form .schema=${postchatSchema}
          @ds-form-submit=${() => this.#finishFeedback()}></ds-chat-form>`;
      case 'closed':
        return html`<ds-chat-status state="closed" message=${this.feedback ? 'Thanks for your feedback.' : ''}
          @ds-start-new=${() => this.#restart()}></ds-chat-status>`;
      default:
        return html`<ds-message-list label="Conversation">
          ${c.consent
            ? html`<ds-consent-banner @ds-dismiss=${(e: Event) => (e.currentTarget as HTMLElement).remove()}>${c.consentText}</ds-consent-banner>`
            : nothing}
          ${repeat(
            this.messages,
            (m) => m.id,
            (m) => html`<ds-message-bubble sender=${m.sender} author=${m.author} time=${m.sender === 'system' ? '' : m.time}
              delivery=${m.delivery ?? ''}
              >${m.image ? html`<img slot="attachment" src=${m.image} alt="Shared picture" />` : nothing}${m.text}</ds-message-bubble
            >`,
          )}
          ${this.typing ? typingIndicator(c.agentName) : nothing}
        </ds-message-list>`;
    }
  }

  #renderOverlay(): TemplateResult | typeof nothing {
    if (this.menu === 'options') {
      return html`<ds-menu slot="header-overlay" open label="Chat options" @ds-close=${() => (this.menu = '')}
        @ds-select=${(e: CustomEvent<{ value: string }>) => this.#onMenuSelect(e.detail.value)}>
        ${this.config.transcript
          ? html`<ds-menu-item value="transcript"><ds-icon slot="icon" name="download"></ds-icon>Download transcript</ds-menu-item>`
          : nothing}
        <ds-menu-item value="sounds"><ds-icon slot="icon" name="volume"></ds-icon>Sounds<span slot="end">${this.sounds ? 'On' : 'Off'}</span></ds-menu-item>
        ${this.config.endChat ? html`<ds-menu-item value="end"><ds-icon slot="icon" name="power"></ds-icon>End chat</ds-menu-item>` : nothing}
      </ds-menu>`;
    }
    if (this.menu === 'attach') {
      return html`<ds-menu slot="overlay" open label="Attach" @ds-close=${() => (this.menu = '')}
        @ds-select=${(e: CustomEvent<{ value: string }>) => this.#onMenuSelect(e.detail.value)}>
        <ds-menu-item value="image"><ds-icon slot="icon" name="image"></ds-icon>Send an image</ds-menu-item>
        <ds-menu-item value="screenshot"><ds-icon slot="icon" name="camera"></ds-icon>Add screenshot</ds-menu-item>
      </ds-menu>`;
    }
    if (this.emojiOpen) {
      return html`<ds-emoji-picker slot="overlay" open @ds-close=${() => (this.emojiOpen = false)}
        @ds-emoji=${(e: CustomEvent<{ emoji: string }>) => {
          this.emojiOpen = false;
          this.querySelector<DsChatComposer>('ds-chat-composer')?.insertText(e.detail.emoji);
        }}></ds-emoji-picker>`;
    }
    return nothing;
  }

  #renderHeader(): TemplateResult | typeof nothing {
    const c = this.config;
    const chatting = this.view === 'chat';
    const status = chatting ? c.agentName + ' · ' + presenceText[c.presence] : '';
    if (this.view === 'welcome' || this.view === 'prechat') return nothing;
    const action = (label: string, icon: string, onClick: () => void, expanded?: boolean) =>
      html`<ds-icon-button slot="actions" variant="subtle" label=${label} .expanded=${expanded} @click=${onClick}
        ><ds-icon name=${icon}></ds-icon
      ></ds-icon-button>`;
    return html`<ds-chat-header slot="header" heading=${c.brand + ' support'}
      status=${status} presence=${chatting ? c.presence : ''}
      ?expandable=${c.expandable} ?expanded=${this.expanded}
      @ds-expand-toggle=${(e: CustomEvent<{ expanded: boolean }>) => (this.expanded = e.detail.expanded)}
      @ds-close=${() => this.#toggle(false)}>
      ${chatting && c.voiceCall ? action('Voice call', 'phone', () => this.#call('voice')) : nothing}
      ${chatting && c.videoCall ? action('Video call', 'video', () => this.#call('video')) : nothing}
      ${chatting
        ? action('Chat options', 'more-horizontal', () => (this.menu = this.menu === 'options' ? '' : 'options'), this.menu === 'options')
        : nothing}
    </ds-chat-header>`;
  }

  #renderComposer(): TemplateResult | typeof nothing {
    const c = this.config;
    if (this.view !== 'chat') return nothing;
    return html`${this.showReplies
        ? html`<ds-quick-replies slot="composer" class="story-replies" .replies=${replies}
            @ds-quick-reply=${(e: CustomEvent<{ value: string }>) => this.#send(e.detail.value)}></ds-quick-replies>`
        : nothing}
      <ds-chat-composer slot="composer" .value=${this.#greetDraft} placeholder=${c.placeholder} ?attachments=${c.attachments} ?emoji=${c.emoji}
        send-icon=${c.sendIcon} .maxLength=${c.maxLength > 0 ? c.maxLength : undefined} ?emoji-open=${this.emojiOpen}
        @ds-send=${(e: CustomEvent<{ text: string }>) => this.#send(e.detail.text)}
        @ds-attach=${() => this.#toggleAttach()}
        @ds-emoji-toggle=${() => this.#toggleEmoji()}></ds-chat-composer>`;
  }

  #renderFooter(): TemplateResult | typeof nothing {
    const c = this.config;
    if (!c.poweredBy) return nothing;
    const by = c.poweredByLink ? html`<a href=${c.poweredByLink} target="_blank" rel="noopener noreferrer">${c.poweredBy}</a>` : c.poweredBy;
    return html`<ds-chat-footer slot="footer">Powered by ${by}</ds-chat-footer>`;
  }

  protected override render(): TemplateResult {
    const c = this.config;
    return html`<div class="story-widget-stage ${BRAND_GRADIENT_CLASS}">
      <ds-chat-widget-layout position="absolute" corner=${c.corner}>
        ${greets(c)
          ? html`<ds-greet-window slot="greet" ?open=${this.greetOpen && !this.open} heading=${c.greetHeading} text=${c.greetText}
              ?input=${c.greetInput} input-layout=${c.greetInputLayout} input-placement=${c.greetInputPlacement}
              input-delay=${c.greetInputDelay} placeholder=${c.greetPlaceholder} icon=${c.greetIcon} media-size=${c.greetMediaSize}
              media-align=${c.greetMediaAlign} media-motion=${c.greetMediaMotion} text-align=${c.greetTextAlign}
              dismiss-placement=${c.greetDismissPlacement}
              @ds-open=${() => this.#toggle(true)} @ds-dismiss=${() => (this.greetOpen = false)}
              @ds-draft-change=${(e: CustomEvent<{ text: string }>) => (this.#greetDraft = e.detail.text)}
              @ds-greet-submit=${(e: CustomEvent<{ text: string }>) => {
                this.#greetDraft = '';
                this.#toggle(true);
                this.view = 'chat';
                void this.#send(e.detail.text);
              }}>${slotImage('media', c.greetImage?.[0], '')}</ds-greet-window>`
          : nothing}
        <ds-chat-panel slot="panel" label=${'Chat with ' + c.brand} ?open=${this.open} ?expanded=${this.expanded}>
          ${this.#renderHeader()} ${this.#renderBody()} ${this.#renderOverlay()} ${this.#renderComposer()}
          ${this.#renderFooter()}
        </ds-chat-panel>
        ${this.#renderTrigger()}
      </ds-chat-widget-layout>
      <ds-confirm-dialog ?open=${this.confirmOpen} heading="End chat" message=${c.endChatMessage}
        confirm-label=${c.endChatConfirmLabel} cancel-label=${c.endChatCancelLabel} @ds-cancel=${() => (this.confirmOpen = false)}
        @ds-confirm=${() => this.#endChat()}></ds-confirm-dialog>
      <ds-image-cropper ?open=${Boolean(this.cropSrc)} src=${this.cropSrc} @ds-cancel=${() => (this.cropSrc = '')}
        @ds-crop=${(e: CustomEvent<CropDetail>) => {
          this.cropSrc = '';
          void this.#send('', e.detail.dataUrl);
        }}></ds-image-cropper>
    </div>`;
  }
}

if (!customElements.get('ds-story-chat-widget')) customElements.define('ds-story-chat-widget', StoryChatWidget);

// Controls, grouped like a chat product's widget settings.
const LAYOUT = '1. Layout & trigger';
const LAUNCHER = '2. Launcher';
const BAR = '3. Chat bar & card';
const GREET = '4. Greeting';
const WELCOME = '5. Welcome card';
const HEADER = '6. Header & features';
const MESSAGES = '7. Messages';
const COMPOSER = '8. Composer';
const FOOTER = '9. Footer & end chat';

const motions: AttentionMotion[] = ['none', 'pulse', 'bounce', 'float', 'wiggle'];
const onLauncher = { arg: 'trigger', eq: 'launcher' };
const onBar = { arg: 'trigger', neq: 'launcher' };
const onCard = { arg: 'trigger', eq: 'chatcard' };
const onGreet = { arg: 'greet' };
const onGreetInput = { arg: 'greetInput' };
const onWelcome = { arg: 'welcome' };
const onConsent = { arg: 'consent' };
const onEndChat = { arg: 'endChat' };

const argTypes: Partial<ArgTypes<WidgetConfig>> = {
  corner: { name: 'Corner', control: 'inline-radio', options: ['end', 'start'], description: 'Bottom inline end or start (logical: follows the text direction).', table: { category: LAYOUT } },
  trigger: { name: 'Trigger', control: 'inline-radio', options: ['launcher', 'chatbar', 'chatcard'], table: { category: LAYOUT } },
  brand: { name: 'Brand name', control: 'text', description: 'Names the launcher, the panel and the header.', table: { category: LAYOUT } },

  launcherSize: { name: 'Size', control: 'inline-radio', options: ['sm', 'md', 'lg'], if: onLauncher, table: { category: LAUNCHER } },
  launcherShape: { name: 'Shape', control: 'inline-radio', options: ['circle', 'rounded', 'square'], if: onLauncher, table: { category: LAUNCHER } },
  launcherRing: { name: 'Outline ring', control: 'inline-radio', options: ['none', 'always', 'hover'], description: 'A ring in color.brand.ring, always or only on hover.', if: onLauncher, table: { category: LAUNCHER } },
  launcherIcon: {
    name: 'Icon',
    control: { type: 'select', labels: { '': 'Built-in chat bubble' } },
    options: ['', 'message-circle', 'message-square', 'chat-lines', 'help-circle', 'sparkles', 'heart', 'phone'],
    description: 'Registry icon while closed. For your own image or SVG, use Upload image.',
    if: onLauncher,
    table: { category: LAUNCHER },
  },
  launcherImage: {
    name: 'Upload image',
    control: { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.gif,.svg' },
    description: 'Your own logo, photo or SVG in the icon slot of the launcher. Clear it to go back to the icon.',
    if: onLauncher,
    table: { category: LAUNCHER },
  },
  launcherIconFill: { name: 'Image fills the launcher', control: 'boolean', description: 'The uploaded image covers the whole button, clipped to its shape.', if: onLauncher, table: { category: LAUNCHER } },
  launcherOpenIcon: { name: 'Icon while open', control: 'inline-radio', options: ['close', 'chevron-down'], if: onLauncher, table: { category: LAUNCHER } },
  launcherHoverDots: { name: 'Dots on hover', control: 'boolean', description: 'Three moving dots replace the icon while the pointer is over the launcher.', if: onLauncher, table: { category: LAUNCHER } },
  launcherHideOnOpen: { name: 'Hide while open', control: 'boolean', description: 'The close button of the panel closes the chat.', if: onLauncher, table: { category: LAUNCHER } },
  launcherHint: { name: 'Hint tooltip', control: 'text', description: 'Empty: no tooltip.', if: onLauncher, table: { category: LAUNCHER } },
  hintArrow: { name: 'Hint arrow', control: 'boolean', if: onLauncher, table: { category: LAUNCHER } },
  hintTrigger: {
    name: 'Hint shows',
    control: 'inline-radio',
    options: ['hover', 'always'],
    description: 'On hover and focus, or the whole time the chat is closed (until the first message).',
    if: onLauncher,
    table: { category: LAUNCHER },
  },
  hintTone: { name: 'Hint colours', control: 'inline-radio', options: ['inverse', 'surface', 'brand'], if: onLauncher, table: { category: LAUNCHER } },
  hintShape: { name: 'Hint shape', control: 'inline-radio', options: ['rounded', 'bubble', 'pill'], description: 'bubble: a speech bubble, its small corner toward the launcher.', if: onLauncher, table: { category: LAUNCHER } },
  hintSize: { name: 'Hint size', control: 'inline-radio', options: ['sm', 'md'], if: onLauncher, table: { category: LAUNCHER } },
  hintOutline: { name: 'Hint outline', control: 'boolean', if: onLauncher, table: { category: LAUNCHER } },
  hintElevation: { name: 'Hint shadow', control: 'inline-radio', options: ['none', 'low', 'medium', 'high'], if: onLauncher, table: { category: LAUNCHER } },
  attention: { name: 'Attention motion', control: 'select', options: motions, description: 'Plays a few times while closed, then rests; never under reduced motion.', if: onLauncher, table: { category: LAUNCHER } },
  unread: { name: 'Unread count', control: { type: 'number', min: 0, max: 120 }, description: 'Badge while closed (the launcher and the bar).', table: { category: LAUNCHER } },
  // The unread badge options apply to every trigger: the launcher, the bar and the card.
  badgePlacement: { name: 'Badge corner', control: 'inline-radio', options: ['top-end', 'top-start', 'bottom-end', 'bottom-start'], table: { category: LAUNCHER } },
  badgeTone: { name: 'Badge tone', control: 'inline-radio', options: ['danger', 'brand', 'info', 'success'], table: { category: LAUNCHER } },
  badgePulse: { name: 'Badge pulse', control: 'boolean', description: 'Pulses three times; never under reduced motion.', table: { category: LAUNCHER } },
  // Not tied to the launcher: the bar and the brand card use the same gradient (with Fill: gradient).
  ...brandGradientArgTypes({ table: { category: LAUNCHER } }),

  chatbarText: { name: 'Bar text / card heading', control: 'text', if: onBar, table: { category: BAR } },
  chatcardText: { name: 'Card text', control: 'text', if: onCard, table: { category: BAR } },
  chatcardCta: { name: 'Card call to action', control: 'text', if: onCard, table: { category: BAR } },
  chatbarIcon: {
    name: 'Icon',
    control: { type: 'select', labels: { '': 'Default (bar: message-circle, card: none)' } },
    options: ['', 'message-circle', 'message-square', 'chat-lines', 'help-circle', 'sparkles', 'heart', 'phone'],
    description: 'The bar glyph, or an icon above the card heading. For your own image or SVG, use Upload image.',
    if: onBar,
    table: { category: BAR },
  },
  chatbarImage: {
    name: 'Upload image',
    control: { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.gif,.svg' },
    description: 'Your own logo or SVG in the icon slot. Clear it to go back to the icon.',
    if: onBar,
    table: { category: BAR },
  },
  chatbarSize: { name: 'Size', control: 'inline-radio', options: ['sm', 'md', 'lg'], if: onBar, table: { category: BAR } },
  chatbarShape: { name: 'Bar shape', control: 'inline-radio', options: ['tab', 'pill'], description: 'tab: docked, top corners rounded, a chevron. pill: fully rounded, the icon at the end.', if: { arg: 'trigger', eq: 'chatbar' }, table: { category: BAR } },
  chatcardTone: { name: 'Card colours', control: 'inline-radio', options: ['surface', 'brand'], if: onCard, table: { category: BAR } },
  chatcardAlign: { name: 'Card alignment', control: 'inline-radio', options: ['start', 'center'], if: onCard, table: { category: BAR } },
  chatbarFill: { name: 'Fill', control: 'inline-radio', options: ['solid', 'gradient'], description: 'The brand gradient behind the bar, or the card with brand colours (Launcher group: gradient colours).', if: onBar, table: { category: BAR } },
  chatbarFlat: { name: 'No shadow', control: 'boolean', if: onBar, table: { category: BAR } },
  chatbarHideOnOpen: { name: 'Hide while open', control: 'boolean', description: 'The close button of the panel closes the chat.', if: onBar, table: { category: BAR } },
  chatbarTruncate: { name: 'One line with ellipsis', control: 'boolean', description: 'The bar text stays on one line and ends in … when the bar is too narrow.', if: { arg: 'trigger', eq: 'chatbar' }, table: { category: BAR } },
  chatbarHoverZoom: { name: 'Zoom on hover', control: 'boolean', description: 'Grows slightly on hover (motion.scale.hover); never under reduced motion.', if: onBar, table: { category: BAR } },

  greet: {
    name: 'Show greeting',
    control: 'boolean',
    description: 'With the launcher or the chat bar. Not available with the chat card.',
    if: { arg: 'trigger', neq: 'chatcard' },
    table: { category: GREET },
  },
  greetOnChatcard: {
    name: 'Show greeting',
    control: false,
    description: '⚠️ Not available with the chat card: the card is the first view and takes the greeting’s place. Choose the launcher or the chat bar to show a greeting.',
    if: { arg: 'trigger', eq: 'chatcard' },
    table: { category: GREET },
  },
  greetDelay: {
    name: 'Delay (s)',
    control: { type: 'range', min: 0, max: 60, step: 0.5 },
    description: 'Seconds before the greeting opens (the embed: `data-greet-delay`, 0 to 60).',
    if: onGreet,
    table: { category: GREET },
  },
  greetHeading: { name: 'Heading', control: 'text', if: onGreet, table: { category: GREET } },
  greetText: { name: 'Text', control: 'text', if: onGreet, table: { category: GREET } },
  greetIcon: {
    name: 'Icon',
    control: 'select',
    options: iconNames,
    description: 'Registry icon above the heading (the embed: `data-greet-icon`). For your own image or SVG, use Upload image.',
    if: onGreet,
    table: { category: GREET },
  },
  greetImage: {
    name: 'Upload image',
    control: { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.gif,.svg' },
    description: 'Your own picture in the media slot of the greeting, in place of the icon. Clear it to go back to the icon.',
    if: onGreet,
    table: { category: GREET },
  },
  greetMediaSize: { name: 'Media size', control: 'inline-radio', options: ['sm', 'md', 'lg'], if: onGreet, table: { category: GREET } },
  greetMediaAlign: { name: 'Media alignment', control: 'inline-radio', options: ['start', 'center', 'end'], if: onGreet, table: { category: GREET } },
  greetMediaMotion: { name: 'Media motion', control: 'select', options: motions, if: onGreet, table: { category: GREET } },
  greetTextAlign: { name: 'Text alignment', control: 'inline-radio', options: ['start', 'center', 'end'], if: onGreet, table: { category: GREET } },
  greetDismissPlacement: {
    name: 'Close button',
    control: 'inline-radio',
    options: ['inside', 'outside'],
    description: 'In the corner of the card, or a small round button above it.',
    if: onGreet,
    table: { category: GREET },
  },
  greetInput: { name: 'Reply field', control: 'boolean', description: 'Lets the visitor type a first message in the greeting.', if: onGreet, table: { category: GREET } },
  greetInputLayout: { name: 'Reply field layout', control: 'inline-radio', options: ['joined', 'separated'], if: onGreetInput, table: { category: GREET } },
  greetInputPlacement: {
    name: 'Reply field placement',
    control: 'inline-radio',
    options: ['inside', 'below'],
    description: 'In the card, or as its own pill below it.',
    if: onGreetInput,
    table: { category: GREET },
  },
  greetInputDelay: {
    name: 'Reply field delay (s)',
    control: { type: 'range', min: 0, max: 60, step: 0.5 },
    description: 'Seconds after the greeting opens before the field appears. Text typed there and not sent starts the composer.',
    if: onGreetInput,
    table: { category: GREET },
  },
  greetPlaceholder: { name: 'Reply placeholder', control: 'text', if: onGreetInput, table: { category: GREET } },

  welcome: { name: 'Show welcome card', control: 'boolean', description: 'Off: opening goes straight to the pre-chat form or the conversation.', table: { category: WELCOME } },
  welcomeHeading: { name: 'Heading', control: 'text', if: onWelcome, table: { category: WELCOME } },
  welcomeDescription: { name: 'Description', control: 'text', if: onWelcome, table: { category: WELCOME } },
  welcomeFill: {
    name: 'Background',
    control: 'inline-radio',
    options: ['gradient', 'solid'],
    description: 'gradient: the layered brand gradient. solid: one plain brand colour. Its colours are the design system’s, unless Colours is custom.',
    if: onWelcome,
    table: { category: WELCOME },
  },
  ...welcomeColorArgTypes({ if: onWelcome, table: { category: WELCOME } }),
  welcomeLayout: {
    name: 'Layout',
    control: 'inline-radio',
    options: ['card', 'plain', 'boxed'],
    description:
      'card: a start card with a heading, the reply time and a button. plain: one large start button on the brand fill. boxed: the logo on the brand fill, then a glass panel over the gradient with the text and a large start button.',
    if: onWelcome,
    table: { category: WELCOME },
  },
  welcomeAlign: { name: 'Alignment', control: 'inline-radio', options: ['start', 'center'], description: 'The logo, text and avatars.', if: onWelcome, table: { category: WELCOME } },
  welcomeIcon: {
    name: 'Icon',
    control: { type: 'select', labels: { '': 'None' } },
    options: ['', 'message-circle', 'message-square', 'chat-lines', 'help-circle', 'sparkles', 'heart'],
    description: 'Shown in the logo’s place while there is no logo.',
    if: onWelcome,
    table: { category: WELCOME },
  },
  welcomeLogo: {
    name: 'Upload logo',
    control: { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.gif,.svg' },
    description: 'Your logo in the logo slot, in place of the icon.',
    if: onWelcome,
    table: { category: WELCOME },
  },
  welcomeHeadingSize: { name: 'Heading size', control: 'inline-radio', options: ['sm', 'md', 'lg'], if: onWelcome, table: { category: WELCOME } },
  welcomeClamp: {
    name: 'Limit lines',
    control: 'boolean',
    description: 'Heading at most three lines and description at most two, ending in …',
    if: onWelcome,
    table: { category: WELCOME },
  },
  welcomeStartHeading: { name: 'Start heading', control: 'text', description: 'Card layout only.', if: onWelcome, table: { category: WELCOME } },
  welcomeStartLabel: { name: 'Start button', control: 'text', if: onWelcome, table: { category: WELCOME } },
  welcomeStartIcon: {
    name: 'Start button icon',
    control: 'select',
    options: ['send', 'chat-lines', 'message-circle', 'message-square', 'sparkles'],
    if: onWelcome,
    table: { category: WELCOME },
  },
  welcomeReplyTime: { name: 'Reply time', control: 'text', description: 'Under the start heading (card), or the start button’s second line (plain, boxed).', if: onWelcome, table: { category: WELCOME } },
  welcomeTeam: { name: 'Team avatars', control: 'boolean', if: onWelcome, table: { category: WELCOME } },
  welcomeTeamPhotos: {
    name: 'Team photos',
    control: { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.gif,.svg' },
    description: 'Pictures for the avatars, in order; an avatar without one shows initials.',
    if: { arg: 'welcomeTeam' },
    table: { category: WELCOME },
  },

  agentName: { name: 'Agent name', control: 'text', table: { category: HEADER } },
  presence: { name: 'Agent presence', control: 'inline-radio', options: ['online', 'away', 'busy', 'offline'], table: { category: HEADER } },
  expandable: { name: 'Expand button', control: 'boolean', table: { category: HEADER } },
  voiceCall: { name: 'Voice call action', control: 'boolean', table: { category: HEADER } },
  videoCall: { name: 'Video call action', control: 'boolean', table: { category: HEADER } },
  transcript: { name: 'Download transcript', control: 'boolean', description: 'An item in the chat options menu.', table: { category: HEADER } },
  endChat: { name: 'End chat', control: 'boolean', description: 'An item in the chat options menu, confirmed in a dialog.', table: { category: HEADER } },
  prechat: { name: 'Pre-chat form', control: 'boolean', table: { category: HEADER } },
  postchat: { name: 'Post-chat feedback', control: 'boolean', description: 'Asks for a rating after the chat ends.', table: { category: HEADER } },

  consent: { name: 'Consent banner', control: 'boolean', table: { category: MESSAGES } },
  consentText: { name: 'Consent text', control: 'text', if: onConsent, table: { category: MESSAGES } },
  typingIndicator: { name: 'Typing indicator', control: 'boolean', table: { category: MESSAGES } },
  deliveryTicks: { name: 'Delivery ticks', control: 'boolean', table: { category: MESSAGES } },
  quickReplies: { name: 'Quick replies', control: 'boolean', description: 'Suggested answers after the agent greets.', table: { category: MESSAGES } },

  placeholder: { name: 'Placeholder', control: 'text', table: { category: COMPOSER } },
  attachments: { name: 'Attachments', control: 'boolean', table: { category: COMPOSER } },
  emoji: { name: 'Emoji picker', control: 'boolean', table: { category: COMPOSER } },
  sendIcon: { name: 'Send icon', control: 'inline-radio', options: ['send', 'arrow-up'], table: { category: COMPOSER } },
  maxLength: { name: 'Maximum length', control: { type: 'number', min: 0, max: 2000, step: 50 }, description: '0: no limit.', table: { category: COMPOSER } },

  poweredBy: { name: 'Powered by', control: 'text', description: 'Empty: no footer.', table: { category: FOOTER } },
  poweredByLink: { name: 'Powered by link', control: 'text', description: 'Opens in a new tab. Empty: the name as plain text.', if: { arg: 'poweredBy' }, table: { category: FOOTER } },
  endChatMessage: { name: 'End chat message', control: 'text', if: onEndChat, table: { category: FOOTER } },
  endChatConfirmLabel: { name: 'End chat confirm', control: 'text', if: onEndChat, table: { category: FOOTER } },
  endChatCancelLabel: { name: 'End chat cancel', control: 'text', if: onEndChat, table: { category: FOOTER } },
};

const meta = {
  title: 'Templates/Chat widget',
  // No `component`: the story renders the demo widget, whose configuration is the controls below
  // (the layout's own properties are documented on ds-chat-widget-layout, in the manifest).
  tags: ['!autodocs'],
  args: defaults,
  argTypes,
  // What the visitor does, as the components report it (the demo element acts on these events). Draft changes are
  // left out: one per keystroke would drown the rest.
  parameters: {
    actions: {
      handles: [
        'ds-open-change', 'ds-open', 'ds-dismiss', 'ds-greet-submit', 'ds-start', 'ds-close', 'ds-form-submit', 'ds-send',
        'ds-quick-reply', 'ds-attach', 'ds-emoji-toggle', 'ds-emoji', 'ds-select', 'ds-expand-toggle', 'ds-confirm',
        'ds-cancel', 'ds-crop', 'ds-start-new',
      ],
    },
  },
  decorators: [withActions],
  render: (args, { allArgs }) => {
    const [, updateArgs] = useArgs<WidgetConfig>();
    // The chat card never has a greeting: its switch turns off, so the greeting's own controls hide with it.
    // (`args` leaves out a hidden control's value, so the check reads `allArgs`.)
    if (allArgs.trigger === 'chatcard' && allArgs.greet) updateArgs({ greet: false });
    previewBrandGradient(args);
    previewWelcomeColors(args);
    return html`<ds-story-chat-widget .config=${{ ...args }}></ds-story-chat-widget>`;
  },
} satisfies Meta<WidgetConfig>;

export default meta;
type Story = StoryObj<WidgetConfig>;

/** Click the greeting or the launcher and follow the flow. */
export const Widget: Story = {
  play: async ({ canvasElement, args, step }) => {
    const panel = host<HTMLElement & { open: boolean }>(canvasElement, 'ds-chat-panel');
    const log = () => canvasElement.querySelector('ds-message-list')?.textContent ?? '';
    const onFormSubmit = spyOn(canvasElement, 'ds-form-submit');
    await step('The launcher opens the panel on the welcome card', async () => {
      await userEvent.click(await findByRole(canvasElement, 'button', { name: `Chat with ${args.brand}`, expanded: false }));
      await waitFor(() => expect(panel.open).toBe(true));
      const heading = await findByRole(canvasElement, 'heading', { name: args.welcomeHeading });
      await waitFor(() => expect(heading).toBeVisible());
    });
    await step('Start, then fill in the pre-chat form', async () => {
      await userEvent.click(await findByRole(canvasElement, 'button', { name: new RegExp(`^${args.welcomeStartLabel}`) }));
      await userEvent.type(await findByRole(canvasElement, 'textbox', { name: 'Name' }), 'Ada');
      await userEvent.type(await findByRole(canvasElement, 'textbox', { name: 'Email' }), 'ada@example.com');
      await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Start chat' }));
      await expect(onFormSubmit).toHaveBeenCalledWith(expect.objectContaining({ formId: 'prechat' }));
    });
    await step('The agent greets by name; a quick reply is sent as the visitor', async () => {
      await waitFor(() => expect(log()).toContain('Hi Ada! How can I help?'), { timeout: 5000 });
      await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Pricing' }, 5000));
      await waitFor(() => expect(log()).toContain('Pricing'));
    });
    await step('The header closes the panel', async () => {
      await userEvent.click(await findByRole(canvasElement, 'button', { name: 'Close chat' }));
      await waitFor(() => expect(panel.open).toBe(false));
      await expect(await findByRole(canvasElement, 'button', { name: `Chat with ${args.brand}` })).toHaveAttribute('aria-expanded', 'false');
    });
  },
};
/** The same widget with a bar instead of a round launcher. */
export const WithChatbar: Story = { args: { trigger: 'chatbar' } };
/** A card with a heading, a line of text and a call to action. */
export const WithChatcard: Story = { args: { trigger: 'chatcard', greet: false } };
/** The bottom inline-start corner (bottom left in left-to-right text). */
export const StartCorner: Story = { args: { corner: 'start' } };
/** Every feature on: calls, post-chat feedback, an attention motion and a delayed greeting. */
export const AllFeatures: Story = {
  args: { attention: 'bounce', unread: 2, greetDelay: 2, greetMediaMotion: 'wiggle', voiceCall: true, videoCall: true, postchat: true, sendIcon: 'arrow-up' },
};
/** Straight into the conversation: no welcome card, no pre-chat form. */
export const Minimal: Story = {
  args: { greet: false, welcome: false, prechat: false, consent: false, quickReplies: false, attachments: false, emoji: false, transcript: false, poweredBy: '' },
  play: async ({ canvasElement, args }) => {
    const log = () => canvasElement.querySelector('ds-message-list')?.textContent ?? '';
    const onSend = spyOn(canvasElement, 'ds-send');
    const panel = host<HTMLElement & { open: boolean }>(canvasElement, 'ds-chat-panel');
    await userEvent.click(await findByRole(canvasElement, 'button', { name: `Chat with ${args.brand}` }));
    await waitFor(() => expect(panel.open).toBe(true));
    const field = await findByRole(canvasElement, 'textbox', { name: 'Message' });
    await waitFor(() => expect(field).toBeVisible());
    await userEvent.type(field, 'Where is my order?{Enter}');
    await expect(onSend).toHaveBeenCalledOnce();
    await expect(onSend).toHaveBeenCalledWith({ text: 'Where is my order?' });
    await waitFor(() => expect(log()).toContain('Where is my order?'));
    await waitFor(() => expect(log()).toContain('Let me check that for you.'), { timeout: 6000 });
  },
};
