/** Shared test fixtures: the static build's output and the preset sources it was built from. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { presetList, type ColorMode } from '@ds/tokens';
import { builtInSystems } from '@ds/tokens/catalog';
import type { DtcgDocument } from '../src';

/** `packages/tokens`, located through its package exports (no relative path into another package). */
export const tokensRoot = join(dirname(createRequire(import.meta.url).resolve('@ds/tokens/systems.json')), '..');

export const presets = builtInSystems.filter((s) => presetList.some((p) => p.id === s.manifest.id));
export const presetById = (id: string) => presets.find((p) => p.manifest.id === id)!;

const readJson = (rel: string) => JSON.parse(readFileSync(join(tokensRoot, rel), 'utf8')) as DtcgDocument;

/** Default's source per mode: base merged under the mode file, as the static build does (canonical names). */
export const presetSource = (id: string): Record<ColorMode, DtcgDocument[]> => ({
  light: [readJson(`sources/${id}/base.tokens.json`), readJson(`sources/${id}/light.tokens.json`)],
  dark: [readJson(`sources/${id}/base.tokens.json`), readJson(`sources/${id}/dark.tokens.json`)],
});

/** The static build's artifacts of a built-in system. */
export function staticArtifacts(id: string) {
  const { version } = JSON.parse(readFileSync(join(tokensRoot, `dist/ds/${id}/current.json`), 'utf8')) as { version: string };
  const read = (file: string) => readFileSync(join(tokensRoot, `dist/ds/${id}/${version}/${file}`), 'utf8');
  return { version, artifacts: { 'tokens.css': read('tokens.css'), 'tokens.json': read('tokens.json'), 'manifest.json': read('manifest.json') } };
}

/** Deterministic PRNG (mulberry32), so corpus and fuzz tests are reproducible. */
export function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)],
    hex: () => `#${Math.floor(next() * 0x1000000).toString(16).padStart(6, '0').toUpperCase()}`,
  };
}
