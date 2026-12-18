/**
 * Semver for design-system versions (the store validates the syntax). The Studio
 * publishes minor (default) or major bumps; the recompile on a canonical minor
 * publishes patch bumps.
 */
import { assertValidVersion } from '@brewflocktechnologies-ui/design-tokens';

export const publishBumps = ['minor', 'major'] as const;
export type PublishBump = (typeof publishBumps)[number];
export const DEFAULT_BUMP: PublishBump = 'minor';
/** The first version the Studio publishes for a system. */
export const FIRST_VERSION = '1.0.0';

interface Parsed {
  core: [number, number, number];
  prerelease?: string;
}

function parse(version: string): Parsed {
  assertValidVersion(version);
  const [core, prerelease] = version.split(/-(.*)/s);
  const [major, minor, patch] = core.split('.').map(Number);
  return { core: [major, minor, patch], ...(prerelease ? { prerelease } : {}) };
}

/** Semver precedence: core numerically, then a prerelease sorts before its release. */
export function compareVersions(a: string, b: string): number {
  const [pa, pb] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if (pa.core[i] !== pb.core[i]) return pa.core[i] - pb.core[i];
  if (pa.prerelease === pb.prerelease) return 0;
  if (pa.prerelease === undefined) return 1;
  if (pb.prerelease === undefined) return -1;
  return pa.prerelease < pb.prerelease ? -1 : 1;
}

/** Newest first. */
export const sortVersionsDescending = (versions: readonly string[]) => [...versions].sort((a, b) => compareVersions(b, a));

const highest = (versions: readonly string[]) => sortVersionsDescending(versions)[0];

/** The next Studio publish: `bump` over the highest existing version (whatever `current` is after a rollback). */
export function nextVersion(existing: readonly string[], bump: PublishBump): string {
  const top = highest(existing);
  if (!top) return FIRST_VERSION;
  const [major, minor] = parse(top).core;
  return bump === 'major' ? `${major + 1}.0.0` : `${major}.${minor + 1}.0`;
}

/**
 * The recompile of `current`: the next patch in its major.minor line, above any
 * patch that line already has (e.g. one published before a rollback).
 */
export function nextPatch(current: string, existing: readonly string[]): string {
  const [major, minor] = parse(current).core;
  const line = existing.filter((v) => {
    const [ma, mi] = parse(v).core;
    return ma === major && mi === minor;
  });
  const patch = Math.max(...[current, ...line].map((v) => parse(v).core[2]));
  return `${major}.${minor}.${patch + 1}`;
}
