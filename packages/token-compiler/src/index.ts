/**
 * @ds/token-compiler: bring-your-own design system → complete, gated, versioned
 * design system in the frozen format (proposal 001 §2.2, §3.3). Node only.
 */
export { compileBuiltIn, compileDesignSystem, publish, PublishBlockedError } from './compile';
export type { CompileInput, CompileOptions, CompileReport, CompileResult, ModeValues, PublishedResult, PublishOptions } from './compile';
export { contrastGate, planFixes, suggestFix, type ContrastGate, type FixPlan, type Suggestion } from './gate';
export { generateBrandStates, generateFromSeed, generateModeFrom, type GeneratedMode, type GeneratedToken, type Seed } from './generate/generator';
export { mcuSpecVersion } from './generate/palette';
export { inputLimits } from './limits';
export { colorRoles } from './generate/roles';
export * from './importers';
export { shadcnToCanonical } from './importers/shadcn-map';
export { parseColorValue, sanitizeValue, valueTypes, type Sanitized, type ValueType } from './values/sanitize';
