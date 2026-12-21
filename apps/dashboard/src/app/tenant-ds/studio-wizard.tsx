'use client';

/**
 * The admin host's layout of the Studio: the design system one step at a time, the tenants in a view of their own.
 * Every step stays in the page (`hidden`), so forms keep what was entered; without JavaScript all of it shows.
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Button, cn } from '@ds/react';
import { useHydrated } from './use-hydrated';

export interface WizardStep {
  id: string;
  label: string;
  /** The draft's state on this step; absent where there is nothing to report. */
  mark?: 'passed' | 'warning' | 'failed' | 'blocked';
  content: ReactNode;
}

const marks = {
  passed: { sign: '✓', text: 'passed', className: 'text-success-foreground' },
  warning: { sign: '!', text: 'has warnings', className: 'text-warning-foreground' },
  failed: { sign: '✕', text: 'failed', className: 'text-danger-foreground' },
  blocked: { sign: '–', text: 'blocked', className: 'text-foreground-2' },
};

const tabClass = 'cursor-pointer border-b-thick px-m py-s text-300 focus-visible:focus-ring';
const selectedClass = 'border-brand font-semibold text-brand-foreground';
const idleClass = 'border-transparent text-foreground-1';

/** The numbered circles joined by a line: filled for the open step, outlined in the brand colour up to it. */
function Stepper({ steps, current, onSelect }: Readonly<{ steps: WizardStep[]; current: string; onSelect: (id: string) => void }>) {
  const index = steps.findIndex((s) => s.id === current);
  const line = (reached: boolean) => cn('absolute top-[1rem] h-[2px] w-1/2', reached ? 'bg-brand' : 'bg-stroke-2');
  return (
    <nav aria-label="Studio steps">
      <ol className="flex overflow-x-auto py-xs" data-testid="wizard-steps">
        {steps.map((step, i) => {
          const mark = step.mark ? marks[step.mark] : undefined;
          const active = i === index;
          return (
            <li key={step.id} className="relative min-w-[5.5rem] flex-1">
              {i > 0 ? <span aria-hidden="true" className={cn(line(i <= index), 'left-0')} /> : null}
              {i < steps.length - 1 ? <span aria-hidden="true" className={cn(line(i < index), 'right-0')} /> : null}
              <button
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => onSelect(step.id)}
                className="relative flex w-full cursor-pointer flex-col items-center gap-xs rounded-control focus-visible:focus-ring"
                data-testid={`wizard-${step.id}`}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-[2rem] items-center justify-center rounded-full border-thick text-300 font-semibold',
                    active ? 'border-brand bg-brand text-on-brand' : cn('bg-surface-card', i < index ? 'border-brand' : 'border-stroke-2', mark?.className ?? 'text-foreground-1'),
                  )}
                >
                  {mark ? mark.sign : i + 1}
                </span>
                <span className={cn('text-200 whitespace-nowrap', active ? 'font-semibold text-brand-foreground' : 'text-foreground-1')}>{step.label}</span>
                {mark ? <span className="sr-only">, {mark.text}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function StudioWizard({
  steps,
  tenants,
  initialStep,
  draftStamp,
}: Readonly<{ steps: WizardStep[]; tenants: ReactNode; initialStep?: string; draftStamp?: string }>) {
  const hydrated = useHydrated();
  const [view, setView] = useState<'system' | 'tenants'>('system');
  const [current, setCurrent] = useState(() => (steps.some((s) => s.id === initialStep) ? initialStep! : steps[0].id));
  const stamp = useRef(draftStamp);

  // The address keeps the step, so a reload stays on it.
  const go = (id: string) => {
    setCurrent(id);
    const url = new URL(window.location.href);
    url.searchParams.set('step', id);
    window.history.replaceState(window.history.state, '', url);
  };

  // A new draft made on the Start step moves on to its checks; a change made elsewhere stays put.
  useEffect(() => {
    if (stamp.current === draftStamp) return;
    stamp.current = draftStamp;
    if (draftStamp && current === 'start') go('draft');
  });

  // A link to a section (#…) may point into another step: show that step first.
  const follow = (event: MouseEvent) => {
    const link = (event.target as HTMLElement).closest('a[href^="#"]');
    const target = link && document.getElementById(link.getAttribute('href')!.slice(1));
    const step = target?.closest<HTMLElement>('[data-step]')?.dataset.step;
    if (!target || !step || step === current) return;
    event.preventDefault();
    go(step);
    requestAnimationFrame(() => target.scrollIntoView());
  };

  const index = steps.findIndex((s) => s.id === current);
  return (
    <div className="flex flex-col gap-l" onClick={follow}>
      {hydrated ? (
        <div className="flex gap-s" data-testid="studio-views">
          {(['system', 'tenants'] as const).map((id) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={cn(tabClass, view === id ? selectedClass : idleClass)} data-testid={`view-${id}`}>
              {id === 'system' ? 'Design system' : 'Tenants'}
            </button>
          ))}
        </div>
      ) : null}

      <div hidden={hydrated && view !== 'tenants'} className="flex flex-col gap-l">
        {tenants}
      </div>

      <div hidden={hydrated && view !== 'system'}>
        <div className="flex flex-col gap-l">
          {hydrated ? <Stepper steps={steps} current={current} onSelect={go} /> : null}

          {steps.map((step) => (
            <div key={step.id} data-step={step.id} hidden={hydrated && step.id !== current}>
              <div className="flex flex-col gap-l">{step.content}</div>
            </div>
          ))}

          {hydrated ? (
            <div className="flex justify-between gap-m">
              <Button type="button" variant="secondary" disabled={index === 0} onClick={() => go(steps[index - 1].id)} data-testid="wizard-back">
                Back
              </Button>
              <Button type="button" variant="primary" disabled={index === steps.length - 1} onClick={() => go(steps[index + 1].id)} data-testid="wizard-next">
                Next
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
