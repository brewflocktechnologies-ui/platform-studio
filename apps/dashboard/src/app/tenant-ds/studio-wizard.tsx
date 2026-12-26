'use client';

/**
 * The admin host's layout of the Studio: one step at a time, starting with the tenant to design.
 * Every step stays in the page (`hidden`), so forms keep what was entered; without JavaScript all of it shows.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, cn } from '@ds/react';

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

/** A chevron beside the circles, to the step before or after; off at that end. */
function StepArrow({ label, path, target, onSelect }: Readonly<{ label: string; path: string; target?: string; onSelect: (id: string) => void }>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={!target}
      onClick={() => onSelect(target!)}
      className="flex size-[2rem] shrink-0 cursor-pointer items-center justify-center rounded-full text-brand-foreground focus-visible:focus-ring disabled:cursor-default disabled:text-foreground-2 disabled:opacity-40"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} />
      </svg>
    </button>
  );
}

/** The numbered circles joined by a line: filled for the open step and the steps done before it; a step ahead that has a check result shows it in the number's colour. A step's result is also read out to screen readers. */
function Stepper({ steps, current, onSelect }: Readonly<{ steps: WizardStep[]; current: string; onSelect: (id: string) => void }>) {
  const index = steps.findIndex((s) => s.id === current);
  const line = (reached: boolean) => cn('absolute top-[1rem] h-[2px] w-1/2', reached ? 'bg-brand' : 'bg-stroke-2');
  return (
    <nav aria-label="Studio steps" className="flex items-start gap-xs py-xs">
      <StepArrow label="Previous step" path="M15 5l-7 7 7 7" target={steps[index - 1]?.id} onSelect={onSelect} />
      <ol className="flex min-w-0 flex-1 overflow-x-auto" data-testid="wizard-steps">
        {steps.map((step, i) => {
          const mark = step.mark ? marks[step.mark] : undefined;
          const active = i === index;
          const done = i < index;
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
                    active
                      ? 'border-brand bg-brand text-on-brand'
                      : done
                        ? 'border-success-foreground bg-success-background text-success-foreground'
                        : cn('border-stroke-2 bg-surface-card', mark?.className ?? 'text-foreground-1'),
                  )}
                >
                  {i + 1}
                </span>
                <span className={cn('text-200 whitespace-nowrap', active ? 'font-semibold text-foreground-1' : 'text-foreground-2')}>{step.label}</span>
                {mark ? <span className="sr-only">, {mark.text}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>
      <StepArrow label="Next step" path="M9 5l7 7-7 7" target={steps[index + 1]?.id} onSelect={onSelect} />
    </nav>
  );
}

export function StudioWizard({
  steps,
  initialStep,
  draftStamp,
}: Readonly<{ steps: WizardStep[]; initialStep?: string; draftStamp?: string }>) {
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
  // A listener on the wrapper, not an `onClick` on it: the wrapper is no control, it only watches the links inside.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const follow = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest('a[href^="#"]');
      const target = link && document.getElementById(link.getAttribute('href')!.slice(1));
      const step = target?.closest<HTMLElement>('[data-step]')?.dataset.step;
      if (!target || !step || step === current) return;
      event.preventDefault();
      go(step);
      requestAnimationFrame(() => target.scrollIntoView());
    };
    element.addEventListener('click', follow);
    return () => element.removeEventListener('click', follow);
  });

  const index = steps.findIndex((s) => s.id === current);
  return (
    <div ref={root} className="flex flex-col gap-l">
      {/* Only the current step is in the first paint, so nothing shows all at once while the page loads; without JavaScript the `html:not([data-js])` rule in globals.css shows every step. */}
      <div data-wizard-nav="">
        <Stepper steps={steps} current={current} onSelect={go} />
      </div>

      {steps.map((step) => (
        <div key={step.id} data-step={step.id} hidden={step.id !== current}>
          <div className="flex flex-col gap-l">{step.content}</div>
        </div>
      ))}

      <div data-wizard-nav="" className="flex justify-between gap-m">
          <Button type="button" variant="secondary" disabled={index === 0} onClick={() => go(steps[index - 1].id)} data-testid="wizard-back">
            Back
          </Button>
          <Button type="button" variant="primary" disabled={index === steps.length - 1} onClick={() => go(steps[index + 1].id)} data-testid="wizard-next">
            Next
          </Button>
      </div>
    </div>
  );
}
