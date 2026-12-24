'use client';

/** The ways to start a draft (a template, the brand-basics wizard, or an import) and the picker between them. */
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { Button, cn } from '@ds/react';
import { cornerOptions, densityOptions, fontStacks } from '../../studio/options';
import type { ExportInspection } from '../../server/studio/export-zip';
import {
  importDtcgAction,
  importExportZipAction,
  importShadcnAction,
  inspectExportZipAction,
  previewSeedAction,
  startFromSeedAction,
  startFromTemplateAction,
  type SeedPreview,
} from './actions';
import { CompileStepper } from './compile-stepper';
import { uploadSteps } from './compile-steps';
import { DesignSystemPreview } from './preview';
import { SystemField } from './system-context';
import { CheckboxField, controlClass, Field, FormStatus, idleState, SelectField, Swatch } from './ui';
import { useFormAction } from './use-form-action';
import { useHydrated } from './use-hydrated';

export interface PresetOption {
  value: string;
  label: string;
}

/** The preset choice; with a single preset there is nothing to choose, so it is submitted as a hidden field. */
function PresetField({ label, name, options, error }: Readonly<{ label: string; name: string; options: PresetOption[]; error?: string }>) {
  if (options.length === 1) return <input type="hidden" name={name} value={options[0].value} />;
  return <SelectField label={label} name={name} options={options} error={error} />;
}

/** Colours the colour pickers start from (the tenant's published brand), so no colour is hardcoded here. */
export interface ColorDefaults {
  primary: string;
  secondary: string;
  neutral: string;
}

const optionList = (options: Record<string, string>) => Object.entries(options).map(([value, label]) => ({ value, label }));
const fontOptions = Object.entries(fontStacks).map(([value, { label }]) => ({ value, label }));

function ColorField({ label, name, defaultValue, error, disabled }: Readonly<{ label: string; name: string; defaultValue: string; error?: string; disabled?: boolean }>) {
  return (
    <Field label={label} error={error}>
      {(control) => (
        <input
          {...control}
          type="color"
          name={name}
          defaultValue={defaultValue}
          disabled={disabled}
          className="h-control w-24 cursor-pointer rounded-control border-thin border-stroke-1 bg-background-1 focus-visible:focus-ring disabled:cursor-not-allowed"
        />
      )}
    </Field>
  );
}

/** An optional colour: its picker is enabled (and submitted) only while its checkbox is on. */
function OptionalColorField({ label, toggleLabel, name, toggle, defaultValue, error }: Readonly<{ label: string; toggleLabel: string; name: string; toggle: string; defaultValue: string; error?: string }>) {
  const [on, setOn] = useState(false);
  return (
    <div className="flex flex-col gap-xs">
      <CheckboxField label={toggleLabel} name={toggle} checked={on} onChange={(e) => setOn(e.currentTarget.checked)} />
      <ColorField label={label} name={name} defaultValue={defaultValue} error={error} disabled={!on} />
    </div>
  );
}

