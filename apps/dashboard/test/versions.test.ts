import { describe, expect, it } from 'vitest';
import { compareVersions, nextPatch, nextVersion, sortVersionsDescending } from '../src/server/studio/versions';

describe('versions', () => {
  it('orders by semver precedence, not lexically', () => {
    expect(sortVersionsDescending(['1.2.0', '1.10.0', '1.9.3', '2.0.0-rc.1', '2.0.0', '0.1.0'])).toEqual([
      '2.0.0',
      '2.0.0-rc.1',
      '1.10.0',
      '1.9.3',
      '1.2.0',
      '0.1.0',
    ]);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
  });

  it('the first Studio publish is 1.0.0', () => {
    expect(nextVersion([], 'minor')).toBe('1.0.0');
    expect(nextVersion([], 'major')).toBe('1.0.0');
  });

  it('minor (default) and major bump the highest version, even after a rollback', () => {
    // current may point at 1.0.0 after a rollback; the next publish still goes above 1.2.1.
    expect(nextVersion(['1.0.0', '1.2.1', '1.1.0'], 'minor')).toBe('1.3.0');
    expect(nextVersion(['1.0.0', '1.2.1', '1.1.0'], 'major')).toBe('2.0.0');
    expect(nextVersion(['1.9.0', '1.10.0'], 'minor')).toBe('1.11.0');
  });

  it('a recompile is the next patch in the current version’s line, above any patch it already has', () => {
    expect(nextPatch('1.2.0', ['1.0.0', '1.2.0', '2.0.0'])).toBe('1.2.1');
    expect(nextPatch('1.2.0', ['1.2.0', '1.2.1', '1.2.3', '1.3.0'])).toBe('1.2.4');
  });

  it('rejects malformed versions', () => {
    expect(() => nextVersion(['../1.0.0'], 'minor')).toThrow(/Invalid design-system version/);
  });
});
