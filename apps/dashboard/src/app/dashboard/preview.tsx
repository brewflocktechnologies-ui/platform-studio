'use client';

/**
 * Side-by-side preview of a draft design system: light and dark, each with the
 * React (@ds/react) and Lit (@ds/lit) specimens of the contract components plus
 * a chat exchange.
 *
 * Each mode is a local DesignSystemProvider that writes the draft's tokens inline
 * on its own `.ds-root` wrapper; Lit components inherit them through their shadow
 * roots. The draft's tokens.css is never added to the page, so its selectors
 * cannot collide with the published system that styles the Studio itself.
 */
import { useMemo, type DetailedHTMLProps, type HTMLAttributes, type ReactNode } from 'react';
import { DesignSystemProvider } from '@ds/engine/react';
import { Button, Card, Input } from '@ds/react';
import { colorModes, type ColorMode, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';

type LitElementProps<T = object> = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & T;

// The Lit tags this preview renders (registered by /vendor/ds-lit.js, client-side only).
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'ds-button': LitElementProps<{ variant?: 'primary' | 'secondary' | 'subtle' }>;
      'ds-input': LitElementProps<{ label: string; hint?: string; placeholder?: string }>;
      'ds-card': LitElementProps<{ heading?: string; subheading?: string }>;
      'ds-message-bubble': LitElementProps<{ sender: 'own' | 'other' | 'system'; author?: string; time?: string; delivery?: string }>;
    }
  }
}

const modeLabels: Record<ColorMode, string> = { light: 'Light', dark: 'Dark' };

function Specimen({ runtime, children }: Readonly<{ runtime: string; children: ReactNode }>) {
  return (
    <div className="flex flex-col gap-m" data-runtime={runtime.toLowerCase()}>
      <p className="text-200 font-semibold text-foreground-2">{runtime}</p>
      {children}
    </div>
  );
}

function ReactSpecimen() {
  return (
    <Specimen runtime="React">
      <div className="flex flex-wrap gap-s">
        <Button variant="primary" data-testid="preview-react-primary">
          Continue
        </Button>
        <Button>Cancel</Button>
      </div>
      <Input label="Email" placeholder="you@example.com" hint="We reply within a day." />
      <Card title="Order summary" subtitle="Surface, stroke and radius" headingLevel={4}>
        <p className="text-300 text-foreground-2">Two items, ready to ship.</p>
      </Card>
      <fieldset className="flex flex-col gap-xs" aria-label="Chat (React)">
        <p className="max-w-80 self-start rounded-surface border-thin border-stroke-2 bg-surface-card px-m py-s">Hi! How can we help?</p>
        <p className="max-w-80 self-end rounded-surface bg-brand px-m py-s text-on-brand">Where is my order?</p>
      </fieldset>
    </Specimen>
  );
}

// Once /vendor/ds-lit.js has registered the tags (it can run before React hydrates, e.g. after a client
// navigation or a cached script), Lit upgrades the server-rendered elements and reflects defaults such as
// size="medium" onto them. That is expected, so these elements opt out of the hydration attribute check.
function LitSpecimen() {
  return (
    <Specimen runtime="Lit">
      <div className="flex flex-wrap gap-s">
        <ds-button variant="primary" data-testid="preview-lit-primary" suppressHydrationWarning>
          Continue
        </ds-button>
        <ds-button suppressHydrationWarning>Cancel</ds-button>
      </div>
      <ds-input label="Email" placeholder="you@example.com" hint="We reply within a day." suppressHydrationWarning />
      <ds-card heading="Order summary" subheading="Surface, stroke and radius" suppressHydrationWarning>
        <p>Two items, ready to ship.</p>
      </ds-card>
      <fieldset className="flex flex-col gap-xs" aria-label="Chat (Lit)">
        <ds-message-bubble sender="other" author="Support" suppressHydrationWarning>
          Hi! How can we help?
        </ds-message-bubble>
        <ds-message-bubble sender="own" author="You" suppressHydrationWarning>
          Where is my order?
        </ds-message-bubble>
      </fieldset>
    </Specimen>
  );
}

/**
 * `label` names the preview region (e.g. "Draft preview"). The specimens are `inert`:
 * they show the draft, they are not controls of this page (not focusable, not announced).
 */
export function DesignSystemPreview({ system, label }: Readonly<{ system: DesignSystem; label: string }>) {
  const systems = useMemo(() => [system], [system]);
  return (
    <section aria-label={label} className="grid gap-l md:grid-cols-2">
      <p className="sr-only">A visual preview; its sample controls are not interactive.</p>
      {colorModes.map((mode) => (
        <div key={mode} className="flex min-w-0 flex-col gap-s" data-testid={`preview-${mode}`}>
          <p className="text-300 font-semibold">{modeLabels[mode]}</p>
          <div className="overflow-hidden rounded-surface border-thin border-stroke-2" inert>
            <DesignSystemProvider scope="local" systems={systems} system={system.manifest.id} mode={mode}>
              <div className="flex flex-col gap-xl p-l">
                <ReactSpecimen />
                <LitSpecimen />
              </div>
            </DesignSystemProvider>
          </div>
        </div>
      ))}
    </section>
  );
}
