import type { Meta, StoryObj } from '@storybook/react-vite';
import { DesignSystemProvider } from '@ds/engine/react';
import { builtInSystems } from '@brewflocktechnologies-ui/design-tokens/catalog';
import { colorModes, type ColorMode, type ColorModePreference, type DesignSystem } from '@brewflocktechnologies-ui/design-tokens';
// Tenants published on the platform, loaded by the Storybook dev server (empty when the platform is not configured).
import platformCatalog from 'virtual:ds-platform-catalog';
import { Button, Card, Input } from './index.ts';

/** One column: a tenant and the system that renders it. */
interface TenantSpecimen {
  id: string;
  name: string;
  description: string;
  system: DesignSystem;
}

const platformSystem = builtInSystems.find((s) => s.manifest.id === 'default')!;
/** The built-in Platform default, then every tenant system published on the platform, once each. */
const tenants: TenantSpecimen[] = [
  { id: 'default', name: 'Platform', description: 'The built-in default design system.', system: platformSystem },
  ...platformCatalog.systems.map((s) => ({
    id: s.id,
    name: s.tenant?.name ?? s.label,
    description: `Published on the platform as ${s.id}.`,
    system: s.system,
  })),
];
const systems = tenants.map((t) => t.system);

function Specimen({ theme, mode }: Readonly<{ theme: TenantSpecimen; mode?: ColorMode }>) {
  const modeLabel = mode === 'light' ? 'Light' : 'Dark';
  return (
    <section
      aria-label={mode ? `${theme.name} ${mode}` : theme.name}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--ds-spacing-l)',
        padding: 'var(--ds-spacing-xxl)',
        height: '100%',
      }}
    >
      <header>
        <h2>
          {theme.name}
          {mode ? ` · ${modeLabel}` : ''}
        </h2>
        <p style={{ margin: 0, color: 'var(--ds-color-foreground-3)', fontSize: 'var(--ds-font-size-200)' }}>
          {theme.description}
        </p>
      </header>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--ds-spacing-s)' }}>
        <Button variant="primary">Primary</Button>
        <Button>Secondary</Button>
        <Button variant="subtle">Subtle</Button>
        <Button disabled>Disabled</Button>
      </div>
      <Input label="Project name" placeholder="Apollo" hint="Visible to your whole workspace." />
      <Input label="Budget" defaultValue="abc" error="Enter a number." />
      <Card
        title="Quarterly summary"
        subtitle="Updated 5 minutes ago"
        actions={
          <Button size="small" variant="subtle">
            Share
          </Button>
        }
        footer={<Button variant="primary">Open</Button>}
      >
        Active users grew 18% while churn held steady.
      </Card>
    </section>
  );
}

const grid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(calc(var(--ds-spacing-xxxl) * 9), 1fr))',
  minHeight: '100vh',
} as const;

/**
 * The same three component implementations rendered under each tenant at once.
 * Each column is its own local provider; only the canonical `--ds-*` values differ.
 */
function TenantsSideBySide({ mode }: Readonly<{ mode: ColorModePreference }>) {
  return (
    <div style={grid}>
      {tenants.map((tenant) => (
        <DesignSystemProvider key={tenant.id} systems={systems} scope="local" system={tenant.id} mode={mode}>
          <Specimen theme={tenant} />
        </DesignSystemProvider>
      ))}
    </div>
  );
}

/** Every tenant in both colour modes: one local provider per tenant and mode. */
function LightAndDark() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
      {tenants.flatMap((theme) =>
        colorModes.map((mode) => (
          <DesignSystemProvider key={`${theme.id}-${mode}`} systems={systems} scope="local" system={theme.id} mode={mode}>
            <Specimen theme={theme} mode={mode} />
          </DesignSystemProvider>
        )),
      )}
    </div>
  );
}

const meta = {
  title: 'Showcase/Tenants side by side',
  component: TenantsSideBySide,
  parameters: { layout: 'fullscreen', skipProvider: true },
} satisfies Meta<typeof TenantsSideBySide>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TenantsSideBySideStory: Story = {
  name: 'Tenants side by side',
  args: { mode: 'light' },
  render: (args, context) => <TenantsSideBySide mode={((context.globals.mode as ColorModePreference | undefined) ?? args.mode) as ColorModePreference} />,
};

export const LightAndDarkStory: Story = {
  name: 'Light and dark',
  args: { mode: 'light' },
  render: () => <LightAndDark />,
};
