import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalVersion, parseArtifacts } from '@brewflocktechnologies-ui/design-tokens';
import { publish } from '@brewflocktechnologies-ui/design-tokens/compile';
import { recompileAll } from '../src/server/studio/recompile';
import { compileInputFor, seedInput } from '../src/server/studio/inputs';
import { initech, presets, tempStudio } from './helpers';

let ctx: ReturnType<typeof tempStudio>;
afterEach(() => ctx?.cleanup());

/** Rewrites a published manifest as if it had been compiled against an older canonical contract. */
function compiledAgainst(dir: string, id: string, version: string, older: string) {
  const file = join(dir, 'ds', id, version, 'manifest.json');
  writeFileSync(file, readFileSync(file, 'utf8').replace(`"canonicalVersion": "${canonicalVersion}"`, `"canonicalVersion": "${older}"`));
}

async function published() {
  ctx = tempStudio();
  const tenant = await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
  await ctx.studio.startDraft(tenant, tenant.id, seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }));
  await ctx.studio.publish(tenant, tenant.id, 'minor');
  // The pins must survive the recompile: pin a value the generator would not produce.
  await ctx.studio.startDraft(tenant, tenant.id, { ...seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' }), pins: { light: { 'color.foreground.2': '#3F3F46' } } });
  await ctx.studio.publish(tenant, tenant.id, 'minor');
  await ctx.studio.rollback({ ...tenant, systemId: 'initech' }, 'initech', '1.1.0');
  return ctx;
}

const recompile = (c: ReturnType<typeof tempStudio>, changed: string[] = []) =>
  recompileAll({ store: c.store, repository: c.repository, presets, tenants: c.tenants, onCurrentChanged: (id) => changed.push(id) });

describe('recompile on a canonical minor', () => {
  it('publishes the current input and pins as the next patch, and moves the pointer', async () => {
    const c = await published();
    compiledAgainst(c.dir, 'initech', '1.1.0', '1.0.0');
    const changed: string[] = [];
    expect(await recompile(c, changed)).toEqual([{ tenantId: 'initech', systemId: 'initech', status: 'published', from: '1.1.0', to: '1.1.1' }]);
    expect(await c.store.getCurrent('initech')).toBe('1.1.1');
    expect(changed).toEqual(['initech']);
    const system = parseArtifacts((await c.store.getVersion('initech', '1.1.1'))!);
    expect(system.manifest.canonicalVersion).toBe(canonicalVersion);
    expect(system.tokens.light['color.foreground.2']).toBe('#3F3F46');
    expect(system.manifest.origins.light['color.foreground.2']).toBe('authored');
    const record = (await c.repository.getVersion('initech', '1.1.1'))!;
    expect(record).toMatchObject({ reason: 'recompile', canonicalVersion });
    expect(record.input).toEqual((await c.repository.getVersion('initech', '1.1.0'))!.input);
  });

  it('is idempotent: versions already on the current canonical are left alone', async () => {
    const c = await published();
    expect(await recompile(c)).toEqual([{ tenantId: 'initech', systemId: 'initech', status: 'up-to-date', version: '1.1.0' }]);
    expect(await c.store.listVersions('initech')).toEqual(['1.0.0', '1.1.0']);
  });

  it('skips tenants the Studio does not manage, and fails (without publishing) a version with no recorded input', async () => {
    const c = await published();
    // A version published straight through the compiler, outside the Studio: no input record.
    await publish(c.store, compileInputFor(initech, 'initech', '1.2.0', seedInput({ primary: '#0F766E', corner: 'pill', density: 'comfortable' })), { presets });
    compiledAgainst(c.dir, 'initech', '1.2.0', '1.0.0');
    // platform, acme and globex render built-in systems, so only initech is considered.
    expect(await recompile(c)).toEqual([{ tenantId: 'initech', systemId: 'initech', status: 'failed', from: '1.2.0', reason: 'no recorded input for the current version' }]);
    expect(await c.store.getCurrent('initech')).toBe('1.2.0');
  });
});

describe('a recompile that cannot finish', () => {
  it('reports a version it could not write, and a lock it could not take, and goes on', async () => {
    const c = await published();
    compiledAgainst(c.dir, 'initech', '1.1.0', '1.0.0');
    const save = vi.spyOn(c.repository, 'saveVersion').mockRejectedValueOnce(new Error('disk full'));
    expect(await recompile(c)).toEqual([{ tenantId: 'initech', systemId: 'initech', status: 'failed', from: '1.1.0', reason: 'recompile failed: disk full' }]);
    save.mockRestore();
    vi.spyOn(c.repository, 'withLock').mockRejectedValueOnce(new Error('lock busy'));
    expect(await recompile(c)).toEqual([{ tenantId: 'initech', systemId: 'initech', status: 'failed', reason: 'recompile failed: lock busy' }]);
  });
});
