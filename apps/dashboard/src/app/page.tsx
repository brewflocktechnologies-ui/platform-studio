import { Button, Card } from '@ds/react';

const kpis = [
  { label: 'Monthly recurring revenue', value: '$48,290', note: '+12.4% vs. last month' },
  { label: 'Active users', value: '3,184', note: '+5.1% in the last 30 days' },
  { label: 'Churn rate', value: '2.3%', note: '+0.4 pts vs. last month' },
  { label: 'Open tickets', value: '27', note: 'Unchanged this week' },
];

export default function OverviewPage() {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-l">
        <div className="flex flex-col gap-xs">
          <h1 className="text-700 leading-600">Overview</h1>
          <p className="text-400 text-foreground-2">How your workspace is doing this month.</p>
        </div>
        <Button variant="primary" data-testid="primary-action">
          New report
        </Button>
      </div>

      <section aria-label="Key metrics" className="flex flex-wrap gap-l">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="flex-1 basis-56">
            <p className="text-200 font-medium text-foreground-2">{kpi.label}</p>
            <p className="mt-s text-600 font-semibold">{kpi.value}</p>
            <p className="mt-s text-200 text-foreground-3">{kpi.note}</p>
          </Card>
        ))}
      </section>
    </>
  );
}
