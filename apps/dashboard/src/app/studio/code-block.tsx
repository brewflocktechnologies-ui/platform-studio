'use client';

/**
 * A code sample in a square box, with a copy button in its top end corner. The copy state
 * ("Copied") is announced. Without JavaScript there is no button (it could not copy): the code is
 * still in the page, ready to select.
 */
import { useEffect, useState } from 'react';
import { Button, cn } from '@ds/react';
import { useHydrated } from './use-hydrated';

type CopyState = 'idle' | 'copied' | 'failed';

const copyLabel: Record<CopyState, string> = { idle: 'Copy', copied: 'Copied', failed: 'Copy failed: select the code and copy it' };

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function CodeBlock({ code, label, testid }: Readonly<{ code: string; /** What the code is, for the copy button's name. */ label: string; testid?: string }>) {
  const [state, setState] = useState<CopyState>('idle');
  const hydrated = useHydrated();
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setState('copied');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="relative border-thin border-stroke-2 bg-background-2">
      {hydrated ? (
        // Over the code's top end corner, taking no room of its own (the code keeps clear of it).
        <div className="absolute end-xxs top-xxs flex items-center gap-s bg-background-2">
          <span role="status" className="text-200 text-foreground-2">
            {state === 'idle' ? '' : copyLabel[state]}
          </span>
          <Button
            type="button"
            size="small"
            variant="subtle"
            icon={state === 'copied' ? <CheckIcon /> : <CopyIcon />}
            aria-label={`${copyLabel[state === 'copied' ? 'copied' : 'idle']}: ${label}`}
            title={copyLabel[state === 'copied' ? 'copied' : 'idle']}
            onClick={copy}
            data-testid={testid ? `${testid}-copy` : undefined}
          />
        </div>
      ) : null}
      <pre className={cn('overflow-x-auto p-m font-monospace text-200 whitespace-pre-wrap wrap-break-word', hydrated && 'pe-xxxl')} data-testid={testid}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
