/** The Studio when something under it fails: each failure is named for the person, or logged and survived. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FontQuotaError } from '../src/server/studio/fonts';
import { seedInput } from '../src/server/studio/inputs';
import { StudioError } from '../src/server/studio/studio';
import { initech, tempStudio, woff2Bytes } from './helpers';

const seed = seedInput({ primary: '#1D4ED8', corner: 'rounded', density: 'compact' });
let ctx: ReturnType<typeof tempStudio>;
beforeEach(async () => {
  ctx = tempStudio();
  await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
});
afterEach(() => {
  vi.restoreAllMocks();
  ctx.cleanup();
});
const tenant = async () => (await ctx.tenants.find(initech.host))!;

describe('fonts', () => {
  it('survives a failed clean-up of unused fonts', async () => {
    await ctx.studio.startDraft(await tenant(), 'initech', seed);
    vi.spyOn(ctx.fonts, 'retain').mockRejectedValue(new Error('disk full'));
    await expect(ctx.studio.setFont(await tenant(), 'initech', { name: 'Inter', fallback: 'humanist', bytes: woff2Bytes() })).resolves.toBeUndefined();
  });
  it('says when the tenant has no room for another font, and passes other failures on', async () => {
    await ctx.studio.startDraft(await tenant(), 'initech', seed);
    const put = vi.spyOn(ctx.fonts, 'putDraft').mockRejectedValueOnce(new FontQuotaError());
    await expect(ctx.studio.setFont(await tenant(), 'initech', { name: 'Inter', fallback: 'humanist', bytes: woff2Bytes() })).rejects.toThrow(StudioError);
    put.mockRejectedValueOnce(new Error('EIO'));
    await expect(ctx.studio.setFont(await tenant(), 'initech', { name: 'Inter', fallback: 'humanist', bytes: woff2Bytes() })).rejects.toThrow('EIO');
  });
});

describe('previews and publishing', () => {
  it('names a preview that cannot be compiled', async () => {
    await expect(ctx.studio.preview(await tenant(), 'initech', { flow: 'seed', extends: 'default', source: { format: 'seed', seed: undefined } } as never)).rejects.toThrow(StudioError);
  });
  it('asks to reload when the version was published meanwhile from elsewhere, and passes other failures on', async () => {
    await ctx.studio.startDraft(await tenant(), 'initech', seed);
    const save = vi.spyOn(ctx.repository, 'saveVersion').mockRejectedValueOnce(new Error('initech@1.0.0 already published'));
    await expect(ctx.studio.publish(await tenant(), 'initech', 'minor')).rejects.toThrow(/published meanwhile/);
    save.mockRejectedValueOnce(new Error('EIO'));
    await expect(ctx.studio.publish(await tenant(), 'initech', 'minor')).rejects.toThrow('EIO');
  });
});
