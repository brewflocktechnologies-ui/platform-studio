/**
 * The Chat widget tab's server side: the form is validated by the loader's own readers,
 * the stored settings become the snippet's data-* attributes (escaped, defaults left out),
 * and saving or resetting them touches nothing else of the tenant's embed settings.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { BADGE_DEFAULTS, CHAT_DEFAULTS, CHATBAR_DEFAULTS, embedAttributes, GREET_DEFAULTS, HINT_DEFAULTS, LAUNCHER_DEFAULTS, LAYOUT_DEFAULTS, readWidget, type EmbedWidget } from '@ds/embed/config';
import { createEmbedSettingsService } from '../src/server/studio/embed-settings';
import { parseWidget } from '../src/server/studio/validation';
import { datasetKey, defaultWidget, emptyFieldValues, escapeAttribute, readStoredWidget, storedWidget, WIDGET_FIELDS, WIDGET_FLAGS, widgetSnippet, widgetValues } from '../src/server/studio/widget';
import { contrastRatio, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { findSystem } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { presetColors, WELCOME_LAYER_TINT, WELCOME_PRESETS, welcomeContrastProblem, welcomeContrasts } from '../src/app/tenant-ds/welcome-colors';
import { initech, tempStudio } from './helpers';

const ORIGIN = 'https://platform.example.com';

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const v of Array.isArray(value) ? value : [value]) data.append(name, v);
  return data;
}

/** The form a browser submits for `values`: every flag sends `false`, then `true` when checked. */
function submitted(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const key of WIDGET_FIELDS) {
    const value = values[key] ?? '';
    if (WIDGET_FLAGS.includes(key)) {
      data.append(key, 'false');
      if (value === 'true') data.append(key, 'true');
    } else data.append(key, value);
  }
  return data;
}

const parsed = (fields: FormData): EmbedWidget => {
  const result = parseWidget(fields);
  if (!result.ok) throw new Error(JSON.stringify(result.state));
  return result.value;
};

