/** The steps as an ordered list. Each states its outcome in words; the mark beside it is decoration. */
import { cn } from '@ds/react';
import type { Step, StepState } from './compile-steps';

const marks: Record<StepState, { mark: string; className: string }> = {
  passed: { mark: '✓', className: 'bg-success-background text-success-foreground border-success-border' },
  ready: { mark: '✓', className: 'bg-success-background text-success-foreground border-success-border' },
  warning: { mark: '!', className: 'bg-warning-background text-warning-foreground border-warning-border' },
  failed: { mark: '✕', className: 'bg-danger-background text-danger-foreground border-danger-border' },
  blocked: { mark: '–', className: 'bg-background-2 text-foreground-1 border-stroke-1' },
  'not-run': { mark: '·', className: 'bg-background-2 text-foreground-1 border-stroke-2' },
};

export function CompileStepper({ steps, label }: Readonly<{ steps: Step[]; label: string }>) {
  return (
    <ol aria-label={label} className="flex flex-wrap gap-y-m" data-testid="compile-stepper">
      {steps.map((step) => {
        const { mark, className } = marks[step.state];
        const body = (
          <>
            <span aria-hidden="true" className={cn('flex size-control items-center justify-center rounded-full border-thin font-semibold', className)}>
              {mark}
            </span>
            <span className="text-300 font-semibold text-foreground-1">{step.label}</span>
            <span className="text-200 text-foreground-2">{step.summary}</span>
          </>
        );
        const layout = 'flex flex-col items-center gap-xxs px-xs text-center';
        return (
          <li key={step.id} className="min-w-24 flex-1" data-testid={`step-${step.id}`} data-state={step.state}>
            {step.target ? (
              <a href={`#${step.target}`} className={cn(layout, 'rounded-control hover:underline focus-visible:focus-ring')}>
                {body}
              </a>
            ) : (
              <span className={layout}>{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
