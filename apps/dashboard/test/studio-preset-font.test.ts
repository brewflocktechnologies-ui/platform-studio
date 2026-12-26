import { afterEach, describe, expect, it } from 'vitest';
import { builtInFontFile } from '../src/server/built-in-root';
import { fontFaces } from '../src/server/studio/fonts';
import { importInput, templateInput } from '../src/server/studio/inputs';
import { initech, presets, tempStudio, woff2Bytes } from './helpers';

let ctx: ReturnType<typeof tempStudio>;
afterEach(() => ctx?.cleanup());

const shipped = presets.find((p) => p.manifest.id === 'default')!.manifest.fonts ?? [];

async function onboarded(builtInFont: typeof builtInFontFile | null = builtInFontFile) {
  ctx = tempStudio({ builtInFont: builtInFont ?? undefined });
  const tenant = await ctx.studio.createTenant({ id: initech.id, name: initech.name, host: initech.host });
  return { ...ctx, tenant };
}

describe("a draft started from the Default template takes Default's own font", () => {
  it('ships four weights of Brewflock Sans, so the Font step shows it as the current font', async () => {
    expect(shipped).toHaveLength(4);
    const { studio, tenant, repository, fonts } = await onboarded();
    await studio.startDraft(tenant, tenant.id, templateInput('default'));
    const font = (await repository.getDraft(tenant.id))?.font;
    expect(font?.name).toBe('Brewflock Sans');
    expect(font?.fallback).toBe('system');
    expect(fontFaces(font!).map((f) => f.weight)).toEqual(['400', '500', '600', '700']);
    // Its files are the tenant's own, private until its first publish, and are the files the library ships.
    for (const face of fontFaces(font!)) expect(await fonts.getDraft(tenant.id, face.sha256)).toBeDefined();
    expect(fontFaces(font!).map((f) => f.sha256)).toEqual(shipped.map((f) => /([0-9a-f]{64})\.woff2$/.exec(f.src)![1]));
  });

  it('is the same for a new variant system', async () => {
    const { studio, tenant, repository } = await onboarded();
    const systemId = await studio.createSystem(tenant, 'dark-ish', 'Dark-ish');
    expect((await repository.getDraft(systemId))?.font?.name).toBe('Brewflock Sans');
  });

  it('never replaces an uploaded font, and an import or a brand seed does not add one', async () => {
    const { studio, tenant, repository } = await onboarded();
    await studio.startDraft(tenant, tenant.id, importInput('shadcn', { format: 'shadcn-css', css: ':root { --primary: #1d4ed8; }' }, 'default'));
    expect((await repository.getDraft(tenant.id))?.font).toBeUndefined();
    await studio.setFont(tenant, tenant.id, { name: 'Own Sans', fallback: 'serif', bytes: woff2Bytes() });
    await studio.startDraft(tenant, tenant.id, templateInput('default'));
    expect((await repository.getDraft(tenant.id))?.font?.name).toBe('Own Sans');
  });

  it('starts without a font where the library files are not at hand', async () => {
    const { studio, tenant, repository } = await onboarded(null);
    await studio.startDraft(tenant, tenant.id, templateInput('default'));
    expect((await repository.getDraft(tenant.id))?.font).toBeUndefined();
    const missing = await onboarded(async () => undefined);
    await missing.studio.startDraft(missing.tenant, missing.tenant.id, templateInput('default'));
    expect((await missing.repository.getDraft(missing.tenant.id))?.font).toBeUndefined();
  });
});

describe('builtInFontFile', () => {
  it('reads a shipped file and refuses anything that is not a preset id and a hash', async () => {
    const sha = /([0-9a-f]{64})\.woff2$/.exec(shipped[0]!.src)![1]!;
    expect((await builtInFontFile('default', sha))?.byteLength).toBeGreaterThan(1000);
    expect(await builtInFontFile('default', '0'.repeat(64))).toBeUndefined();
    expect(await builtInFontFile('../default', sha)).toBeUndefined();
    expect(await builtInFontFile('default', '../../../package')).toBeUndefined();
  });
});