export function TemplateForm({ presets, colors }: Readonly<{ presets: PresetOption[]; colors: ColorDefaults }>) {
  const { state, pending, action, onSubmit, formRef, errors } = useFormAction(startFromTemplateAction);
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-m" aria-label="Start from a template">
      <SystemField />
      <PresetField label="Template" name="preset" options={presets} error={errors.preset} />
      <OptionalColorField label="Brand colour" toggleLabel="Replace the brand colour" name="brand" toggle="overrideBrand" defaultValue={colors.primary} error={errors.brand} />
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          Use template
        </Button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

/** Brand basics with a live preview: every change recompiles (debounced) without saving. */
export function SeedWizard({ colors }: Readonly<{ colors: ColorDefaults }>) {
  const { state, pending, action, onSubmit, formRef: form, errors } = useFormAction(startFromSeedAction);
  const [preview, setPreview] = useState<SeedPreview>();
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);

  const refresh = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!form.current) return;
      const data = new FormData(form.current);
      const request = ++latest.current;
      startTransition(async () => {
        const next = await previewSeedAction(data);
        // Responses can arrive out of order: only the newest request updates the preview.
        if (request === latest.current) setPreview(next);
      });
    }, 250);
  };

  useEffect(() => {
    refresh();
    return () => clearTimeout(timer.current);
    // Once on mount: later refreshes come from the form's change events.
  }, []);

  return (
    <div className="flex flex-col gap-l">
      <form ref={form} action={action} onSubmit={onSubmit} onChange={refresh} className="flex flex-col gap-m" aria-label="Brand basics">
      <SystemField />
        <div className="flex flex-wrap gap-l">
          <ColorField label="Brand colour" name="primary" defaultValue={colors.primary} error={errors.primary} />
          <OptionalColorField label="Secondary colour" toggleLabel="Use a secondary colour" name="secondary" toggle="useSecondary" defaultValue={colors.secondary} error={errors.secondary} />
          <OptionalColorField label="Neutral colour" toggleLabel="Use a neutral colour" name="neutral" toggle="useNeutral" defaultValue={colors.neutral} error={errors.neutral} />
        </div>
        <div className="grid gap-m md:grid-cols-3">
          <SelectField label="Font family" name="font" options={fontOptions} error={errors.font} />
          <SelectField label="Corner style" name="corner" options={optionList(cornerOptions)} defaultValue="rounded" error={errors.corner} />
          <SelectField label="Density" name="density" options={optionList(densityOptions)} error={errors.density} />
        </div>
        <div>
          <Button type="submit" variant="primary" disabled={pending} data-testid="seed-submit">
            Use these basics
          </Button>
        </div>
        <FormStatus state={state} />
      </form>
      {/* Always in the tree, so problems that appear while typing are announced. */}
      <output className="block text-300 text-danger-foreground" data-testid="seed-preview-status">
        {preview?.errors.length ? (
          <ul>
            {preview.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ) : null}
      </output>
      {preview?.system ? (
        <div data-testid="seed-preview">
          <DesignSystemPreview system={preview.system} label="Brand basics preview" />
        </div>
      ) : null}
    </div>
  );
}

function FileField({ label, name, error, multiple, hint }: Readonly<{ label: string; name: string; error?: string; multiple?: boolean; hint?: string }>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => <input {...control} type="file" name={name} multiple={multiple} accept=".json,application/json" className={controlClass} />}
    </Field>
  );
}

