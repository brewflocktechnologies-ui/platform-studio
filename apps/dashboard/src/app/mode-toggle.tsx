'use client';

import { Button } from '@ds/react';
import { useColorMode } from './color-mode';

const icon = { viewBox: '0 0 24 24', width: '1.25em', height: '1.25em', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false } as const;

/**
 * One button that switches between light and dark: a moon while the page is light, a sun while it is dark. The icon and
 * the name follow `data-ds-mode` on <html> in CSS, so they are right before hydration, also while following the system.
 */
export function ModeToggle() {
  const { setPreference } = useColorMode();
  return (
    <Button
      variant="subtle"
      data-testid="mode-toggle"
      onClick={() => setPreference(document.documentElement.getAttribute('data-ds-mode') === 'dark' ? 'light' : 'dark')}
    >
      <span className="inline-flex [:root[data-ds-mode=dark]_&]:hidden">
        <svg {...icon}>
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
        <span className="sr-only">Switch to dark mode</span>
      </span>
      <span className="hidden [:root[data-ds-mode=dark]_&]:inline-flex">
        <svg {...icon}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
        <span className="sr-only">Switch to light mode</span>
      </span>
    </Button>
  );
}