/** The snippet's attributes, read back the way an HTML parser would (values unescaped). */
function attributesOf(snippet: string): Record<string, string> {
  const unescape = (v: string) => v.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  return Object.fromEntries([...snippet.matchAll(/\s([a-z-]+)="([^"]*)"/g)].map(([, name, value]) => [name!, unescape(value!)]));
}

describe('emptyFieldValues (what a field left empty reads as)', () => {
  it('a copy field and a number take their default; a list, the hint and the greeting stay empty', () => {
    const empty = emptyFieldValues();
    expect(empty).toMatchObject({ brand: 'Chat', agentName: 'Support', placeholder: 'Write a message…', endChatConfirmLabel: 'End chat', welcomeStartIcon: 'send', greetDelay: '2', greetInputDelay: '0' });
    expect(empty).toMatchObject({ quickReplies: '', hint: '', greet: '', greetHeading: '', welcomeLogo: '' });
    // Each is what the loader reads with that one field empty.
    for (const [key, value] of Object.entries(empty)) {
      expect(widgetValues(readWidget({ [key]: '' }))[key], key).toBe(value);
    }
  });
});

describe('parseWidget (the loader readers decide)', () => {
  it('image and link addresses: at most 2048 characters, and https only unless local addresses are allowed (development)', () => {
    const base = widgetValues(defaultWidget());
    const local = 'http://localhost:8080/logo.png';
    for (const [key, value] of [['launcherImage', local], ['chatbarImage', local], ['welcomeLogo', local], ['poweredByLink', local], ['welcomeTeamPhotos', `https://cdn.example.com/a.png | ${local}`]]) {
      expect(parseWidget(form({ ...base, [key!]: value! }), { allowLocalhost: false }), key).toMatchObject({ ok: false, state: { fieldErrors: { [key!]: expect.stringMatching(/https/) } } });
      expect(parseWidget(form({ ...base, [key!]: value! }), { allowLocalhost: true }), key).toMatchObject({ ok: true });
    }
    const long = `https://cdn.example.com/${'a'.repeat(2048)}.png`;
    expect(parseWidget(form({ ...base, welcomeLogo: long }), { allowLocalhost: true })).toMatchObject({ ok: false, state: { fieldErrors: { welcomeLogo: expect.stringMatching(/2048/) } } });
    expect(parseWidget(form({ ...base, welcomeLogo: 'https://cdn.example.com/logo.png' }), { allowLocalhost: false })).toMatchObject({ ok: true });
  });

  it('a hidden custom colour that is invalid never blocks a save while the design system’s colours are used; a valid one is kept', () => {
    const values = { ...widgetValues(defaultWidget()), welcomeColors: 'system', welcomeTop: 'not a colour', welcomeBottom: '#1d4ed8' };
    expect(parsed(form(values)).chat).toMatchObject({ welcomeColors: 'system', welcomeTop: '', welcomeBottom: '#1d4ed8' });
    expect(parseWidget(form({ ...values, welcomeColors: 'custom' }))).toMatchObject({ ok: false, state: { fieldErrors: { welcomeTop: expect.stringContaining('data-welcome-top') } } });
  });

  it('reads a full form, the same as the loader reads the same attributes', () => {
    const values = {
      ...widgetValues(defaultWidget()),
      brand: 'Acme',
      presence: 'online',
      expandable: 'false',
      hint: 'Need help?',
      hintTone: 'brand',
      hintArrow: 'false',
      launcherSize: 'lg',
      launcherShape: 'square',
      launcherHideOnOpen: 'true',
      launcherAttention: 'pulse',
      greetHeading: 'Welcome',
      greet: 'Questions?',
      greetDelay: '4.5',
      greetInput: 'true',
      poweredBy: 'Acme',
      poweredByLink: 'https://acme.example/about',
    };
    const widget = parsed(submitted(values));
    expect(widget).toEqual(readWidget(values));
    expect(widget.chat).toMatchObject({ brand: 'Acme', presence: 'online', expandable: false, poweredByLink: 'https://acme.example/about' });
    expect(widget.hint).toMatchObject({ text: 'Need help?', tone: 'brand', arrow: false });
    expect(widget.launcher).toEqual({ ...LAUNCHER_DEFAULTS, size: 'lg', shape: 'square', hideOnOpen: true, attention: 'pulse' });
    expect(widget.greeting).toMatchObject({ heading: 'Welcome', text: 'Questions?', delay: 4.5, input: true });
  });

  it('a partial save gives every missing group and field its default', () => {
    const groups = { layout: LAYOUT_DEFAULTS, launcher: LAUNCHER_DEFAULTS, chatbar: CHATBAR_DEFAULTS, badge: BADGE_DEFAULTS };
    expect(parsed(form({ brand: 'Acme' }))).toEqual({ ...groups, chat: { ...CHAT_DEFAULTS, brand: 'Acme' } });
    // Hint choices without a hint text, greeting choices without a heading or text: no hint, no greeting.
    expect(parsed(form({ hintTone: 'brand', greetMediaSize: 'lg' }))).toEqual({ ...groups, chat: CHAT_DEFAULTS });
    const onlyHint = parsed(form({ hint: 'Hi' }));
    expect(onlyHint).toEqual({ ...groups, hint: { text: 'Hi', ...HINT_DEFAULTS }, chat: CHAT_DEFAULTS });
    const onlyGreeting = parsed(form({ greet: 'Hello' }));
    expect(onlyGreeting).toEqual({ ...groups, greeting: { heading: '', text: 'Hello', ...GREET_DEFAULTS }, chat: CHAT_DEFAULTS });
    // The chat bar's settings apply whatever the trigger (they are used once it is the bar or the card).
    expect(parsed(form({ trigger: 'chatcard', chatbarText: 'Talk to us' }))).toMatchObject({ layout: { ...LAYOUT_DEFAULTS, trigger: 'chatcard' }, chatbar: { ...CHATBAR_DEFAULTS, text: 'Talk to us' } });
    // One launcher setting: the others keep their defaults.
    expect(parsed(form({ launcherRing: 'hover' })).launcher).toEqual({ ...LAUNCHER_DEFAULTS, ring: 'hover' });
    // Empty text takes the default copy.
    expect(parsed(form({ brand: '   ', placeholder: '' })).chat).toEqual(CHAT_DEFAULTS);
  });

  it('a checkbox: the hidden false, then true when checked (the last value wins)', () => {
    expect(parsed(form({ attachments: ['false', 'true'] })).chat.attachments).toBe(true);
    expect(parsed(form({ attachments: 'false' })).chat.attachments).toBe(false);
  });

  it('rejects what the loader rejects, on the field', () => {
    const cases: [Record<string, string>, string, RegExp][] = [
      [{ presence: 'asleep' }, 'presence', /invalid data-presence "asleep"/],
      [{ hint: 'x', hintTone: 'loud' }, 'hintTone', /invalid data-hint-tone/],
      [{ launcherSize: 'xl' }, 'launcherSize', /invalid data-launcher-size "xl"/],
      [{ launcherHideOnOpen: 'maybe' }, 'launcherHideOnOpen', /true or false/],
      [{ greet: 'x', greetMediaMotion: 'spin' }, 'greetMediaMotion', /invalid data-greet-media-motion/],
      [{ brand: 'x'.repeat(61) }, 'brand', /data-brand is longer than 60/],
      [{ hint: 'x'.repeat(121) }, 'hint', /data-hint is longer than 120/],
      [{ endChatConfirmLabel: 'x'.repeat(41) }, 'endChatConfirmLabel', /longer than 40/],
      [{ poweredByLink: 'javascript:alert(1)' }, 'poweredByLink', /invalid data-powered-by-link/],
      [{ poweredByLink: 'http://acme.example' }, 'poweredByLink', /https only/],
      [{ poweredByLink: 'not a url' }, 'poweredByLink', /an absolute URL/],
      [{ welcomeIcon: 'Bad Icon' }, 'welcomeIcon', /a registry icon name/],
      [{ greet: 'x', greetDelay: '61' }, 'greetDelay', /seconds, 0 to 60/],
      [{ greet: 'x', greetInputDelay: '-1' }, 'greetInputDelay', /seconds, 0 to 60/],
      [{ expandable: 'maybe' }, 'expandable', /true or false/],
    ];
    for (const [fields, field, message] of cases) {
      const result = parseWidget(form(fields));
      expect(result.ok, field).toBe(false);
      if (!result.ok) {
        expect(result.state.status).toBe('error');
        expect(result.state.fieldErrors?.[field], field).toMatch(message);
        expect(result.state.fieldErrors?.[field], field).not.toMatch(/\[ds-chat\]/);
      }
    }
  });

  it('allows an http link on localhost only, and only where local addresses are allowed (development)', () => {
    const result = parseWidget(form({ poweredByLink: 'http://localhost:5174/about' }), { allowLocalhost: true });
    expect(result.ok && result.value.chat.poweredByLink).toBe('http://localhost:5174/about');
  });

  it('ignores fields that are not settings (a tenant id is never read from the form)', () => {
    const widget = parsed(form({ tenant: 'globex', system: 'globex', greet: 'Hi' }));
    expect(widget).not.toHaveProperty('tenant');
    expect(widget).not.toHaveProperty('system');
  });

  it('reads the image URLs, the badge, the team, the quick replies and the backend features', () => {
    const widget = parsed(
      form({
        greet: 'Hi',
        greetImage: 'https://acme.example/wave.gif',
        launcherImage: 'https://acme.example/logo.svg',
        launcherIconFill: 'true',
        chatbarImage: 'https://acme.example/mark.png',
        badgeTone: 'brand',
        badgePulse: 'true',
        welcomeLogo: 'https://acme.example/logo.svg',
        welcomeTeam: 'Sarah | Omar',
        quickReplies: '',
        voiceCall: 'true',
        prechat: 'true',
      }),
    );
    expect(widget.greeting?.image).toBe('https://acme.example/wave.gif');
    expect(widget.launcher).toMatchObject({ image: 'https://acme.example/logo.svg', iconFill: true });
    expect(widget.chatbar?.image).toBe('https://acme.example/mark.png');
    expect(widget.badge).toEqual({ ...BADGE_DEFAULTS, tone: 'brand', pulse: true });
    expect(widget.chat).toMatchObject({ welcomeLogo: 'https://acme.example/logo.svg', welcomeTeam: 'Sarah|Omar', quickReplies: '', voiceCall: true, prechat: true });
    // Back into the form's values, and the same settings again.
    expect(parsed(submitted(widgetValues(widget)))).toEqual(widget);
  });

  it('refuses an image that is not an https URL, naming its field', () => {
    const result = parseWidget(form({ welcomeLogo: 'javascript:alert(1)' }));
    expect(result.ok).toBe(false);
  });

  it('datasetKey is the dataset name of an attribute', () => {
    expect(datasetKey('data-agent-name')).toBe('agentName');
    expect(datasetKey('data-greet-input-delay')).toBe('greetInputDelay');
    expect(datasetKey('data-hint')).toBe('hint');
    expect(datasetKey('data-launcher-hide-on-open')).toBe('launcherHideOnOpen');
  });
});

describe('widgetSnippet', () => {
  it('is the bare loader tag, whatever the settings: the look is fetched at runtime, never pasted', () => {
    expect(widgetSnippet(ORIGIN, 'acme')).toBe(`<script src="${ORIGIN}/embed/v1/loader.js" data-system="acme" async></script>`);
  });

  it('escapes the system id so it can never end the attribute', () => {
    const snippet = widgetSnippet(ORIGIN, 'acme" data-x="y');
    expect(snippet.match(/<script /g)).toHaveLength(1);
    expect(snippet).toContain('data-system="acme&quot; data-x=&quot;y"');
  });

  it('the settings the endpoint sends read back to the saved settings', () => {
    const saved = parsed(form({ brand: 'Acme', hint: 'Need help?', hintPlacement: 'top', launcherShape: 'rounded', launcherHoverDots: 'true', greetHeading: 'Hi', greetInput: 'true', welcome: 'false' }));
    const dataset = Object.fromEntries(embedAttributes(saved).map(([n, v]) => [datasetKey(n), v]));
    expect(readWidget(dataset)).toEqual(saved);
  });
});

describe('storedWidget and widgetValues', () => {
  it('absent settings are the defaults; a stored widget reads back as itself', () => {
    expect(storedWidget(undefined)).toEqual(defaultWidget());
    const saved = parsed(form({ brand: 'Acme', hint: 'Hi', greet: 'Hello' }));
    expect(storedWidget(saved)).toEqual(saved);
    expect(readWidget(widgetValues(saved))).toEqual(saved);
  });

  it('settings stored before a group or a setting existed keep them, with the defaults for the rest', () => {
    // Saved before the trigger, the chat bar, the launcher's icons and the composer limit existed.
    const { welcomeClamp: _clamp, maxLength: _max, ...olderChat } = { ...CHAT_DEFAULTS, brand: 'Acme' };
    const older = { hint: { text: 'Hi', ...HINT_DEFAULTS }, launcher: { size: 'lg', shape: 'circle', ring: 'none', hideOnOpen: false, hoverDots: false, attention: 'none' }, chat: olderChat } as unknown as EmbedWidget;
    expect(storedWidget(older)).toEqual({
      layout: LAYOUT_DEFAULTS,
      hint: older.hint,
      launcher: { ...LAUNCHER_DEFAULTS, size: 'lg' },
      chatbar: CHATBAR_DEFAULTS,
      badge: BADGE_DEFAULTS,
      chat: { ...CHAT_DEFAULTS, brand: 'Acme' },
    });
    expect(widgetValues(storedWidget(older))).toMatchObject({ trigger: 'launcher', launcherSize: 'lg', launcherIcon: '', chatbarText: CHATBAR_DEFAULTS.text, maxLength: '0', brand: 'Acme' });
  });

  it('a hand-edited, invalid file falls back to the defaults instead of breaking the Studio', () => {
    const broken = { chat: { ...CHAT_DEFAULTS, presence: 'asleep' } } as unknown as EmbedWidget;
    expect(storedWidget(broken)).toEqual(defaultWidget());
  });

  it('a stored value no longer valid is dropped alone and named: every other saved setting is kept', () => {
    // Saved when the launcher had a shape a later release removed (or edited by hand).
    const saved = parsed(form({ brand: 'KeepMe', hint: 'Keep this hint', launcherSize: 'lg' }));
    const outdated = { ...saved, launcher: { ...saved.launcher!, shape: 'hexagon' } } as unknown as EmbedWidget;
    const { widget, dropped } = readStoredWidget(outdated);
    expect(widget).toEqual(saved);
    expect(dropped).toEqual(['data-launcher-shape']);
    expect(storedWidget(outdated)).toEqual(saved);
    // Nothing invalid: nothing dropped.
    expect(readStoredWidget(saved)).toEqual({ widget: saved, dropped: [] });
    expect(readStoredWidget(undefined)).toEqual({ widget: defaultWidget(), dropped: [] });
  });
});

describe('embed settings: the widget', () => {
  let ctx: ReturnType<typeof tempStudio>;
  afterEach(() => ctx?.cleanup());
  const tenant = { ...initech, systemId: 'initech' };

  it('saves and resets the widget only: origins and keys are untouched', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    await service.addOrigin(tenant, 'https://shop.example.com');
    await service.issueKey(tenant);
    await service.issueKey(tenant);
    const before = await service.get(tenant);

    const widget = parsed(form({ brand: 'Acme', hint: 'Hi' }));
    await service.saveWidget(tenant, widget);
    const saved = await service.get(tenant);
    expect(saved.widget).toEqual(widget);
    expect({ allowedOrigins: saved.allowedOrigins, keys: saved.keys }).toEqual(before);
    expect(saved.widgetSaved).toBe(true);

    // Changing an origin keeps the widget.
    await service.addOrigin(tenant, 'https://www.example.com');
    expect((await service.get(tenant)).widget).toEqual(widget);
    await service.removeOrigin(tenant, 'https://www.example.com');

    await service.resetWidget(tenant);
    const reset = await service.get(tenant);
    expect(reset).toEqual({ ...before, widgetSaved: true });
    expect(reset).not.toHaveProperty('widget');
  });

  it('settings equal to the defaults are stored as none', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    await service.saveWidget(tenant, parsed(form({ brand: 'Acme' })));
    await service.saveWidget(tenant, defaultWidget());
    expect(await service.get(tenant)).not.toHaveProperty('widget');
  });

  it('saving or resetting the widget marks it saved, even as the defaults, so the live widget takes the Studio’s settings', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    expect((await service.get(tenant)).widgetSaved).toBeUndefined();
    await service.saveWidget(tenant, defaultWidget());
    expect(await service.get(tenant)).toMatchObject({ widgetSaved: true });
    await service.saveWidget(tenant, parsed(form({ brand: 'Acme' })));
    await service.resetWidget(tenant);
    expect(await service.get(tenant)).toMatchObject({ widgetSaved: true });
    expect(await service.get(tenant)).not.toHaveProperty('widget');
  });

  it('an older settings file without a widget reads as the defaults', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    await service.addOrigin(tenant, 'https://shop.example.com');
    const settings = await service.get(tenant);
    expect(settings.widget).toBeUndefined();
    expect(storedWidget(settings.widget)).toEqual(defaultWidget());
  });

  it('concurrent saves and origin changes are serialised: none is lost', async () => {
    ctx = tempStudio();
    const service = createEmbedSettingsService({ repository: ctx.repository, allowLocalhost: false });
    const widget = parsed(form({ brand: 'Acme' }));
    await Promise.all([
      ...Array.from({ length: 4 }, (_, i) => service.addOrigin(tenant, `https://shop${i}.example.com`)),
      service.saveWidget(tenant, widget),
      ...Array.from({ length: 4 }, (_, i) => service.addOrigin(tenant, `https://store${i}.example.com`)),
    ]);
    const settings = await service.get(tenant);
    expect(settings.allowedOrigins).toHaveLength(8);
    expect(settings.widget).toEqual(widget);
  });
});

