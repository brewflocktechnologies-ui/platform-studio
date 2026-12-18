'use client';

import { Button } from '@ds/react';
import { colorModeList } from '@brewflocktechnologies-ui/design-tokens';
import { useColorMode } from '../color-mode';

/** Light / Dark / System. Switching restyles the page in place: no reload, no new request. */
export function ModePicker() {
  const { preference, setPreference } = useColorMode();
  return (
    <fieldset aria-label="Colour mode" className="flex flex-col gap-s">
      {colorModeList.map((mode) => {
        const pressed = mode.id === preference;
        return (
          <Button
            key={mode.id}
            variant={pressed ? 'primary' : 'secondary'}
            aria-pressed={pressed}
            data-testid={`mode-option-${mode.id}`}
            onClick={() => setPreference(mode.id)}
          >
            {mode.label}
          </Button>
        );
      })}
    </fieldset>
  );
}
