'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@ds/react';
import { serializeSystemCookie } from '@ds/engine/next';

export interface SystemOption {
  id: string;
  label: string;
}

/**
 * The tenant's design systems (shown only when there is more than one). The choice is a cookie, like the colour mode;
 * the server validates it against the tenant's list on every request. A system has its own stylesheet, so the page is
 * re-rendered by the server (no full reload) rather than restyled in place.
 */
export function SystemPicker({ systems, current }: Readonly<{ systems: SystemOption[]; current: string }>) {
  const router = useRouter();
  return (
    <fieldset aria-label="Design system" className="flex flex-col gap-s">
      {systems.map((system) => {
        const pressed = system.id === current;
        return (
          <Button
            key={system.id}
            variant={pressed ? 'primary' : 'secondary'}
            aria-pressed={pressed}
            data-testid={`system-option-${system.id}`}
            onClick={() => {
              document.cookie = serializeSystemCookie(system.id, { secure: window.location.protocol === 'https:' });
              router.refresh();
            }}
          >
            {system.label}
          </Button>
        );
      })}
    </fieldset>
  );
}