describe('welcome card colour presets', () => {
  const white = '#ffffff';
  const nearBlack = '#1c1917';
  const defaultSystem = findSystem('default')!;
  /** Default with dark on-brand text in dark mode (as a system with a light brand colour there, e.g. a pale green). */
  const darkText: DesignSystem = { ...defaultSystem, tokens: { ...defaultSystem.tokens, dark: { ...defaultSystem.tokens.dark, 'color.foreground.on-brand': '#003913' } } };
  const custom = (colors: Record<string, string>) => ({ ...CHAT_DEFAULTS, welcomeColors: 'custom' as const, ...colors });

  it('are distinct, labelled, lower-case #rrggbb, top and bottom', () => {
    expect(new Set(WELCOME_PRESETS.map((p) => p.id)).size).toBe(WELCOME_PRESETS.length);
    expect(WELCOME_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of WELCOME_PRESETS) {
      expect(preset.label, preset.id).not.toBe('');
      for (const color of [preset.deep.top, preset.deep.bottom, preset.pale.top, preset.pale.bottom]) expect(color, preset.id).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('keep 4.5:1, bare and under the layers: the deep pair with white text, the pale pair with near-black text', () => {
    for (const preset of WELCOME_PRESETS) {
      for (const color of [preset.deep.top, preset.deep.bottom]) expect(contrastRatio(white, color), `${preset.id} deep ${color}`).toBeGreaterThanOrEqual(4.5);
      for (const color of [preset.pale.top, preset.pale.bottom]) expect(contrastRatio(nearBlack, color), `${preset.id} pale ${color}`).toBeGreaterThanOrEqual(4.5);
      // Under the layers too: no failing colour with white or near-black text.
      for (const [system, pair] of [[defaultSystem, preset.deep], [darkText, preset.pale]] as const) {
        const chat = { ...custom({ welcomeTop: pair.top, welcomeBottom: pair.bottom, welcomeTopDark: pair.top, welcomeBottomDark: pair.bottom }), welcomeFill: 'gradient' as const };
        const failing = welcomeContrasts(chat, system).filter((c) => c.ratio < 4.5 && (system === defaultSystem || c.mode === 'dark'));
        expect(failing, preset.id).toEqual([]);
      }
    }
  });

  it('are refused, never passed unchecked, on a system without the on-brand text colour', () => {
    const { ['color.foreground.on-brand']: _dark, ...dark } = defaultSystem.tokens.dark;
    const noDarkText: DesignSystem = { ...defaultSystem, tokens: { ...defaultSystem.tokens, dark } };
    const chat = { ...custom({ welcomeTop: '#1d4ed8', welcomeTopDark: '#1d4ed8' }), welcomeFill: 'solid' as const };
    expect(welcomeContrastProblem(chat, defaultSystem)).toBeUndefined();
    expect(welcomeContrastProblem(chat, noDarkText)).toMatch(/no color\.foreground\.on-brand in dark/);
    // The design system's own colours need no check.
    expect(welcomeContrastProblem({ ...chat, welcomeColors: 'system' }, noDarkText)).toBeUndefined();
  });

  it('are checked as the text sees them through the gradient layers: 4.5:1 on its own is not enough', () => {
    // #767676 is 4.54:1 with white: readable bare, not once the layers tint it towards the white text.
    expect(contrastRatio(white, '#767676')).toBeGreaterThanOrEqual(4.5);
    const chat = { ...custom({ welcomeTop: '#767676' }), welcomeFill: 'solid' as const };
    const [light] = welcomeContrasts(chat, defaultSystem);
    expect(light).toMatchObject({ mode: 'light', edge: 'top', color: '#767676' });
    expect(light.ratio).toBeLessThan(4.5);
    expect(welcomeContrastProblem(chat, defaultSystem)).toMatch(/#767676 \(\d\.\d\d:1\).*under the card's gradient layers/);
    expect(WELCOME_LAYER_TINT).toBeGreaterThan(0);
  });

  it("pick, per mode, the pair the system's text reads on, and always save", () => {
    for (const preset of WELCOME_PRESETS) {
      // White text in both modes: the deep pair in both.
      expect(presetColors(preset, defaultSystem)).toEqual({ welcomeTop: preset.deep.top, welcomeBottom: preset.deep.bottom, welcomeTopDark: preset.deep.top, welcomeBottomDark: preset.deep.bottom });
      // Dark text in dark mode: the pale pair there.
      const mixed = presetColors(preset, darkText);
      expect(mixed).toEqual({ welcomeTop: preset.deep.top, welcomeBottom: preset.deep.bottom, welcomeTopDark: preset.pale.top, welcomeBottomDark: preset.pale.bottom });
      for (const [system, colors] of [[defaultSystem, presetColors(preset, defaultSystem)], [darkText, mixed]] as const) {
        expect(welcomeContrastProblem({ ...custom(colors), welcomeFill: 'gradient' }, system), preset.id).toBeUndefined();
      }
    }
  });
});
