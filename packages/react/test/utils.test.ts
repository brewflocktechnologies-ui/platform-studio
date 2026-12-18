import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn, themeScales } from '../src/lib/utils';

const styles = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');

/** Keys of one theme namespace in styles.css, e.g. `--radius-control` → `control`. */
function themeKeys(namespace: string): string[] {
  const re = new RegExp(`^\\s*--${namespace}-([a-z0-9-]+?)(?:--[a-z-]+)?:`, 'gm');
  return [...new Set([...styles.matchAll(re)].map((m) => m[1]))].sort();
}

describe('cn', () => {
  it.each(Object.entries(themeScales))('knows every %s name the stylesheet defines', (namespace, names) => {
    expect([...names].sort()).toEqual(themeKeys(namespace));
  });

  it('tells sizes from colours and later conflicting classes win', () => {
    expect(cn('text-300 text-foreground-1', 'text-200')).toBe('text-foreground-1 text-200');
    expect(cn('border-thin border-stroke-1', 'border-danger-border')).toBe('border-thin border-danger-border');
    expect(cn('border-b-stroke-accessible', 'border-danger-border')).toBe('border-danger-border');
    expect(cn('min-h-control px-control-x', 'min-h-control-small px-s')).toBe('min-h-control-small px-s');
    expect(cn('focus:indicator-brand', 'focus:indicator-danger')).toBe('focus:indicator-danger');
    expect(cn('rounded-control', 'rounded-surface')).toBe('rounded-surface');
  });
});
