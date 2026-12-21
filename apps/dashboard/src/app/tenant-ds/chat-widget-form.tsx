'use client';

/**
 * The Customisation page's form (/chat-widget-customisation), laid out as the old chat widget customisation form: its tabs, the
 * Appearance accordions and their section cards (`chat-widget-catalog.ts`). Only the tabs with settings
 * are shown: Appearance, Layout, Features, Forms and Code Snippet.
 *
 * - Settings the embed reads from its loader's `data-*` attributes are editable; the preview reads
 *   them with the loader's own `readWidget`, and saving validates them again on the server.
 * - Only those settings are shown: the looks the design system's tokens control (edited in the
 *   Studio), what needs the chat backend and what is not carried over stay in the catalogue, out
 *   of the form.
 *
 * Without JavaScript every tab and accordion is still in the page (the tabs need script), and the
 * form submits as usual.
 */
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react';
import { Button, cn } from '@ds/react';
import {
  GREET_MAX_DELAY_SEC,
  readWidget,
  type EmbedWidget,
} from '@ds/embed/config';
import { widgetFieldSpecs, type FieldSpec } from './chat-widget-fields';
import { colorModes, type ColorMode, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import { resetWidgetAction, saveWidgetAction } from './actions';
import { SystemField } from './system-context';
import { chatWidgetCatalog, type CatalogRow, type CatalogSection } from './chat-widget-catalog';
import { ChatWidgetPreview, previewAreaOf, previewDevices, type PreviewDevice, type PreviewFocus } from './chat-widget-preview';
import { CodeBlock } from './code-block';
import { CheckboxField, controlClass, Field, FormStatus } from './ui';
import { useFormAction } from './use-form-action';
import { useHydrated } from './use-hydrated';
import { presetColors, WELCOME_MIN_CONTRAST, WELCOME_PRESETS, welcomeContrasts } from './welcome-colors';

/** The welcome card's own colours: shown while its colour source is custom. */
const WELCOME_COLOR_KEYS: ReadonlySet<string> = new Set(['welcomeTop', 'welcomeBottom', 'welcomeTopDark', 'welcomeBottomDark']);


/**
 * The catalogue as the Studio shows it: only the rows with settings (and the snippet). The looks the design system's
 * tokens control, what needs the chat backend, what is not carried over and the notes about the old controls stay in
 * the catalogue, which still places every old config path. Sections, accordions and tabs left empty are not shown.
 */
const studioCatalog = chatWidgetCatalog
  .map((tab) => ({
    ...tab,
    accordions: tab.accordions
      .map((accordion) => ({
        ...accordion,
        sections: accordion.sections.map((section) => ({ ...section, rows: section.rows.filter((row) => row.keys || row.snippet) })).filter((section) => section.rows.length > 0),
      }))
      .filter((accordion) => accordion.sections.length > 0),
  }))
  .filter((tab) => tab.accordions.length > 0);

const ZOOMS = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5] as const;
const modeLabels: Record<ColorMode, string> = { light: 'Light', dark: 'Dark' };
const deviceLabels: Record<PreviewDevice, string> = { desktop: 'Desktop', mobile: 'Mobile' };

/** The fields as the loader reads them, or `undefined` while one is invalid. */
function previewOf(values: Record<string, string>): EmbedWidget | undefined {
  try {
    return readWidget(values);
  } catch {
    return undefined;
  }
}

/** Sample greeting copy for the preview while the settings have none (the rest of the greeting's settings apply). */
const SAMPLE_GREETING = { greetHeading: 'Hi there 👋', greet: 'Questions? We’re here to help.' };

/** The greeting the preview shows while its fields are edited and none is set: the settings with sample copy. */
function sampleGreetingOf(values: Record<string, string>): NonNullable<EmbedWidget['greeting']> | undefined {
  return previewOf({ ...values, ...SAMPLE_GREETING })?.greeting;
}

