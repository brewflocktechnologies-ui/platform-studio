// Organisms: ds-chat-header, ds-message-list (with ds-message-bubble), ds-chat-panel, ds-chat-status, ds-chat-form,
// ds-welcome-card, ds-greet-window, ds-chatbar, ds-image-cropper.
import { describe, expect, it, vi } from 'vitest';
import { commands, page, userEvent } from '@vitest/browser/context';
import '../src/define';
import type {
  ChatFormSchema,
  CropDetail,
  DsChatbar,
  DsChatForm,
  DsChatHeader,
  DsChatPanel,
  DsChatStatus,
  DsGreetWindow,
  DsImageCropper,
  DsMessageList,
  DsWelcomeCard,
} from '../src';
import { deepActiveElement, expectTokenDriven, mount, part, rgb, settle, systemTokens } from './fixture';

const tokens = systemTokens('default', 'light');

describe('ds-chat-header', () => {
  it('shows the heading and status, and the close button fires ds-close', async () => {
    const header = await mount('<ds-chat-header heading="Acme support" status="Typically replies in minutes"></ds-chat-header>');
    await expect.element(page.getByRole('heading', { name: 'Acme support', level: 2 })).toBeVisible();
    await expect.element(page.getByText('Typically replies in minutes')).toBeVisible();
    const onClose = vi.fn();
    header.addEventListener('ds-close', onClose);
    await userEvent.click(page.getByRole('button', { name: 'Close chat' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('ds-message-list and ds-message-bubble', () => {
  it('is a polite, labelled, keyboard-scrollable log', async () => {
    await mount('<ds-message-list label="Conversation"></ds-message-list>');
    const log = page.getByRole('log', { name: 'Conversation' });
    await expect.element(log).toHaveAttribute('aria-live', 'polite');
    await expect.element(log).toHaveAttribute('tabindex', '0');
  });

  it('follows new messages while scrolled to the end', async () => {
    const list = await mount<DsMessageList>('<ds-message-list style="block-size: 6em"></ds-message-list>');
    for (let i = 0; i < 20; i++) {
      const bubble = document.createElement('ds-message-bubble');
      bubble.textContent = `Message ${i}`;
      list.append(bubble);
    }
    await settle(list);
    const log = part(list, 'log');
    expect(log.scrollHeight).toBeGreaterThan(log.clientHeight * 2);
    await expect.poll(() => log.scrollHeight - log.scrollTop - log.clientHeight).toBeLessThan(1);

    // Scrolling back up pauses following; new messages then don't move the reader.
    log.scrollTop = 0;
    await new Promise((resolve) => log.addEventListener('scroll', resolve, { once: true }));
    list.append(Object.assign(document.createElement('ds-message-bubble'), { textContent: 'Later' }));
    await settle(list);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(log.scrollTop).toBe(0);
  });

  it('own messages use the own-message tokens at the inline end; others use the other-message tokens and show the author', async () => {
    const list = await mount<HTMLDivElement>(`<div style="inline-size: 40em">
      <ds-message-bubble sender="other" author="Ada">Hello</ds-message-bubble>
      <ds-message-bubble sender="own" author="You">Hi!</ds-message-bubble>
    </div>`);
    const [other, own] = list.querySelectorAll('ds-message-bubble');
    const otherBubble = part(other, 'bubble');
    const ownBubble = part(own, 'bubble');
    expect(getComputedStyle(otherBubble).backgroundColor).toBe(rgb(tokens['color.message.other.background']));
    expect(getComputedStyle(otherBubble).color).toBe(rgb(tokens['color.message.other.foreground']));
    expect(getComputedStyle(ownBubble).backgroundColor).toBe(rgb(tokens['color.message.own.background']));
    expect(getComputedStyle(ownBubble).color).toBe(rgb(tokens['color.message.own.foreground']));
    expect(ownBubble.getBoundingClientRect().right).toBeCloseTo(list.getBoundingClientRect().right, 0);
    expect(otherBubble.getBoundingClientRect().left).toBeCloseTo(list.getBoundingClientRect().left, 0);
    await expect.element(page.getByText('Ada')).toBeVisible();
    // The own author is for screen readers only.
    expect(own.shadowRoot!.querySelector('.visually-hidden')!.textContent).toBe('You');
  });
});

describe('ds-chat-header (presence, expand, actions)', () => {
  it('puts presence on the avatar, shows actions, and asks to expand or collapse', async () => {
    const header = await mount<DsChatHeader>(`<ds-chat-header heading="Acme" presence="online" expandable>
      <ds-icon-button slot="actions" label="Call"><ds-icon name="phone"></ds-icon></ds-icon-button>
    </ds-chat-header>`);
    const avatar = header.shadowRoot!.querySelector('[part="header"] > *')!;
    expect(avatar.getAttribute('presence') ?? (avatar as unknown as { presence: string }).presence).toBe('online');
    await expect.element(page.getByRole('button', { name: 'Call' })).toBeVisible();
    const requests: boolean[] = [];
    header.addEventListener('ds-expand-toggle', (e) => requests.push((e as CustomEvent).detail.expanded));
    await page.getByRole('button', { name: 'Expand chat' }).click();
    header.expanded = true;
    await settle(header.parentElement!);
    await page.getByRole('button', { name: 'Collapse chat' }).click();
    expect(requests).toEqual([true, false]);
  });
});

describe('ds-chat-panel', () => {
  it('is a named dialog region that is hidden until open, with slots for every part (tenant check)', async () => {
    const panel = await mount<DsChatPanel>(`<ds-chat-panel label="Chat with Acme">
      <ds-chat-header slot="header" heading="Acme"></ds-chat-header>
      <p>Body</p>
      <ds-chat-composer slot="composer"></ds-chat-composer>
      <ds-chat-footer slot="footer">Powered by Acme</ds-chat-footer>
    </ds-chat-panel>`);
    expect(getComputedStyle(part(panel, 'panel')).visibility).toBe('hidden');
    panel.open = true;
    await settle(panel.parentElement!);
    expect(getComputedStyle(part(panel, 'panel')).visibility).toBe('visible');
    await expect.element(page.getByRole('dialog', { name: 'Chat with Acme' })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
    const narrow = part(panel, 'panel').getBoundingClientRect().width;
    panel.expanded = true;
    await settle(panel.parentElement!);
    expect(part(panel, 'panel').getBoundingClientRect().width).toBeGreaterThan(narrow);
    await expectTokenDriven('<ds-chat-panel open></ds-chat-panel>', 'panel', 'background-color', 'color.surface.card');
  });

  it('shows header popups right under the header at the inline end, composer popups at the bottom by the composer', async () => {
    const panel = await mount<DsChatPanel>(`<ds-chat-panel open label="Chat">
      <ds-chat-header slot="header" heading="Acme"></ds-chat-header>
      <p>Body</p>
      <div slot="header-overlay" style="inline-size: 4rem; block-size: 2rem">options</div>
      <div slot="overlay" style="inline-size: 4rem; block-size: 2rem">attach</div>
      <ds-chat-composer slot="composer"></ds-chat-composer>
    </ds-chat-panel>`);
    const rect = (selector: string) => panel.querySelector(selector)!.getBoundingClientRect();
    const box = part(panel, 'panel').getBoundingClientRect();
    const header = rect('ds-chat-header');
    const composer = rect('ds-chat-composer');
    const options = rect('[slot="header-overlay"]');
    const attach = rect('[slot="overlay"]');
    // Just under the header (a small gap, never down by the composer), against the inline end where its actions are.
    expect(options.top).toBeGreaterThanOrEqual(header.bottom);
    expect(options.top - header.bottom).toBeLessThan(header.height);
    expect(box.right - options.right).toBeLessThan(options.width);
    // Just above the composer, at the inline start.
    expect(attach.bottom).toBeLessThanOrEqual(composer.top);
    expect(composer.top - attach.bottom).toBeLessThan(header.height);
    expect(attach.left - box.left).toBeLessThan(attach.width);
  });
});

describe('ds-chat-status', () => {
  it('announces connecting and the queue position; closed offers a new chat (tenant check)', async () => {
    await mount('<ds-chat-status state="connecting"></ds-chat-status>');
    await expect.element(page.getByRole('status').first()).toBeInTheDocument();
    await expect.element(page.getByText('Connecting…').first()).toBeInTheDocument();
    const queued = await mount<DsChatStatus>('<ds-chat-status state="queued" position="3"></ds-chat-status>');
    expect(queued.shadowRoot!.querySelector('.position')!.textContent).toContain('3');
    await expect.element(page.getByText('Your place in line', { exact: false })).toBeInTheDocument();
    const closed = await mount<DsChatStatus>('<ds-chat-status state="closed"></ds-chat-status>');
    const onNew = vi.fn();
    closed.addEventListener('ds-start-new', onNew);
    await page.getByRole('button', { name: 'Start a new chat' }).click();
    expect(onNew).toHaveBeenCalledOnce();
    closed.focus();
    await expect.poll(deepActiveElement).toBe(page.getByRole('button', { name: 'Start a new chat' }).element());
    for (const system of ['default', 'alt']) {
      const host = await mount<DsChatStatus>('<ds-chat-status state="queued" position="2"></ds-chat-status>', { system });
      expect(getComputedStyle(host.shadowRoot!.querySelector('.position')!).color).toBe(rgb(systemTokens(system, 'light')['color.brand.foreground']));
    }
  });
});

describe('ds-chat-form', () => {
  const schema: ChatFormSchema = {
    id: 'prechat',
    title: 'Before we start',
    subtitle: 'Tell us a little about you.',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'topic', label: 'Topic', type: 'select', options: ['Billing', 'Sales'], placeholder: 'Choose' },
      { name: 'message', label: 'Message', type: 'textarea' },
    ],
  };

  it('renders a named form of design-system fields from the schema', async () => {
    const form = await mount<DsChatForm>('<ds-chat-form></ds-chat-form>');
    form.schema = schema;
    await settle(form.parentElement!);
    await expect.element(page.getByRole('form', { name: 'Before we start' })).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'Name' })).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'Email' })).toBeVisible();
    await expect.element(page.getByRole('combobox', { name: 'Topic' })).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'Message' })).toBeVisible();
  });

  it('checks required fields and email, focuses the first invalid field, then submits trimmed values', async () => {
    const form = await mount<DsChatForm>('<ds-chat-form></ds-chat-form>');
    form.schema = schema;
    await settle(form.parentElement!);
    const submits: unknown[] = [];
    const changes: string[] = [];
    form.addEventListener('ds-form-submit', (e) => submits.push((e as CustomEvent).detail));
    form.addEventListener('ds-field-change', (e) => changes.push((e as CustomEvent).detail.name));
    await page.getByRole('button', { name: 'Start chat' }).click();
    expect(submits).toEqual([]);
    await expect.element(page.getByText('Name is required')).toBeVisible();
    await expect.element(page.getByText('Email is required')).toBeVisible();
    await expect.poll(deepActiveElement).toBe(page.getByRole('textbox', { name: 'Name' }).element());
    await page.getByRole('textbox', { name: 'Name' }).fill('  Ada  ');
    await page.getByRole('textbox', { name: 'Email' }).fill('ada@');
    await page.getByRole('button', { name: 'Start chat' }).click();
    await expect.element(page.getByText('Enter a valid email address')).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'Email' })).toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('textbox', { name: 'Email' }).fill('ada@example.com');
    await userEvent.selectOptions(page.getByRole('combobox', { name: 'Topic' }).element(), 'Sales');
    await page.getByRole('button', { name: 'Start chat' }).click();
    expect(submits).toEqual([{ formId: 'prechat', values: { name: 'Ada', email: 'ada@example.com', topic: 'Sales', message: '' } }]);
    expect(changes).toContain('topic');
  });

  it('shows server errors and disables itself while submitting', async () => {
    const form = await mount<DsChatForm>('<ds-chat-form></ds-chat-form>');
    form.schema = { ...schema, submitLabel: 'Send' };
    form.errors = { email: 'This address is blocked' };
    form.submitting = true;
    await settle(form.parentElement!);
    await expect.element(page.getByText('This address is blocked')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Sending…' })).toBeDisabled();
  });
});