export function DtcgImportForm({ presets }: Readonly<{ presets: PresetOption[] }>) {
  const { state, pending, action, onSubmit, formRef, errors } = useFormAction(importDtcgAction);
  const [kind, setKind] = useState<'modes' | 'resolver'>('modes');
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-m" aria-label="Import DTCG tokens">
      <SystemField />
      <fieldset className="flex flex-col gap-xs">
        <legend className="text-300 font-semibold">Files</legend>
        {(['modes', 'resolver'] as const).map((value) => (
          <label key={value} className="flex items-center gap-s text-300">
            <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="accent-brand" />
            {value === 'modes' ? 'One file per mode (light and/or dark)' : 'A Resolver document and the files it references'}
          </label>
        ))}
      </fieldset>
      {kind === 'modes' ? (
        <div className="grid gap-m md:grid-cols-2">
          <FileField label="Light tokens (.json)" name="light" error={errors.light} />
          <FileField label="Dark tokens (.json)" name="dark" error={errors.dark} hint="Optional: dark is generated from light when missing." />
        </div>
      ) : (
        <div className="grid gap-m md:grid-cols-2">
          <FileField label="Resolver document (.json)" name="resolver" error={errors.resolver} />
          <FileField label="Referenced files (.json)" name="files" multiple error={errors.files} hint="Matched to $ref by file name." />
        </div>
      )}
      <PresetField label="Fill gaps from" name="extends" options={presets} error={errors.extends} />
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          Import tokens
        </Button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

/**
 * A design tool's export as one zip (Material Theme Builder, Fluent 2). Choosing the file asks the server what is in it
 * (vendor, colour schemes, warnings) without saving anything; submitting converts it there and imports the result.
 * Without JavaScript the form still posts: the light and dark schemes default to the folders named `light` and `dark`.
 */
export function ExportZipForm({ presets }: Readonly<{ presets: PresetOption[] }>) {
  const { state, pending, action, onSubmit, formRef, errors } = useFormAction(importExportZipAction);
  const [inspection, setInspection] = useState<ExportInspection>();
  const [light, setLight] = useState('');
  const [dark, setDark] = useState('');
  const [, startTransition] = useTransition();
  const latest = useRef(0);
  // The chosen file's steps: undefined until one is chosen. `earlier` is the outcome of the file before it.
  const [upload, setUpload] = useState<{ earlier: typeof state }>();

  const inspect = (choice: { light: string; dark: string }) => {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    const zip = data.get('zip');
    if (!(zip instanceof File) || zip.size === 0) {
      setInspection(undefined);
      setUpload(undefined);
      return;
    }
    data.set('light', choice.light);
    data.set('dark', choice.dark);
    const request = ++latest.current;
    startTransition(async () => {
      const next = await inspectExportZipAction(data);
      // Responses can arrive out of order: only the newest request updates the form.
      if (request !== latest.current) return;
      setInspection(next);
      setLight(next.light ?? '');
      setDark(next.dark ?? '');
    });
  };

  const schemes = inspection?.schemes ?? [];
  // Each list holds the schemes whose surface really is of its mode (the folder name is not trusted), plus the current choice so a wrong-mode pick stays visible with its warning. An export with none of a mode lists everything.
  const optionsFor = (mode: 'light' | 'dark', chosen: string) => {
    const own = schemes.filter((s) => s.mode === mode || s.folder === chosen);
    return (own.some((s) => s.mode === mode) ? own : schemes).map((s) => ({ value: s.folder, label: `${s.folder} (${s.primary})` }));
  };
  const primaryOf = (folder: string) => schemes.find((s) => s.folder === folder)?.primary;
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-m" aria-label="Import a design tool export">
      <SystemField />
      <Field label="Export (.zip)" error={errors.zip ?? inspection?.error} hint="A Material Theme Builder export or a Fluent 2 export. It is converted on the server by the platform's rules; nothing in it is run.">
        {(control) => <input {...control} type="file" name="zip" accept=".zip,application/zip" onChange={() => {
          setInspection(undefined);
          setUpload({ earlier: state });
          inspect({ light: '', dark: '' });
        }} className={controlClass} data-testid="zip-file" />}
      </Field>
      <div aria-live="polite" data-testid="zip-steps">
        {upload ? <CompileStepper label="Upload checks" steps={uploadSteps({ inspection, result: upload.earlier === state ? idleState : state })} /> : null}
      </div>
      {inspection?.vendor ? (
        <p className="text-300 text-foreground-2" data-testid="zip-vendor">
          Detected: {inspection.vendor.label}.
        </p>
      ) : null}
      {schemes.length > 0 ? (
        <div className="grid gap-m md:grid-cols-2">
          <div className="flex flex-col gap-xs">
            <SelectField
              label="Light scheme"
              name="light"
              options={optionsFor('light', light)}
              value={light}
              onChange={(e) => {
                setLight(e.currentTarget.value);
                inspect({ light: e.currentTarget.value, dark });
              }}
              error={errors.light}
            />
            {primaryOf(light) ? <Swatch value={primaryOf(light)!} /> : null}
          </div>
          <div className="flex flex-col gap-xs">
            <SelectField
              label="Dark scheme"
              name="dark"
              options={optionsFor('dark', dark)}
              value={dark}
              onChange={(e) => {
                setDark(e.currentTarget.value);
                inspect({ light, dark: e.currentTarget.value });
              }}
              error={errors.dark}
            />
            {primaryOf(dark) ? <Swatch value={primaryOf(dark)!} /> : null}
          </div>
        </div>
      ) : null}
      {/* Always in the tree, so a warning that appears after a scheme change is announced. */}
      <div aria-live="polite" className="text-300 text-warning-foreground" data-testid="zip-warnings">
        {inspection?.warnings.length ? (
          <ul>
            {inspection.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}
      </div>
      {inspection?.suggestions?.length ? (
        <div className="flex flex-col gap-s" data-testid="zip-suggestions">
          {(
            [
              ['hue', 'Closest in hue to the light scheme:'],
              ['export', "This export's own dark schemes:"],
            ] as const
          ).map(([group, heading]) => {
            const items = inspection.suggestions!.filter((s) => s.group === group);
            return items.length ? (
              <div key={group} className="flex flex-wrap items-center gap-s" data-testid={`zip-suggestions-${group}`}>
                <span className="text-300 text-foreground-2">{heading}</span>
                {items.map((s) => (
                  <Button
                    key={s.folder}
                    type="button"
                    variant="secondary"
                    data-testid={`zip-suggest-${s.folder}`}
                    onClick={() => {
                      setDark(s.folder);
                      inspect({ light, dark: s.folder });
                    }}
                  >
                    {s.folder} ({s.primary})
                  </Button>
                ))}
              </div>
            ) : null;
          })}
        </div>
      ) : null}
      <PresetField label="Fill gaps from" name="extends" options={presets} error={errors.extends} />
      <div>
        <Button type="submit" variant="primary" disabled={pending} data-testid="zip-import-submit">
          Convert and import
        </Button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function ShadcnImportForm({ presets }: Readonly<{ presets: PresetOption[] }>) {
  const { state, pending, action, onSubmit, formRef, errors } = useFormAction(importShadcnAction);
  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="flex flex-col gap-m" aria-label="Import a shadcn theme">
      <SystemField />
      <Field label="Theme CSS" error={errors.css} hint="Paste the :root and .dark blocks from your globals.css. It is parsed, never passed through.">
        {(control) => <textarea {...control} name="css" rows={10} spellCheck={false} className={cn(controlClass, 'py-s font-monospace')} />}
      </Field>
      <PresetField label="Fill gaps from" name="extends" options={presets} error={errors.extends} />
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          Import theme
        </Button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export interface Source {
  id: string;
  label: string;
  heading: string;
  form: ReactNode;
}

/** Shows one way to start a draft at a time. Without JavaScript there is no picker and every form is on the page. */
export function SourcePicker({ sources }: Readonly<{ sources: Source[] }>) {
  const hydrated = useHydrated();
  const [selected, setSelected] = useState(sources[0].id);
  return (
    <div className="flex flex-col gap-l">
      {hydrated ? (
        <fieldset className="flex flex-wrap gap-s" data-testid="source-picker">
          <legend className="sr-only">Start from</legend>
          {sources.map((source) => (
            <label
              key={source.id}
              className="cursor-pointer rounded-control border-thin border-stroke-2 px-m py-xs text-300 has-checked:border-brand has-checked:bg-background-2 has-checked:font-semibold has-focus-visible:focus-ring"
            >
              <input type="radio" name="source" value={source.id} checked={selected === source.id} onChange={() => setSelected(source.id)} className="sr-only" />
              {source.label}
            </label>
          ))}
        </fieldset>
      ) : null}
      {sources.map((source, i) => (
        // `hidden`, not unmounted: a form keeps what was entered while another source is looked at.
        <div key={source.id} data-source="" hidden={selected !== source.id}>
          <section aria-labelledby={`start-${source.id}`} className={cn('flex flex-col gap-m', !hydrated && i > 0 && 'border-t-thin border-stroke-2 pt-l')}>
            <h3 id={`start-${source.id}`}>{source.heading}</h3>
            {source.form}
          </section>
        </div>
      ))}
    </div>
  );
}