interface ChatWidgetEditorProps {
  /** The saved settings as form values (dataset names). */
  saved: Record<string, string>;
  /** What Reset goes back to, as form values: the built-in defaults, or for a variant the default system's settings. */
  defaults: Record<string, string>;
  /** What each field reads as when left empty (`emptyFieldValues`): shown as its placeholder and said in its hint. */
  emptied: Record<string, string>;
  /** The picked design system (published), for the preview. */
  system: DesignSystem;
  /** The snippet with the saved settings (the Code Snippet tab). */
  snippet: string;
  /** For a variant: the default system it follows (`own` false: not saved on its own yet). */
  follows?: { systemId: string; own: boolean };
}

export function ChatWidgetEditor({ saved, defaults, emptied, system, snippet, follows }: Readonly<ChatWidgetEditorProps>) {
  const [values, setValues] = useState(saved);
  const [tab, setTab] = useState(studioCatalog[0]!.id);
  // The part of the widget the last edit changed (the preview shows it), and Replay presses.
  const [focus, setFocus] = useState<PreviewFocus>();
  const [replay, setReplay] = useState(0);
  const [mode, setMode] = useState<ColorMode>('light');
  // As the embed, which follows the visitor's colour scheme: start from this browser's (after hydration).
  useEffect(() => {
    if (matchMedia('(prefers-color-scheme: dark)').matches) setMode('dark');
  }, []);
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  // Fit by default: the whole preview in view, scaled down as one (the widget on a site never is).
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  // What fit came to; unknown until the preview is measured.
  const [scale, setScale] = useState<number>();
  const hydrated = useHydrated();
  const save = useFormAction(saveWidgetAction);
  const reset = useFormAction(resetWidgetAction);
  const current = useMemo(() => previewOf(values), [values]);
  // While a field is invalid, the preview keeps the last settings that were valid.
  const [lastValid, setLastValid] = useState<EmbedWidget>(() => previewOf(saved) ?? readWidget({}));
  useEffect(() => {
    if (current) setLastValid(current);
  }, [current]);

  // After Reset, the fields show the defaults again (the page's snippet is already the defaults'). Once per Reset: each
  // later Save refreshes the page with a new `defaults` object, which must not undo the edits saved since.
  const appliedReset = useRef(reset.state);
  useEffect(() => {
    if (reset.state === appliedReset.current) return;
    appliedReset.current = reset.state;
    if (reset.state.status === 'success') setValues(defaults);
  }, [reset.state, defaults]);

  // After a rejected save, the first invalid field is shown and focused, wherever it is: in another tab, or in a
  // closed accordion (useFormAction's own focus cannot reach a hidden field).
  const invalidField = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (save.state.status !== 'error') return;
    const field = save.formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!field) return;
    const details = field.closest('details');
    if (details) details.open = true;
    const panel = field.closest<HTMLElement>('[role="tabpanel"]');
    if (panel) setTab(panel.id.replace('chat-widget-panel-', ''));
    invalidField.current = field;
  }, [save.state, save.formRef]);
  useEffect(() => {
    const field = invalidField.current;
    if (!field) return;
    field.focus();
    // Hidden until the tab's render shows it: tried again then.
    if (document.activeElement === field) invalidField.current = null;
  });

  const set = useCallback((key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setFocus((f) => ({ area: previewAreaOf(key), key, n: (f?.n ?? 0) + 1 }));
  }, []);
  // Read only while it can show: a greeting field is being edited and none is set (one `readWidget` per keystroke, not two).
  const sampleGreeting = useMemo(() => (focus?.area === 'greeting' && !current?.greeting ? sampleGreetingOf(values) : undefined), [focus, current, values]);
  // From fit (any scale), the next step out or in.
  const at = scale ?? 1;
  const zoomOut = () => setZoom([...ZOOMS].reverse().find((z) => z < at - 0.001) ?? ZOOMS[0]);
  const zoomIn = () => setZoom(ZOOMS.find((z) => z > at + 0.001) ?? ZOOMS.at(-1)!);
  const percent = scale === undefined ? '' : `${Math.round(scale * 100)}%`;

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const ids = studioCatalog.map((t) => t.id);
    const at = ids.indexOf(tab);
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const next = { ArrowRight: rtl ? at - 1 : at + 1, ArrowLeft: rtl ? at + 1 : at - 1, Home: 0, End: ids.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const id = ids[(next + ids.length) % ids.length]!;
    setTab(id);
    document.getElementById(`chat-widget-tab-${id}`)?.focus();
  };

  // The same object until a value, an error or the system changes: the section cards (memo) then skip the renders the
  // preview's zoom, mode, device and scale cause.
  const rowContext = useMemo<RowContext>(() => ({ values, errors: save.errors, onChange: set, snippet, system, emptied }), [values, save.errors, set, snippet, system, emptied]);

  return (
    // Wide: one row as tall as the page's pinned area; only the form column scrolls.
    <div className="grid gap-xl lg:min-h-0 lg:flex-1 lg:grid-cols-5 lg:grid-rows-1">
      <div className="flex min-w-0 flex-col gap-l lg:col-span-2 lg:overflow-y-auto lg:pe-s lg:pb-xxl" data-testid="chat-widget-scroll">
        {follows && !follows.own ? (
          <p className="rounded-control border-thin border-stroke-2 px-m py-s text-300 text-foreground-2" data-testid="chat-widget-follows">
            This design system uses {follows.systemId}&apos;s chat widget settings until you save its own here.
          </p>
        ) : null}
        <form ref={save.formRef} action={save.action} onSubmit={save.onSubmit} className="flex flex-col gap-l" aria-label="Chat widget">
          <SystemField />
          {hydrated ? (
            <div role="tablist" aria-label="Customisation" className="flex flex-wrap gap-xs border-b-thin border-stroke-2 pb-s">
              {studioCatalog.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`chat-widget-tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`chat-widget-panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  onKeyDown={onTabKey}
                  className={cn(
                    'rounded-control px-m py-xs text-300 font-semibold focus-visible:focus-ring',
                    tab === t.id ? 'bg-brand text-on-brand' : 'text-foreground-2 hover:bg-background-subtle-hover',
                  )}
                  data-testid={`chat-widget-tab-${t.id}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ) : null}

          {studioCatalog.map((t) => (
            <div
              key={t.id}
              id={`chat-widget-panel-${t.id}`}
              {...(hydrated ? { role: 'tabpanel', 'aria-labelledby': `chat-widget-tab-${t.id}`, hidden: tab !== t.id } : {})}
              className="flex flex-col gap-m"
              data-testid={`chat-widget-panel-${t.id}`}
            >
              <h3 className="text-500 font-semibold">{t.label} Settings</h3>
              {t.accordions.map((accordion, index) =>
                accordion.title ? (
                  <details
                    key={accordion.id}
                    name="chat-widget-accordion"
                    open={index === 0}
                    className="rounded-surface border-thin border-stroke-2 bg-surface-card"
                    data-testid={`chat-widget-accordion-${accordion.id}`}
                  >
                    <summary className="cursor-pointer rounded-surface px-l py-m font-semibold focus-visible:focus-ring">
                      <h4 className="inline text-400">{accordion.title}</h4>
                    </summary>
                    <div className="flex flex-col gap-m px-l pb-l">
                      {accordion.sections.map((section) => (
                        <SectionCard key={section.title || 'general'} section={section} heading="h5" context={rowContext} />
                      ))}
                    </div>
                  </details>
                ) : (
                  accordion.sections.map((section) => <SectionCard key={section.title || 'general'} section={section} heading="h4" context={rowContext} />)
                ),
              )}
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-s border-t-thin border-stroke-2 pt-l">
            <Button type="submit" variant="primary" disabled={save.pending} data-testid="chat-widget-save">
              Save chat widget
            </Button>
            <p className="text-200 text-foreground-3">Saving stores every field on every tab, as shown here.</p>
          </div>
          <FormStatus state={save.state} />
        </form>
        <form ref={reset.formRef} action={reset.action} onSubmit={reset.onSubmit} className="flex flex-col gap-s" aria-label="Reset to defaults">
          <SystemField />
          {/* Required, and checked again by the server: a reset replaces every setting and cannot be undone. */}
          <CheckboxField
            name="confirm"
            value="reset"
            required
            label={follows ? `Replace every setting with ${follows.systemId}'s. This cannot be undone.` : 'Replace every setting with the defaults. This cannot be undone.'}
            error={reset.errors.confirm}
            data-testid="chat-widget-reset-confirm"
          />
          <div>
            <Button type="submit" disabled={reset.pending} data-testid="chat-widget-reset">
              {follows ? `Reset to ${follows.systemId}'s settings` : 'Reset to defaults'}
            </Button>
          </div>
          <FormStatus state={reset.state} />
        </form>
      </div>

      {/* Scrolls only if the window is too short for even the smallest fit, so nothing is out of reach. */}
      <div className="flex min-w-0 flex-col gap-m lg:col-span-3 lg:min-h-0 lg:overflow-y-auto" data-testid="chat-preview-column">
        <div className="flex flex-wrap items-center gap-m">
          <p className="me-auto text-400 font-semibold">Live preview</p>
          <Button
            size="small"
            onClick={() => {
              setFocus(undefined);
              setReplay((n) => n + 1);
            }}
            aria-label="Replay: a new visit, from the closed widget and the greeting"
            data-testid="chat-preview-replay"
          >
            Replay
          </Button>
          <ToggleGroup label="Colour mode" options={colorModes} labels={modeLabels} value={mode} onChange={setMode} testid="chat-preview-mode" />
          <ToggleGroup label="Device" options={previewDevices} labels={deviceLabels} value={device} onChange={setDevice} testid="chat-preview-device" />
          <div className="flex items-center gap-xs" role="group" aria-label="Zoom">
            <Button size="small" onClick={zoomOut} disabled={scale === undefined || scale <= ZOOMS[0]} aria-label="Zoom out" data-testid="chat-preview-zoom-out">
              −
            </Button>
            <Button
              size="small"
              variant="subtle"
              onClick={() => setZoom('fit')}
              // The name starts with the visible text (WCAG 2.5.3).
              aria-label={zoom === 'fit' ? `Fit ${percent}`.trimEnd() + ': the preview fits the window' : `${percent}: fit to the window`}
              aria-pressed={zoom === 'fit'}
              data-fit={zoom === 'fit' ? '' : undefined}
              data-testid="chat-preview-zoom"
            >
              {zoom === 'fit' ? `Fit ${percent}`.trimEnd() : percent}
            </Button>
            <Button size="small" onClick={zoomIn} disabled={scale === undefined || scale >= ZOOMS.at(-1)!} aria-label="Zoom in" data-testid="chat-preview-zoom-in">
              +
            </Button>
          </div>
        </div>
        {/* Always in the tree, so the warning is announced when it appears. */}
        <p role="status" className="text-300 text-warning-foreground empty:hidden">
          {current ? null : <span data-testid="chat-preview-stale">A field is invalid: the preview shows the last valid settings.</span>}
        </p>
        <p className="text-300 text-foreground-2">
          Try it as a visitor: open the chat, start a conversation, send a message. Editing a field shows the part it changes.
        </p>
        <ChatWidgetPreview
          system={system}
          widget={current ?? lastValid}
          sampleGreeting={sampleGreeting}
          focus={focus}
          replay={replay}
          mode={mode}
          device={device}
          zoom={zoom}
          onScale={setScale}
        />
      </div>
    </div>
  );
}

function ToggleGroup<T extends string>({
  label,
  options,
  labels,
  value,
  onChange,
  testid,
}: Readonly<{ label: string; options: readonly T[]; labels: Record<T, string>; value: T; onChange: (value: T) => void; testid: string }>) {
  return (
    <div className="flex flex-wrap items-center gap-xs" role="group" aria-label={label}>
      {options.map((o) => (
        <Button key={o} size="small" variant={value === o ? 'primary' : 'secondary'} aria-pressed={value === o} onClick={() => onChange(o)} data-testid={`${testid}-${o}`}>
          {labels[o]}
        </Button>
      ))}
    </div>
  );
}

interface RowContext {
  values: Record<string, string>;
  errors: Record<string, string>;
  onChange: (key: string, value: string) => void;
  snippet: string;
  /** The design system being edited: the colour pickers start from its colours, and the contrast note checks against its text. */
  system: DesignSystem;
  emptied: Record<string, string>;
}

/** The design system's colour a welcome colour field replaces (where its picker starts while the field is empty). */
function systemColorOf(key: string, system: DesignSystem): string {
  const tokens = system.tokens[key.endsWith('Dark') ? 'dark' : 'light'];
  return (key.startsWith('welcomeTop') ? tokens['color.brand.background'] : tokens['color.brand.background-gradient-end']) ?? '';
}

const isHexColor = (value: string | undefined): value is string => value !== undefined && /^#[0-9a-f]{6}$/i.test(value.trim());

/**
 * One click to a colour scheme for the welcome card: the design system's own, or a preset, which fills the four custom
 * colours with the pair this system's text reads best on in each mode. The fields below stay editable.
 */
function WelcomePresets({ values, system, onChange }: Readonly<{ values: Record<string, string>; system: DesignSystem; onChange: (key: string, value: string) => void }>) {
  const custom = values.welcomeColors === 'custom';
  const swatch = (top: string, bottom: string) => (
    <span aria-hidden="true" className="inline-block size-em shrink-0 rounded-circular border-thin border-stroke-1" style={{ backgroundImage: `linear-gradient(${top}, ${bottom})` }} />
  );
  const brand = system.tokens.light;
  return (
    <div className="flex flex-col gap-xs">
      <p className="text-200 text-foreground-3" id="welcome-presets-label">
        Colour presets: one click, readable with this design system&apos;s text in light and dark mode.
      </p>
      <div className="flex flex-wrap gap-xs" role="group" aria-labelledby="welcome-presets-label" data-testid="chat-widget-presets">
        <Button
          type="button"
          variant={custom ? 'secondary' : 'primary'}
          aria-pressed={!custom}
          data-testid="chat-widget-preset-system"
          onClick={() => onChange('welcomeColors', 'system')}
        >
          {swatch(brand['color.brand.background'] ?? '', brand['color.brand.background-gradient-end'] ?? brand['color.brand.background'] ?? '')}
          Design system
        </Button>
        {WELCOME_PRESETS.map((preset) => {
          const colors = presetColors(preset, system);
          const pressed = custom && Object.entries(colors).every(([key, value]) => values[key]?.trim().toLowerCase() === value);
          return (
            <Button
              key={preset.id}
              type="button"
              variant={pressed ? 'primary' : 'secondary'}
              aria-pressed={pressed}
              data-testid={`chat-widget-preset-${preset.id}`}
              onClick={() => {
                onChange('welcomeColors', 'custom');
                for (const [key, value] of Object.entries(colors)) onChange(key, value);
              }}
            >
              {swatch(colors.welcomeTop, colors.welcomeBottom)}
              {preset.label}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

/** The text's contrast on each custom welcome colour, as saving checks it. */
function WelcomeContrastNote({ values, system }: Readonly<{ values: Record<string, string>; system: DesignSystem }>) {
  const color = (key: string) => (isHexColor(values[key]) ? values[key].trim().toLowerCase() : '');
  const contrasts = welcomeContrasts(
    {
      welcomeFill: values.welcomeFill === 'solid' ? 'solid' : 'gradient',
      welcomeColors: values.welcomeColors === 'custom' ? 'custom' : 'system',
      welcomeTop: color('welcomeTop'),
      welcomeBottom: color('welcomeBottom'),
      welcomeTopDark: color('welcomeTopDark'),
      welcomeBottomDark: color('welcomeBottomDark'),
    },
    system,
  );
  if (values.welcomeColors !== 'custom') return null;
  if (!contrasts.length) return <p className="text-200 text-foreground-3" data-testid="chat-widget-contrast">Choose a top colour: until then the welcome card uses the design system&apos;s colours.</p>;
  return (
    <ul className="flex flex-col gap-xxs text-200" data-testid="chat-widget-contrast" aria-label="Text contrast on the welcome card, under its gradient layers">
      {contrasts.map((c) => {
        const ok = c.ratio >= WELCOME_MIN_CONTRAST;
        return (
          <li key={`${c.mode}-${c.edge}`} className={ok ? 'text-foreground-2' : 'font-semibold text-danger-foreground'} data-ok={ok}>
            {c.mode === 'light' ? 'Light' : 'Dark'} {c.edge} {c.color}: text {c.ratio.toFixed(2)}:1 {ok ? '(readable)' : `(needs ${WELCOME_MIN_CONTRAST}:1: saving is refused)`}
          </li>
        );
      })}
    </ul>
  );
}

const SectionCard = memo(function SectionCard({ section, heading: Heading, context }: Readonly<{ section: CatalogSection; heading: 'h4' | 'h5'; context: RowContext }>) {
  return (
    <section className="flex flex-col gap-m rounded-surface border-thin border-stroke-2 bg-background-1 p-m">
      {section.title ? (
        <div className="flex flex-col gap-xxs">
          <Heading className="text-400 font-semibold">{section.title}</Heading>
          {section.description ? <p className="text-200 text-foreground-3">{section.description}</p> : null}
        </div>
      ) : null}
      {section.rows.map((row) => (
        <Row key={`${row.label}|${row.paths.join(',')}|${row.keys?.join(',') ?? ''}`} row={row} context={context} />
      ))}
    </section>
  );
});

/** One row of the old form: its settings (and their note), or the snippet. */
function Row({ row, context }: Readonly<{ row: CatalogRow; context: RowContext }>) {
  if (row.snippet) {
    return (
      <div className="flex flex-col gap-s">
        <p className="text-300 text-foreground-2">
          Paste this before the closing body tag of every page that shows the chat, once. The look is saved here and reaches the live chat within about a minute, without a new paste.
          Allow each site&apos;s origin and issue a secret on the Studio&apos;s Embed card.
        </p>
        <CodeBlock code={context.snippet} label="the snippet" testid="chat-widget-snippet" />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-s border-t-thin border-stroke-2 pt-s first:border-t-0 first:pt-0" data-testid="chat-widget-row">
      {/* The old label, unless the one field below already says it. */}
      {row.keys?.length === 1 && widgetFieldSpecs[row.keys[0]!]!.label.toLowerCase() === row.label.toLowerCase() ? null : (
        <p className="text-300 font-semibold text-foreground-1">{row.label}</p>
      )}
      {row.keys?.includes('welcomeColors') ? <WelcomePresets values={context.values} system={context.system} onChange={context.onChange} /> : null}
      {row.keys ? (
        <div className="grid gap-m sm:grid-cols-2">
          {row.keys.map((key) => {
            const spec = widgetFieldSpecs[key]!;
            const field = (
              <WidgetField field={spec} value={context.values[key] ?? ''} empty={context.emptied[key]} error={context.errors[key]} onChange={context.onChange} swatch={systemColorOf(key, context.system)} />
            );
            // The welcome colours only matter with custom colours; hidden, they are still sent and kept.
            if (WELCOME_COLOR_KEYS.has(key)) {
              return (
                <div key={key} hidden={context.values.welcomeColors !== 'custom'}>
                  {field}
                </div>
              );
            }
            return <Fragment key={key}>{field}</Fragment>;
          })}
        </div>
      ) : null}
      {row.keys?.includes('welcomeTop') ? <WelcomeContrastNote values={context.values} system={context.system} /> : null}
      {row.note ? <p className="text-200 text-foreground-3">{row.note}</p> : null}
    </div>
  );
}

/** The input's type and limits for a text, seconds or count field. */
function inputProps(field: Exclude<FieldSpec, { kind: 'choice' | 'flag' }>): InputHTMLAttributes<HTMLInputElement> {
  switch (field.kind) {
    case 'seconds':
      return { type: 'number', min: 0, max: GREET_MAX_DELAY_SEC, step: 0.5, inputMode: 'decimal' };
    case 'count':
      return { type: 'number', min: 0, max: field.max, step: 1, inputMode: 'numeric' };
    case 'color':
      return { type: 'text', maxLength: 7, placeholder: '#rrggbb', spellCheck: false, autoComplete: 'off' };
    default:
      return { type: 'text', ...(field.url ? { inputMode: 'url' } : {}), maxLength: field.max, ...(field.placeholder ? { placeholder: field.placeholder } : {}) };
  }
}

function WidgetField({
  field,
  value,
  empty,
  error,
  onChange,
  swatch,
}: Readonly<{ field: FieldSpec; value: string; empty?: string; error?: string; onChange: (key: string, value: string) => void; swatch?: string }>) {
  if (field.kind === 'flag') {
    return (
      <div className="flex flex-col gap-xs">
        {/* An unchecked box submits nothing: this sends false, and a checked box's true comes after it. */}
        <input type="hidden" name={field.key} value="false" />
        <CheckboxField
          name={field.key}
          value="true"
          label={field.label}
          checked={value === 'true'}
          onChange={(e) => onChange(field.key, e.currentTarget.checked ? 'true' : 'false')}
          hint={field.hint}
          error={error}
          data-testid={`chat-widget-${field.key}`}
        />
      </div>
    );
  }
  // A copy field or a number left empty takes its default (the loader's reader): the field shows it and says so.
  const fallback = field.kind === 'text' || field.kind === 'seconds' || field.kind === 'count' ? empty : undefined;
  const hint = fallback ? [field.hint, `Empty: ${fallback}.`].filter(Boolean).join(' ') : field.hint;
  return (
    <Field label={field.label} hint={hint} error={error}>
      {(control) => {
        if (field.kind === 'color') {
          // The text field holds the value (empty is allowed); the picker is a shortcut that starts from the system's colour.
          const picked = isHexColor(value) ? value.trim().toLowerCase() : swatch;
          return (
            <div className="flex gap-s">
              <input {...control} name={field.key} value={value} onChange={(e) => onChange(field.key, e.currentTarget.value)} className={controlClass} data-testid={`chat-widget-${field.key}`} {...inputProps(field)} />
              {isHexColor(picked) ? (
                <input
                  type="color"
                  value={picked}
                  onChange={(e) => onChange(field.key, e.currentTarget.value)}
                  aria-label={`${field.label}: pick a colour`}
                  className="min-h-input w-xxl shrink-0 cursor-pointer rounded-input border-thin border-stroke-1 bg-background-1"
                  data-testid={`chat-widget-${field.key}-picker`}
                />
              ) : null}
            </div>
          );
        }
        return field.kind === 'choice' ? (
          <select {...control} name={field.key} value={value} onChange={(e) => onChange(field.key, e.currentTarget.value)} className={controlClass} data-testid={`chat-widget-${field.key}`}>
            {field.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...control}
            name={field.key}
            value={value}
            onChange={(e) => onChange(field.key, e.currentTarget.value)}
            className={controlClass}
            data-testid={`chat-widget-${field.key}`}
            placeholder={fallback || undefined}
            {...inputProps(field)}
          />
        );
      }}
    </Field>
  );
}
