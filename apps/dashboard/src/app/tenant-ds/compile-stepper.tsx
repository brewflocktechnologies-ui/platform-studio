/** The steps as an ordered list. Each states its outcome in words; the mark beside it is decoration. */
import { cn } from '@ds/react';
import type { Step, StepDetail, StepState } from './compile-steps';
import { cellClass, headCellClass, headRowClass, rowClass, tableClass, TableScroll } from './ui';

const marks: Record<StepState, { mark: string; className: string }> = {
  passed: { mark: '✓', className: 'bg-success-background text-success-foreground border-success-border' },
  ready: { mark: '✓', className: 'bg-success-background text-success-foreground border-success-border' },
  warning: { mark: '!', className: 'bg-warning-background text-warning-foreground border-warning-border' },
  failed: { mark: '✕', className: 'bg-danger-background text-danger-foreground border-danger-border' },
  blocked: { mark: '–', className: 'bg-background-2 text-foreground-1 border-stroke-1' },
  'not-run': { mark: '·', className: 'bg-background-2 text-foreground-1 border-stroke-2' },
};

/** What ran in a step. Open from the start when the step needs attention. */
function Detail({ step, detail }: Readonly<{ step: Step; detail: StepDetail }>) {
  return (
    <details className="rounded-surface border-thin border-stroke-2 px-m py-s" open={step.state === 'failed' || step.state === 'warning'} data-testid={`step-detail-${step.id}`}>
      <summary className="cursor-pointer text-300">
        <span className="font-semibold">{step.label}</span> <span className="text-foreground-2">{step.summary}</span>
      </summary>
      <div className="flex flex-col gap-s pt-s text-300">
        <p>
          <span className="text-foreground-2">{detail.pending ? 'Will run: ' : 'Ran: '}</span>
          {detail.functions.length ? <span className="font-monospace text-200">{detail.functions.join(' → ')}</span> : 'nothing yet'}
        </p>
        <dl className="flex flex-col gap-xxs">
          {detail.facts.map(([name, value]) => (
            <div key={name} className="flex flex-wrap gap-xs">
              <dt className="text-foreground-2">{name}:</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {detail.tables?.map((table) => (
          <TableScroll key={table.caption}>
            <table className={tableClass}>
              <caption className="px-m py-xs text-start text-200 font-semibold">{table.caption}</caption>
              <thead>
                <tr className={headRowClass}>
                  {table.head.map((h) => (
                    <th key={h} scope="col" className={headCellClass}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row) => (
                  <tr key={row.join('|')} className={rowClass}>
                    {row.map((cell, i) => (
                      // eslint-disable-next-line react/no-array-index-key -- the columns are fixed
                      <td key={i} className={`${cellClass} break-words`}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        ))}
      </div>
    </details>
  );
}

export function CompileStepper({ steps, label }: Readonly<{ steps: Step[]; label: string }>) {
  return (
    <div className="flex flex-col gap-m">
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
    <div className="flex flex-col gap-xs">
      {steps.map((step) => (step.detail ? <Detail key={step.id} step={step} detail={step.detail} /> : null))}
    </div>
    </div>
  );
}
