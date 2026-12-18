import { describe, expect, it } from 'vitest';
import { join, resolve } from 'node:path';
import { isStudioAdminHost, storageConfig, studioEnabled } from '../src/server/config';

describe('config', () => {
  it('the Studio is off unless STUDIO_ENABLED is exactly 1', () => {
    expect(studioEnabled({})).toBe(false);
    expect(studioEnabled({ STUDIO_ENABLED: 'true' })).toBe(false);
    expect(studioEnabled({ STUDIO_ENABLED: '1' })).toBe(true);
  });

  it('only the configured admin host (with port) manages tenants; unset means nobody', () => {
    const env = { STUDIO_ADMIN_HOST: 'localhost:3000' };
    expect(isStudioAdminHost('localhost:3000', env)).toBe(true);
    expect(isStudioAdminHost('LOCALHOST:3000', env)).toBe(true);
    for (const host of ['localhost', 'localhost:3001', '127.0.0.1:3000', 'evil.localhost:3000', '', null]) {
      expect(isStudioAdminHost(host, env), String(host)).toBe(false);
    }
    expect(isStudioAdminHost('localhost:3000', {})).toBe(false);
    expect(isStudioAdminHost('', { STUDIO_ADMIN_HOST: '' })).toBe(false);
  });

  it('the Studio repository sits beside the store root; fonts live under it', () => {
    const root = resolve('data', 'ds');
    expect(storageConfig({ DS_STORE_ROOT: 'data/ds' }, undefined)).toEqual({
      storeRoot: root,
      studioRoot: resolve('data', 'studio'),
      fontsRoot: join(root, 'fonts'),
    });
    expect(storageConfig({ STUDIO_DATA_ROOT: 'elsewhere' }, root).studioRoot).toBe(resolve('elsewhere'));
    expect(() => storageConfig({}, undefined)).toThrow(/set DS_STORE_ROOT/);
  });
});