describe('ds-welcome-card', () => {
  it('solid: one plain brand colour, without the gradient, sheens or wave', async () => {
    const host = await mount<DsWelcomeCard>('<ds-welcome-card heading="Hi" fill="solid"></ds-welcome-card>', { system: 'alt' });
    const t = systemTokens('alt', 'light');
    const card = getComputedStyle(part(host, 'card'));
    expect(card.backgroundImage).toBe('none');
    expect(card.backgroundColor).toBe(rgb(t['color.brand.background']));
    const decor = () => [...host.shadowRoot!.querySelectorAll('.decor')].map((el) => getComputedStyle(el).display);
    expect(decor()).toEqual(['none', 'none']);
    // Back to the gradient: every layer again.
    host.fill = 'gradient';
    await host.updateComplete;
    expect(getComputedStyle(part(host, 'card')).backgroundImage).toMatch(/^linear-gradient\(/);
    expect(decor()).toEqual(['block', 'block']);
  });

  it('draws the sheens and the wave on one fixed shape, so a short preview and a tall panel show the same layout', async () => {
    const boxes = async (inline: number, block: number) => {
      const wrap = await mount<HTMLElement>(`<div style="display: grid; inline-size: ${inline}px; block-size: ${block}px"><ds-welcome-card heading="Hi"></ds-welcome-card></div>`);
      const host = wrap.querySelector<DsWelcomeCard>('ds-welcome-card')!;
      await host.updateComplete;
      const card = part(host, 'card').getBoundingClientRect();
      const box = (name: string) => host.shadowRoot!.querySelector(`.${name}`)!.getBoundingClientRect();
      return { card, top: box('decor-top'), bottom: box('decor-bottom'), wave: box('wave') };
    };
    for (const [inline, block] of [[300, 400], [384, 392], [340, 640]]) {
      const { card, top, bottom } = await boxes(inline, block);
      // As wide as the card, 340 × 540 in shape, one at the top and one at the bottom, whatever the card's height.
      for (const box of [top, bottom]) {
        expect(box.width).toBeCloseTo(card.width, 0);
        expect(box.height / box.width).toBeCloseTo(540 / 340, 2);
      }
      expect(top.top).toBeCloseTo(card.top, 0);
      expect(bottom.bottom).toBeCloseTo(card.bottom, 0);
    }
    // The wave scales with the width only: the same shape on a square card as on a tall one.
    const square = await boxes(384, 392);
    const tall = await boxes(384, 700);
    expect(square.wave.height).toBeCloseTo(tall.wave.height, 0);
  });

  it('takes brand colours a host overrides on the element: the gradient, the fill and the start button, nothing outside', async () => {
    const host = await mount<DsWelcomeCard>(
      '<ds-welcome-card heading="Hi" style="--ds-color-brand-background: #0095ff; --ds-color-brand-background-hover: #0095ff; --ds-color-brand-background-pressed: #0095ff; --ds-color-brand-background-gradient-end: #7ed0ff"></ds-welcome-card>',
    );
    const card = getComputedStyle(part(host, 'card'));
    expect(card.backgroundImage).toContain(rgb('#0095ff'));
    expect(card.backgroundImage).toContain(rgb('#7ed0ff'));
    expect(getComputedStyle(host.shadowRoot!.querySelector('.wave')!).backgroundImage).toContain(rgb('#0095ff'));
    const start = host.shadowRoot!.querySelector('.start-button')!;
    const button = (start.shadowRoot?.querySelector('button') ?? start) as Element;
    expect(getComputedStyle(button).backgroundColor).toBe(rgb('#0095ff'));
    // The rest of the page keeps the design system's brand.
    expect(getComputedStyle(host.parentElement!).getPropertyValue('--ds-color-brand-background').trim().toLowerCase()).not.toBe('#0095ff');
  });

  it('starts and closes, on the layered brand gradient in the design system’s colours (tenant check)', async () => {
    const card = await mount<DsWelcomeCard>('<ds-welcome-card heading="Hi there" reply-time="Typically replies in 5 minutes"></ds-welcome-card>');
    const onStart = vi.fn();
    const onClose = vi.fn();
    card.addEventListener('ds-start', onStart);
    card.addEventListener('ds-close', onClose);
    await expect.element(page.getByRole('heading', { name: 'Hi there' })).toBeVisible();
    await expect.element(page.getByText('Typically replies in 5 minutes')).toBeVisible();
    await page.getByRole('button', { name: 'Send us a message' }).click();
    await page.getByRole('button', { name: 'Close chat' }).click();
    expect(onStart).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    for (const system of ['default', 'alt']) {
      const host = await mount<DsWelcomeCard>('<ds-welcome-card heading="Hi"></ds-welcome-card>', { system });
      const t = systemTokens(system, 'light');
      const band = (name: string) => getComputedStyle(host.shadowRoot!.querySelector(`.${name}`)!);
      // One fixed gradient layout; only its colours are the design system's ('alt' authors a gradient end).
      const card = getComputedStyle(part(host, 'card'));
      expect(card.backgroundImage).toMatch(/^linear-gradient\(/);
      expect(card.backgroundImage).toContain(rgb(t['color.brand.background']));
      expect(card.backgroundImage).toContain(rgb(t['color.brand.background-gradient-end']));
      // The sheens and the wave are layers in the design system's colours, behind the content.
      const sheen = getComputedStyle(host.shadowRoot!.querySelector('.decor-top')!, '::before');
      expect(sheen.backgroundImage).toContain(rgb(t['color.foreground.on-brand']));
      // Faint, so the small on-brand text keeps its contrast through them (the Studio's WELCOME_LAYER_TINT relies on it).
      expect(Number(sheen.opacity)).toBeCloseTo(0.06);
      expect(Number(getComputedStyle(host.shadowRoot!.querySelector('.decor-bottom')!).opacity)).toBeCloseTo(0.05);
      expect(Number(getComputedStyle(host.shadowRoot!.querySelector('.wave')!).opacity)).toBeCloseTo(0.17);
      expect(Number(getComputedStyle(host.shadowRoot!.querySelector('.glass')!, '::before').opacity)).toBeCloseTo(0.1);
      expect(getComputedStyle(host.shadowRoot!.querySelector('.decor-bottom')!).backgroundImage).toContain(rgb(t['color.foreground.on-brand']));
      const wave = host.shadowRoot!.querySelector('.wave')!;
      expect(wave.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(getComputedStyle(wave).backgroundImage).toContain(rgb(t['color.brand.background-pressed']));
      for (const name of ['top', 'middle', 'bottom']) expect(band(name).backgroundImage, name).toBe('none');
      // The card layout: the logo on the gradient, the hero text and the start card on the glass panel.
      const glass = host.shadowRoot!.querySelector('.glass')!;
      expect(glass.querySelector('.start')).not.toBeNull();
      expect(glass.querySelector('ds-welcome-hero, [tone]')!.getAttribute('tone')).toBe('brand');
      expect(getComputedStyle(glass, '::before').backgroundImage).toContain(rgb(t['color.foreground.on-brand']));
      // The fill option is gone: an old attribute changes nothing.
      const before = card.backgroundImage;
      host.setAttribute('fill', 'gradient');
      await host.updateComplete;
      expect(getComputedStyle(part(host, 'card')).backgroundImage).toBe(before);
    }
  });

  it('focus() focuses the start button, its main action', async () => {
    const card = await mount<DsWelcomeCard>('<ds-welcome-card heading="Hi"></ds-welcome-card>');
    card.focus();
    await expect.poll(deepActiveElement).toBe(page.getByRole('button', { name: 'Send us a message' }).element());
  });

  it('plain: one large start button with the reply time inside, no start heading; focus() reaches it', async () => {
    const card = await mount<DsWelcomeCard>(
      '<ds-welcome-card layout="plain" heading="Hi" reply-time="Typically replies in 5 minutes" start-icon="chat-lines"></ds-welcome-card>',
    );
    const onStart = vi.fn();
    card.addEventListener('ds-start', onStart);
    expect(page.getByRole('heading', { name: 'Start a conversation' }).query()).toBeNull();
    const start = page.getByRole('button', { name: 'Send us a message Typically replies in 5 minutes' });
    await start.click();
    expect(onStart).toHaveBeenCalledOnce();
    expect(start.element().querySelector('[name="chat-lines"]')).not.toBeNull();
    card.focus();
    await expect.poll(deepActiveElement).toBe(start.element());
    // Text on a solid card-coloured button, never on the gradient.
    expect(getComputedStyle(start.element()).backgroundColor).toBe(rgb(tokens['color.surface.card']));
  });

  it('boxed: the logo icon on the brand fill, then the text and a large start button on a glass panel the gradient shows through', async () => {
    const card = await mount<DsWelcomeCard>(
      '<ds-welcome-card layout="boxed" heading="Hi there" description="Ask us anything." icon="message-circle" align="center"></ds-welcome-card>',
    );
    const root = card.shadowRoot!;
    const [logoHero, textHero] = [root.querySelector('.top > *')!, root.querySelector('.box > *')!];
    expect(logoHero.shadowRoot!.querySelector('.logo-icon')).not.toBeNull();
    expect(logoHero.shadowRoot!.querySelector('.heading')).toBeNull();
    expect(textHero.shadowRoot!.querySelector('.heading')!.textContent).toBe('Hi there');
    expect(textHero.shadowRoot!.querySelector('.logo-icon')).toBeNull();
    expect(textHero.getAttribute('align')).toBe('center');
    // The box is the glass panel: no fill of its own, so the gradient, its sheens and the wave show through.
    const box = root.querySelector('.box')!;
    expect(box.classList.contains('glass')).toBe(true);
    expect(getComputedStyle(box).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(box).backgroundImage).toBe('none');
    expect(getComputedStyle(box, '::before').backgroundImage).toContain(rgb(tokens['color.foreground.on-brand']));
    expect(getComputedStyle(part(card, 'card')).backgroundImage).toMatch(/^linear-gradient\(/);
    // The text is on the brand (on-brand colours); the start button is card-coloured, as in the plain layout.
    expect(textHero.getAttribute('tone')).toBe('brand');
    const start = page.getByRole('button', { name: 'Send us a message' });
    expect(getComputedStyle(start.element()).backgroundColor).toBe(rgb(tokens['color.surface.card']));
    expect(getComputedStyle(start.element()).color).toBe(rgb(tokens['color.foreground.1']));
  });

  it('card: an empty start heading leaves no empty heading; start-icon reaches the button', async () => {
    const card = await mount<DsWelcomeCard>('<ds-welcome-card heading="Hi" start-heading="" start-icon="sparkles"></ds-welcome-card>');
    const section = card.shadowRoot!.querySelector('.start')!;
    expect(section.querySelector('h3')).toBeNull();
    expect(section.hasAttribute('aria-labelledby')).toBe(false);
    expect(section.querySelector('[name="sparkles"]')).not.toBeNull();
  });
});

describe('ds-greet-window', () => {
  it('opens the chat from its text, dismisses, takes a first message, and is hidden until open (tenant check)', async () => {
    const greet = await mount<DsGreetWindow>('<ds-greet-window heading="Need help?" text="Ask us anything." input></ds-greet-window>');
    expect(getComputedStyle(part(greet, 'window')).visibility).toBe('hidden');
    greet.open = true;
    await settle(greet.parentElement!);
    const events: string[] = [];
    for (const type of ['ds-open', 'ds-dismiss', 'ds-greet-submit']) greet.addEventListener(type, () => events.push(type));
    await page.getByRole('button', { name: 'Need help? Ask us anything.' }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill('Hello');
    await userEvent.keyboard('{Enter}');
    await page.getByRole('button', { name: 'Dismiss' }).click();
    expect(events).toEqual(['ds-open', 'ds-greet-submit', 'ds-dismiss']);
    await expectTokenDriven('<ds-greet-window open heading="Hi"></ds-greet-window>', 'window', 'background-color', 'color.surface.card');
  });
});

describe('ds-greet-window (media and input layout)', () => {
  it('aligns the media, moves it only while open and without reduced motion, and passes the input layout on', async () => {
    const greet = await mount<DsGreetWindow>(
      '<ds-greet-window heading="Hi" input input-layout="separated" media-align="center" media-motion="wiggle"></ds-greet-window>',
    );
    const media = greet.shadowRoot!.querySelector<HTMLElement>('.media')!;
    expect(getComputedStyle(media).alignSelf).toBe('center');
    await commands.emulateMedia({ reducedMotion: 'no-preference' });
    expect(getComputedStyle(media).animationName).toBe('none');
    greet.open = true;
    await settle(greet.parentElement!);
    expect(getComputedStyle(media).animationName).toBe('ds-attention-wiggle');
    expect(greet.shadowRoot!.querySelector('[layout]')!.getAttribute('layout')).toBe('separated');
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    expect(getComputedStyle(media).animationName).toBe('none');
  });
});

describe('ds-greet-window (chat platform options)', () => {
  it('takes an icon, media size and text alignment; shows the field below the card after its delay; puts the close button above (tenant check)', async () => {
    const greet = await mount<DsGreetWindow>(
      '<ds-greet-window heading="Hi" text="Ask us." icon="heart" media-size="lg" text-align="center" input input-placement="below" input-delay="0.3" dismiss-placement="outside"></ds-greet-window>',
    );
    const root = greet.shadowRoot!;
    expect(root.querySelector('.media > :not(slot)[name]')!.getAttribute('name')).toBe('heart');
    const tokens = systemTokens('default', 'light');
    expect(parseFloat(getComputedStyle(root.querySelector('.media')!).fontSize)).toBeCloseTo(parseFloat(tokens['font.size.700']) * 1.5);
    expect(getComputedStyle(root.querySelector('.body')!).textAlign).toBe('center');

    // The field appears input-delay seconds after the greeting opens, below the card, and the delay restarts on reopen.
    expect(root.querySelector('[layout]')).toBeNull();
    greet.open = true;
    await settle(greet.parentElement!);
    expect(root.querySelector('[layout]')).toBeNull();
    await expect.poll(() => root.querySelector('.reply [layout]'), { timeout: 2000 }).not.toBeNull();
    expect(part(greet, 'window').querySelector('[layout]')).toBeNull();
    greet.open = false;
    await settle(greet.parentElement!);
    greet.open = true;
    await settle(greet.parentElement!);
    expect(root.querySelector('[layout]')).toBeNull();
    await expect.poll(() => root.querySelector('.reply [layout]'), { timeout: 2000 }).not.toBeNull();

    // Unsent text is reported on every edit, so the app can carry it into the composer.
    const drafts: string[] = [];
    greet.addEventListener('ds-draft-change', (e) => drafts.push((e as CustomEvent).detail.text));
    await page.getByRole('textbox', { name: 'Message' }).fill('Hel');
    expect(drafts.at(-1)).toBe('Hel');

    const close = root.querySelector('.close')!;
    const control = close.shadowRoot!.querySelector('[part~="control"]')!;
    expect(close.getBoundingClientRect().bottom).toBeLessThanOrEqual(part(greet, 'window').getBoundingClientRect().top);
    // The pointer may rest where the button now is: move it off, so the colour is not the hover one.
    await userEvent.hover(page.getByRole('textbox', { name: 'Message' }));
    await expect.poll(() => getComputedStyle(control).backgroundColor).toBe(rgb(tokens['color.foreground.1']));
    expect(getComputedStyle(control).color).toBe(rgb(tokens['color.surface.card']));
  });

  it('defaults keep the earlier greeting: sparkles, start-aligned, the field in the card at once, the close button in the corner', async () => {
    const greet = await mount<DsGreetWindow>('<ds-greet-window open heading="Hi" input></ds-greet-window>');
    await settle(greet.parentElement!);
    const root = greet.shadowRoot!;
    expect(root.querySelector('.media > :not(slot)[name]')!.getAttribute('name')).toBe('sparkles');
    expect(getComputedStyle(root.querySelector('.body')!).textAlign).toBe('start');
    expect(part(greet, 'window').querySelector('[layout]')).not.toBeNull();
    expect(root.querySelector('.reply')).toBeNull();
    const window = part(greet, 'window').getBoundingClientRect();
    expect(root.querySelector('.close')!.getBoundingClientRect().top).toBeGreaterThanOrEqual(window.top);
  });
});

describe('ds-chatbar', () => {
  it('the bar is a toggle with aria-expanded, an unread badge and the brand fill (tenant check)', async () => {
    const bar = await mount<DsChatbar>('<ds-chatbar unread="2">Questions? Chat with us</ds-chatbar>');
    const states: boolean[] = [];
    bar.addEventListener('ds-open-change', (e) => states.push((e as CustomEvent).detail.open));
    await expect.element(page.getByText('2 unread')).toBeInTheDocument();
    await page.getByRole('button', { name: /Questions\? Chat with us/, expanded: false }).click();
    await expect.element(page.getByRole('button', { name: /Questions\? Chat with us/, expanded: true })).toBeVisible();
    expect(states).toEqual([true]);
    await expectTokenDriven('<ds-chatbar>Chat</ds-chatbar>', 'control', 'background-color', 'color.brand.background');
  });

  it('the card layout is one button named by its heading and text', async () => {
    await mount('<ds-chatbar layout="card">Questions about your order?<span slot="text">We reply in minutes.</span></ds-chatbar>');
    await expect.element(page.getByRole('button', { name: 'Questions about your order? We reply in minutes.' })).toBeVisible();
  });

  it('defaults keep the earlier look: a docked tab with message-circle and a chevron, a surface card with no icon, solid, with shadows', async () => {
    const bar = await mount<DsChatbar>('<ds-chatbar>Chat</ds-chatbar>');
    const root = bar.shadowRoot!;
    expect(root.querySelector('.glyph slot > [name]')!.getAttribute('name')).toBe('message-circle');
    expect(root.querySelector('.chevron')).not.toBeNull();
    const control = part(bar, 'control');
    expect(getComputedStyle(control).borderEndStartRadius).toBe('0px');
    expect(getComputedStyle(control).boxShadow).not.toBe('none');
    expect(getComputedStyle(root.querySelector('.label')!).whiteSpace).not.toBe('nowrap');

    const card = await mount<DsChatbar>('<ds-chatbar layout="card">Questions?</ds-chatbar>');
    expect(card.shadowRoot!.querySelector<HTMLElement>('.glyph')!.hidden).toBe(true);
    expect(getComputedStyle(part(card, 'control')).color).toBe(rgb(tokens['color.foreground.1']));
    expect(getComputedStyle(part(card, 'control')).textAlign).toBe('start');
  });

  it('takes the chat platform options: icon, pill shape, brand centred card, size, gradient, no shadow, hide while open (tenant check)', async () => {
    const bar = await mount<DsChatbar>('<ds-chatbar shape="pill" icon="heart" fill="gradient" flat hide-on-open>Chat with us</ds-chatbar>');
    const root = bar.shadowRoot!;
    const control = part(bar, 'control');
    expect(root.querySelector('.glyph slot > [name]')!.getAttribute('name')).toBe('heart');
    expect(root.querySelector('.chevron')).toBeNull();
    // Text first, the icon at the end.
    expect(root.querySelector('.glyph')!.getBoundingClientRect().left).toBeGreaterThan(root.querySelector('.label')!.getBoundingClientRect().right - 1);
    expect(getComputedStyle(control).borderEndStartRadius).toBe(tokens['radius.circular']);
    expect(getComputedStyle(control).boxShadow).toBe('none');
    await userEvent.unhover(page.getByRole('button'));
    await expect.poll(() => getComputedStyle(control).backgroundImage).toContain('linear-gradient');
    await page.getByRole('button', { name: 'Chat with us' }).click();
    expect(getComputedStyle(bar).display).toBe('none');

    const card = await mount<DsChatbar>(
      '<ds-chatbar layout="card" tone="brand" align="center" size="lg" icon="message-square">Questions?<span slot="text">We reply.</span></ds-chatbar>',
    );
    const cardRoot = card.shadowRoot!;
    const cardControl = part(card, 'control');
    expect(cardRoot.querySelector<HTMLElement>('.glyph')!.hidden).toBe(false);
    expect(cardRoot.querySelector('.glyph slot > [name]')!.getAttribute('name')).toBe('message-square');
    expect(getComputedStyle(cardControl).color).toBe(rgb(tokens['color.foreground.on-brand']));
    expect(getComputedStyle(cardControl).textAlign).toBe('center');
    expect(getComputedStyle(cardRoot.querySelector('.cta')!).backgroundColor).toBe(rgb(tokens['color.surface.card']));
    expect(getComputedStyle(cardRoot.querySelector('.cta')!).color).toBe(rgb(tokens['color.brand.foreground']));
    expect(getComputedStyle(cardRoot.querySelector('.label')!).fontSize).toBe(tokens['font.size.500']);

    // An image in the icon slot shows the card's icon area without a registry icon.
    const custom = await mount<DsChatbar>('<ds-chatbar layout="card">Hi<img slot="icon" alt="" /></ds-chatbar>');
    await settle(custom);
    expect(custom.shadowRoot!.querySelector<HTMLElement>('.glyph')!.hidden).toBe(false);
  });

  it('the card is the first view: once the chat it opened closes, it stays a bar (and keeps focus)', async () => {
    const card = await mount<DsChatbar>('<ds-chatbar layout="card">Questions?<span slot="text">We reply.</span></ds-chatbar>');
    const button = page.getByRole('button', { name: 'Questions? We reply.' });
    await button.click();
    expect(card.layout).toBe('card');
    // Closed by the app (the panel's close button), not by the trigger itself.
    card.open = false;
    await settle(card.parentElement!);
    expect(card.layout).toBe('bar');
    expect(card.getAttribute('layout')).toBe('bar');
    expect(card.shadowRoot!.querySelector('.chevron')).not.toBeNull();

    // Closed from the trigger: the button keeps focus through the change.
    const other = await mount<DsChatbar>('<ds-chatbar layout="card">Need help?</ds-chatbar>');
    const toggle = page.getByRole('button', { name: 'Need help?' });
    await toggle.click();
    await toggle.click();
    await settle(other.parentElement!);
    expect(other.layout).toBe('bar');
    expect(deepActiveElement()).toBe(part(other, 'control'));

    // A bar that closes stays a bar; a card that was never opened stays a card.
    const bar = await mount<DsChatbar>('<ds-chatbar open>Chat</ds-chatbar>');
    bar.open = false;
    await settle(bar.parentElement!);
    expect(bar.layout).toBe('bar');
    const untouched = await mount<DsChatbar>('<ds-chatbar layout="card">Hi</ds-chatbar>');
    untouched.open = false;
    await settle(untouched.parentElement!);
    expect(untouched.layout).toBe('card');
  });

  it('moves its icon with the attention motion only while closed and without reduced motion, on the card and the bar', async () => {
    const motionOf = (host: DsChatbar) => host.shadowRoot!.querySelector<HTMLElement>('.glyph')!;
    const card = await mount<DsChatbar>('<ds-chatbar layout="card" icon="sparkles" attention="wiggle">Questions?</ds-chatbar>');
    const bar = await mount<DsChatbar>('<ds-chatbar attention="bounce">Chat</ds-chatbar>');
    const still = await mount<DsChatbar>('<ds-chatbar layout="card" icon="sparkles">Questions?</ds-chatbar>');
    expect(motionOf(still).dataset.attention).toBe('none');
    // Reduced motion (the test default): no motion.
    expect(getComputedStyle(motionOf(card)).animationName).toBe('none');
    await commands.emulateMedia({ reducedMotion: 'no-preference' });
    try {
      expect(getComputedStyle(motionOf(card)).animationName).toBe('ds-attention-wiggle');
      expect(getComputedStyle(motionOf(bar)).animationName).toBe('ds-attention-bounce');
      expect(getComputedStyle(motionOf(still)).animationName).toBe('none');
      expect(Number.parseFloat(getComputedStyle(motionOf(card)).animationIterationCount)).toBeLessThanOrEqual(3);
      card.open = true;
      await settle(card.parentElement!);
      expect(getComputedStyle(motionOf(card)).animationName).toBe('none');
    } finally {
      await commands.emulateMedia({ reducedMotion: 'reduce' });
    }
  });

  it('takes the launcher badge options, keeps a narrow bar on one line with an ellipsis, and zooms on hover except under reduced motion', async () => {
    const full = 'Questions about pricing, plans or your account? Chat with us';
    const bar = await mount<DsChatbar>(
      `<ds-chatbar truncate hover-zoom unread="120" badge-max="9" badge-tone="brand" badge-placement="bottom-start" badge-pulse>${full}</ds-chatbar>`,
    );
    const root = bar.shadowRoot!;
    const control = part(bar, 'control');
    const badge = root.querySelector('.badge')!;
    expect(badge.getAttribute('tone')).toBe('brand');
    expect(badge.getAttribute('max')).toBe('9');
    expect(badge.hasAttribute('pulse')).toBe(true);
    await expect.element(page.getByText('9+')).toBeVisible();
    await expect.element(page.getByText('120 unread')).toBeInTheDocument();
    const box = control.getBoundingClientRect();
    const spot = badge.getBoundingClientRect();
    expect(spot.left).toBeLessThan(box.left);
    expect(spot.bottom).toBeGreaterThan(box.bottom);

    // One line, cut with an ellipsis; the button's name stays whole.
    bar.style.inlineSize = '160px';
    const label = root.querySelector<HTMLElement>('.label')!;
    expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
    expect(getComputedStyle(label).whiteSpace).toBe('nowrap');
    expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
    await expect.element(page.getByRole('button', { name: full })).toBeVisible();

    await commands.emulateMedia({ reducedMotion: 'no-preference' });
    await userEvent.hover(page.getByRole('button', { name: full }));
    await expect.poll(() => new DOMMatrix(getComputedStyle(control).transform).a).toBeGreaterThan(1);
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    expect(getComputedStyle(control).transform).toBe('none');
    await commands.emulateMedia({ reducedMotion: 'no-preference' });
  });
});

describe('ds-image-cropper', () => {
  /** A 100×50 PNG: left half red, right half blue. */
  function testImage(): string {
    const canvas = document.createElement('canvas');
    canvas.width = 100;
    canvas.height = 50;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'red';
    ctx.fillRect(0, 0, 50, 50);
    ctx.fillStyle = 'blue';
    ctx.fillRect(50, 0, 50, 50);
    return canvas.toDataURL('image/png');
  }

  async function openCropper(attributes = ''): Promise<DsImageCropper> {
    const cropper = await mount<DsImageCropper>(`<ds-image-cropper ${attributes}></ds-image-cropper>`);
    cropper.src = testImage();
    cropper.open = true;
    await settle(cropper.parentElement!);
    await expect.poll(() => (cropper as unknown as { image: unknown }).image).toBeTruthy();
    await settle(cropper.parentElement!);
    return cropper;
  }

  it('is a modal dialog; Apply exports a PNG of the crop window at the requested width', async () => {
    const cropper = await openCropper('width="128"');
    await expect.element(page.getByRole('dialog', { name: 'Crop image' })).toBeVisible();
    expect(part<HTMLDialogElement>(cropper, 'dialog').matches(':modal')).toBe(true);
    const crops: CropDetail[] = [];
    cropper.addEventListener('ds-crop', (e) => crops.push((e as CustomEvent).detail));
    await page.getByRole('button', { name: 'Apply' }).click();
    expect(crops).toHaveLength(1);
    expect(crops[0]).toMatchObject({ shape: 'square', width: 128, height: 128 });
    expect(crops[0].dataUrl.startsWith('data:image/png')).toBe(true);
    expect(cropper.open).toBe(false);
  });

  it('a circle clips the corners; 16:9 changes the height', async () => {
    const cropper = await openCropper('shape="circle" width="64"');
    const circle = cropper.exportImage()!;
    const img = new Image();
    img.src = circle.dataUrl;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    expect(ctx.getImageData(1, 1, 1, 1).data[3]).toBe(0);
    expect(ctx.getImageData(32, 32, 1, 1).data[3]).toBe(255);
    cropper.shape = 'square';
    cropper.aspect = '16:9';
    await settle(cropper.parentElement!);
    expect(cropper.exportImage()).toMatchObject({ width: 64, height: 36 });
  });

  it('the preview moves with the keyboard, + and - zoom, and Escape cancels', async () => {
    const cropper = await openCropper();
    const state = cropper as unknown as { offsetX: number; zoom: number; rotation: number };
    const preview = page.getByRole('img', { name: /Image preview/ });
    await preview.click();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}++r');
    expect(state.offsetX).toBe(20);
    expect(state.zoom).toBeCloseTo(1.2);
    expect(state.rotation).toBe(90);
    await userEvent.keyboard('-');
    expect(state.zoom).toBeCloseTo(1.1);
    const onCancel = vi.fn();
    cropper.addEventListener('ds-cancel', onCancel);
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
    expect(cropper.open).toBe(false);
  });
});

describe('icons not in the registry (a saved or hand-written name the registry no longer has)', () => {
  /** The shadow markup without Lit's comment markers. */
  const drawn = (host: Element) => host.shadowRoot!.innerHTML.replace(/<!--[^]*?-->/g, '');

  it.each([
    ['ds-chatbar', 'icon="no-such-icon"', ''],
    ['ds-greet-window', 'heading="Hi" icon="no-such-icon"', 'heading="Hi" icon="sparkles"'],
    ['ds-welcome-card', 'heading="Hi" start-label="Start" start-icon="no-such-icon"', 'heading="Hi" start-label="Start" start-icon="send"'],
  ])('%s draws its default instead, never an empty icon', async (tag, unknown, fallback) => {
    const withUnknown = await mount(`<${tag} ${unknown}></${tag}>`);
    const withFallback = await mount(`<${tag} ${fallback}></${tag}>`);
    await settle(withUnknown);
    await settle(withFallback);
    expect(drawn(withUnknown)).not.toContain('no-such-icon');
    expect(drawn(withUnknown)).toBe(drawn(withFallback));
  });
});
