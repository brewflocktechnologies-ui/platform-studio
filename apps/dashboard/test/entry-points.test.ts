/** The small entry points: the root page, the start-up hook and the widget settings route. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const s = vi.hoisted(() => ({ studio: true, validate: vi.fn(), respond: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));
vi.mock('../src/server/studio-access', () => ({ findStudioTenant: async () => (s.studio ? { id: 'initech' } : undefined) }));
vi.mock('../src/server/startup', () => ({ validateStartup: s.validate }));
vi.mock('../src/server/embed/widget-config', () => ({ createWidgetConfigApi: () => ({ respond: s.respond }) }));
vi.mock('../src/server/storage', () => ({ repository: {}, tenantRegistry: {} }));

beforeEach(() => {
  s.studio = true;
  s.validate.mockReset().mockResolvedValue(undefined);
  s.respond.mockReset().mockResolvedValue(new Response('{}'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the root page', () => {
  it('opens the Studio where it is open, and is a 404 where it is closed', async () => {
    const { default: RootPage } = await import('../src/app/page');
    await expect(RootPage()).rejects.toThrow('NEXT_REDIRECT:/tenant-ds');
    s.studio = false;
    await expect(RootPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});

describe('the start-up hook', () => {
  it('checks the configuration on the Node runtime only', async () => {
    const { register } = await import('../src/instrumentation');
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    await register();
    expect(s.validate).not.toHaveBeenCalled();
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await register();
    expect(s.validate).toHaveBeenCalledTimes(1);
  });
  it('stops the process, saying why, when the configuration is not valid', async () => {
    const { checkStartup } = await import('../src/instrumentation-node');
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    s.validate.mockRejectedValue(new Error('PLATFORM_ORIGIN is missing'));
    await checkStartup();
    expect(log).toHaveBeenCalledWith('[startup] PLATFORM_ORIGIN is missing');
    expect(exit).toHaveBeenCalledWith(1);
    s.validate.mockRejectedValue('plain text');
    await checkStartup();
    expect(log).toHaveBeenCalledWith('[startup] plain text');
  });
});

describe('the widget settings route', () => {
  it('hands the request to the settings API', async () => {
    const { GET, dynamic } = await import('../src/app/api/embed/config/route');
    expect(dynamic).toBe('force-dynamic');
    const request = new Request('http://localhost/api/embed/config?system=initech');
    expect((await GET(request)).status).toBe(200);
    expect(s.respond).toHaveBeenCalledWith(request);
  });
});
