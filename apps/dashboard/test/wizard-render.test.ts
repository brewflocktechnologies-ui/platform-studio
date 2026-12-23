import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StudioWizard } from '../src/app/tenant-ds/studio-wizard';

describe('StudioWizard markup', () => {
  it('sends only the current step visible, the others hidden', () => {
    const html = renderToString(
      createElement(StudioWizard, {
        initialStep: 'b',
        steps: [
          { id: 'a', label: 'A', content: createElement('p', null, 'first') },
          { id: 'b', label: 'B', content: createElement('p', null, 'second') },
        ],
      }),
    );
    expect(html).toContain('data-step="b"');
    expect(html).toMatch(/data-step="a" hidden/);
    expect(html).not.toMatch(/data-step="b" hidden/);
  });
});
