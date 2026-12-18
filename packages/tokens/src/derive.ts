/**
 * Derive rules: how a missing canonical token is filled from other tokens.
 *
 * Every canonical token is either DERIVABLE (has a rule here) or a ROOT token
 * (no rule; a design system must author it, or inherit it from its `extends`
 * base). Tokens added after canonical 1.0.0 must be derivable, so adding one
 * never breaks a design system published earlier: recompiling fills the gap.
 */
import { canonicalTokenNames, canonicalTokens, type CanonicalTokenMap, type CanonicalTokenName } from './canonical';

/**
 * `alias` copies another canonical token (after that one is resolved). `constant`
 * fills a fixed, mode-independent value: for tokens no other token can seed, such as
 * motion durations and easing curves. Constants never override an authored or base value.
 */
export type DeriveRule = { kind: 'alias'; from: CanonicalTokenName } | { kind: 'constant'; value: string };

const alias = (from: CanonicalTokenName): DeriveRule => ({ kind: 'alias', from });
const constant = (value: string): DeriveRule => ({ kind: 'constant', value });

/** The token a rule reads from, or undefined for a constant. */
const sourceOf = (rule: DeriveRule): CanonicalTokenName | undefined => (rule.kind === 'alias' ? rule.from : undefined);

export const deriveRules: Partial<Record<CanonicalTokenName, DeriveRule>> = {
  // Added in 1.3.0: today's fixed component values, so nothing changes until a tenant authors them.
  'color.brand.background-gradient-mid': alias('color.brand.background'),
  'gradient.brand.angle': constant('180'),
  'color.brand.ring': alias('color.brand.stroke'),
  'motion.duration.attention': constant('1500ms'),
  'motion.duration.loop': constant('1200ms'),
  'motion.scale.hover': constant('1.05'),
  'motion.scale.pulse': constant('1.15'),
  // Added in 1.2.0
  'color.brand.background-gradient-end': alias('color.brand.background'),
  'color.overlay.scrim': constant('#000000'),
  'opacity.scrim': constant('0.4'),
  'color.status.info.foreground': alias('color.brand.foreground'),
  'color.status.info.background': alias('color.background.2'),
  'color.status.info.border': alias('color.brand.stroke'),
  'color.status.presence': alias('color.status.success.foreground'),
  'color.message.own.background': alias('color.brand.background'),
  'color.message.own.foreground': alias('color.foreground.on-brand'),
  'color.message.other.background': alias('color.background.2'),
  'color.message.other.foreground': alias('color.foreground.1'),
  'motion.duration.fast': constant('120ms'),
  'motion.duration.normal': constant('200ms'),
  'motion.duration.slow': constant('300ms'),
  // `ease`, spelled out so existing transitions look the same after the switch to tokens.
  'motion.easing.standard': constant('cubic-bezier(0.25, 0.1, 0.25, 1)'),
  'motion.easing.emphasized': constant('cubic-bezier(0.34, 1.56, 0.64, 1)'),
  // Added in 1.1.0
  'size.unit': alias('spacing.xs'),
  'color.status.success.border': alias('color.status.success.foreground'),
  'color.status.warning.border': alias('color.status.warning.foreground'),
  // Component-role tokens default to the general scale they specialise.
  'size.input-height': alias('size.control-height'),
  'spacing.control-padding-x': alias('spacing.m'),
  'radius.control': alias('radius.medium'),
  'radius.input': alias('radius.control'),
  'radius.surface': alias('radius.large'),
  'color.surface.raised': alias('color.surface.card'),
  'color.status.danger.border': alias('color.status.danger.foreground'),
  'focus.width': alias('stroke.width.thick'),
  'shadow.card': alias('shadow.4'),
};

/** Tokens with no derive rule: authored, or taken from the `extends` base. */
export const rootTokenNames: CanonicalTokenName[] = canonicalTokenNames.filter((n) => !(n in deriveRules));

export interface DerivedResult {
  tokens: Partial<CanonicalTokenMap>;
  /** Names filled by a derive rule (not authored). */
  derived: CanonicalTokenName[];
}

/**
 * Fills every missing derivable token whose inputs are present. Rules may chain
 * (radius.input ← radius.control ← radius.medium), so this iterates to a fixed point.
 */
export function deriveMissing(partial: Partial<Record<string, string>>): DerivedResult {
  const tokens = { ...partial } as Partial<CanonicalTokenMap>;
  const derived: CanonicalTokenName[] = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (const [name, rule] of Object.entries(deriveRules) as [CanonicalTokenName, DeriveRule][]) {
      if (tokens[name] !== undefined && tokens[name] !== '') continue;
      const value = rule.kind === 'constant' ? rule.value : tokens[rule.from];
      if (value === undefined || value === '') continue;
      tokens[name] = value;
      derived.push(name);
      progress = true;
    }
  }
  return { tokens, derived };
}

/** Follows the alias chain from `from` and throws if it returns to a token already on it. */
function assertNoCycle(name: string, from: string): void {
  const seen = new Set<string>([name]);
  let cursor: string | undefined = from;
  while (cursor && cursor in deriveRules) {
    if (seen.has(cursor)) throw new Error(`derive cycle through ${cursor}`);
    seen.add(cursor);
    const next: DeriveRule | undefined = deriveRules[cursor as CanonicalTokenName];
    cursor = next ? sourceOf(next) : undefined;
  }
}

/** Rules reference canonical names only and form no cycles. Throws otherwise. */
export function assertValidDeriveRules(): void {
  const known = new Set<string>(canonicalTokenNames);
  for (const [name, rule] of Object.entries(deriveRules) as [string, DeriveRule][]) {
    if (!known.has(name)) throw new Error(`derive rule for unknown token ${name}`);
    if (rule.kind === 'constant') {
      if (rule.value === '') throw new Error(`derive rule ${name} has an empty constant`);
      continue;
    }
    if (!known.has(rule.from)) throw new Error(`derive rule ${name} ← unknown token ${rule.from}`);
    assertNoCycle(name, rule.from);
  }
  const sinceLater = canonicalTokens.filter((d) => d.since !== '1.0.0' && !(d.name in deriveRules));
  if (sinceLater.length) {
    throw new Error(`tokens added after 1.0.0 need a derive rule: ${sinceLater.map((d) => d.name).join(', ')}`);
  }
}
