'use client';

/**
 * One tenant in the admin themes gallery: its name, host and system, and a few colours per mode. The full
 * light and dark preview (React and Lit components in the tenant's tokens) is loaded only when the card is
 * opened, from the public `/ds/...` files, so a page of many tenants stays light.
 */
import { useState, type ToggleEvent } from 'react';
import { cn } from '@ds/react';
import type { DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
import type { ThemeEntry } from '../../../server/themes';
import { DesignSystemPreview } from '../preview';
import { Swatch } from '../ui';

type Preview = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; system: DesignSystem } | { status: 'error'; message: string };

async function loadSystem(id: string, version: string): Promise<DesignSystem> {
  const get = async (file: string) => {
    const response = await fetch(`/ds/${id}/${version}/${file}`);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    return response.json() as Promise<unknown>;
  };
  const [manifest, tokens] = await Promise.all([get('manifest.json'), get('tokens.json')]);
  return { manifest, tokens } as DesignSystem;
}

export function ThemeCard({ entry, studioUrl }: Readonly<{ entry: ThemeEntry; studioUrl: string }>) {
  const { tenant, systemId, key, version, own, colors, problem } = entry;
  const isDefault = entry.default;
  const [preview, setPreview] = useState<Preview>({ status: 'idle' });
  let statusLabel = 'Built-in (not published yet)';
  if (problem) statusLabel = 'Unavailable';
  else if (!isDefault) statusLabel = 'Design system variant';
  else if (own) statusLabel = 'Own design system';

  async function onToggle(event: ToggleEvent<HTMLDetailsElement>) {
    if (!event.currentTarget.open || preview.status !== 'idle' || !version) return;
    setPreview({ status: 'loading' });
    try {
      setPreview({ status: 'ready', system: await loadSystem(systemId, version) });
    } catch (error) {
      setPreview({ status: 'error', message: error instanceof Error ? error.message : 'The design system could not be loaded.' });
    }
  }

  return (
    <details onToggle={onToggle} className={cn('rounded-surface border-thin border-stroke-2 bg-surface-card p-l', !isDefault && 'ms-l')} data-testid={`theme-card-${key}`}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-l gap-y-xs">
        <span className="text-400 font-semibold" data-testid={`theme-name-${key}`}>
          {tenant.name}
        </span>
        <span className="font-monospace text-200 text-foreground-2">{tenant.host}</span>
        <span className="font-monospace text-200 text-foreground-2" data-testid={`theme-system-${key}`}>
          {systemId}
          {version ? `@${version}` : ''}
        </span>
        <span className="text-200 text-foreground-2" data-testid={`theme-status-${key}`}>
          {statusLabel}
        </span>
      </summary>

      <div className="mt-m flex flex-col gap-m">
        {problem ? (
          <p className="text-300 text-danger-foreground" data-testid={`theme-problem-${key}`}>
            {problem}
          </p>
        ) : null}
        {colors ? (
          <dl className="grid gap-m md:grid-cols-2">
            {(['light', 'dark'] as const).map((mode) => (
              <div key={mode} className="flex flex-col gap-xs" data-testid={`theme-colors-${key}-${mode}`}>
                <dt className="text-300 font-semibold">{mode === 'light' ? 'Light' : 'Dark'}</dt>
                <dd className="flex flex-wrap gap-m">
                  <Swatch value={colors[mode].brand} />
                  <Swatch value={colors[mode].canvas} />
                  <Swatch value={colors[mode].text} />
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <p className="text-300">
          <a href={studioUrl} className="text-brand-foreground underline">
            Open {tenant.name}&apos;s Studio
          </a>
        </p>
        {preview.status === 'loading' ? <p className="text-300 text-foreground-2">Loading the preview…</p> : null}
        {preview.status === 'error' ? (
          <p role="alert" className="text-300 text-danger-foreground">
            The preview could not be loaded: {preview.message}
          </p>
        ) : null}
        {preview.status === 'ready' ? <DesignSystemPreview system={preview.system} label={`${tenant.name} preview`} /> : null}
      </div>
    </details>
  );
}
