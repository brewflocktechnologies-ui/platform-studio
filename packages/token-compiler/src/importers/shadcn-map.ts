/**
 * shadcn/ui theme variables → canonical tokens: the inverse of the shadcn bridge
 * (proposal 001 §4). One canonical slot per shadcn variable. Variables with no
 * slot here (`--card-foreground`, `--chart-*`, `--sidebar-*`, …) are reported as
 * unmapped; their canonical counterparts come from the base or derive rules.
 */
import type { CanonicalTokenName } from '@ds/tokens';

export const shadcnToCanonical: Readonly<Record<string, CanonicalTokenName>> = {
  '--background': 'color.surface.canvas',
  '--foreground': 'color.foreground.1',
  '--card': 'color.surface.card',
  '--popover': 'color.surface.raised',
  '--primary': 'color.brand.background',
  '--primary-foreground': 'color.foreground.on-brand',
  '--secondary': 'color.background.2',
  '--muted': 'color.background.3',
  '--muted-foreground': 'color.foreground.2',
  '--accent': 'color.background.1-hover',
  '--destructive': 'color.status.danger.foreground',
  '--border': 'color.stroke.2',
  '--input': 'color.stroke.1',
  '--ring': 'color.focus.stroke-outer',
  '--radius': 'radius.medium',
};

/** The shadcn variable that translucent colours are composited over (shadcn paints them on the page background). */
export const shadcnBackdrop = '--background';
