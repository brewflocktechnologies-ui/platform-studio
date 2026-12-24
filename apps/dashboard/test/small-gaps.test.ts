/** Small pieces that had no test: stored widget settings that cannot be read, a checkbox with a hint and an error, and the frame-ancestors route. */
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement as h } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { defaultWidget, readStoredWidget } from '../src/server/studio/widget';
import { draftFontFaceCss } from '../src/server/studio/fonts';

const route = vi.hoisted(() => ({ respond: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../src/server/embed/frame-ancestors', () => ({ respondFrameAncestors: route.respond }));
vi.mock('../src/server/embed/platform', () => ({ embedApi: async () => ({ panelFrameAncestors: async (system: string) => `ancestors:${system}` }) }));

describe('readStoredWidget', () => {
  it('reads nothing as the defaults, and settings it cannot read as the defaults too', () => {
    expect(readStoredWidget(undefined)).toEqual({ widget: defaultWidget(), dropped: [] });
    expect(readStoredWidget({ layout: null } as never)).toEqual({ widget: defaultWidget(), dropped: [] });
  });
  it('names the stored values a newer release refuses, and keeps the rest', () => {
    const widget = defaultWidget();
    widget.layout = { ...widget.layout!, corner: 'sideways' as never };
    const read = readStoredWidget(widget);
    expect(read.dropped.length).toBeGreaterThan(0);
    expect(read.widget.layout?.corner).toBe(defaultWidget().layout?.corner);
  });
});

describe('CheckboxField', () => {
  it('describes itself with its hint and its error', async () => {
    const { CheckboxField } = await import('../src/app/tenant-ds/ui');
    const markup = renderToStaticMarkup(h(CheckboxField, { label: 'Allow', hint: 'Some hint', error: 'Some error', name: 'allow' }));
    expect(markup).toContain('Some hint');
    expect(markup).toContain('Some error');
    expect(markup).toContain('aria-invalid="true"');
  });
});

describe('the frame-ancestors route', () => {
  it('asks the embed API who may frame the system', async () => {
    const { GET, dynamic } = await import('../src/app/api/embed/frame-ancestors/route');
    expect(dynamic).toBe('force-dynamic');
    route.respond.mockImplementation(async (_request: Request, lookup: (system: string) => Promise<string>) => new Response(await lookup('initech')));
    const response = await GET(new Request('http://localhost/api/embed/frame-ancestors?system=initech'));
    expect(await response.text()).toBe('ancestors:initech');
  });
});

describe('draftFontFaceCss', () => {
  const font = { name: 'Inter', sha256: 'a'.repeat(64), fallback: 'humanist', attestedAt: '2026-11-20T10:00:00.000Z' } as const;
  it('names the tenant and the system in the address only when they are not the host’s own', () => {
    expect(draftFontFaceCss('initech', font)).toContain(`/tenant-ds/fonts/${'a'.repeat(64)}.woff2"`);
    expect(draftFontFaceCss('initech', font, 'acme')).toContain('?tenant=acme');
    expect(draftFontFaceCss('initech--night', font)).toContain('?system=initech--night');
    expect(draftFontFaceCss('initech--night', font, 'acme')).toMatch(/\?tenant=acme&system=initech--night/);
  });
});
