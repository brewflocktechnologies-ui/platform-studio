#!/usr/bin/env node
/**
 * Appends ONE validated event to registry.jsonl (append-only; never rewrites the file).
 *
 *   node docs/onboarding/progress/log-event.mjs --agent converter-1 --role token-converter \
 *     --phase 1 --task "Convert primer.zip" --status started --message "Resolving aliases"
 *
 * `--artifact <path>` may be repeated. `--run <id>` (or ONBOARDING_RUN_ID) names the onboarding run.
 * Events are untrusted text for the viewer, and secrets must never be logged: the validator rejects
 * values that look like bearer tokens, JWTs, private keys or `secret=...` assignments.
 */
import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const STATUSES = ['registered', 'started', 'progress', 'blocked', 'completed', 'failed'];
/** Golden-flow phases, 0 to 7 (see ../GOLDEN-FLOW.md). */
export const PHASE_COUNT = 8;
export const REGISTRY_FILE = join(dirname(fileURLToPath(import.meta.url)), 'registry.jsonl');

const AGENT_ID = /^[a-z][a-z0-9-]*-\d+$/;
const ROLE = /^[a-z][a-z0-9-]{1,39}$/;
const RUN_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const MAX = { task: 120, message: 500, artifact: 200, artifacts: 10 };

/** What a secret looks like in free text. Deliberately blunt: a false positive only costs a rephrase. */
const SECRET_PATTERNS = [
  /\bBearer\s+\S+/i,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:secret|password|passwd|api[_-]?key|token)\s*[:=]\s*\S{8,}/i,
];

export const looksSecret = (text) => SECRET_PATTERNS.some((p) => p.test(text));

/** Every reason `event` is not a valid registry line (empty when valid). */
export function validateEvent(event) {
  const problems = [];
  if (event === null || typeof event !== 'object' || Array.isArray(event)) return ['event must be an object'];
  const text = (field, max, required = true) => {
    const value = event[field];
    if (value === undefined && !required) return;
    if (typeof value !== 'string' || value.length === 0) problems.push(`${field} is required`);
    else if (value.length > max) problems.push(`${field} is longer than ${max} characters`);
    else if (looksSecret(value)) problems.push(`${field} looks like a secret; never log secrets`);
  };
  if (typeof event.ts !== 'string' || !TS.test(event.ts) || Number.isNaN(Date.parse(event.ts))) problems.push('ts must be an ISO UTC time such as 2026-11-21T09:00:00Z');
  if (typeof event.runId !== 'string' || !RUN_ID.test(event.runId)) problems.push('runId must be 1-64 letters, digits, dot, dash or underscore');
  if (typeof event.agentId !== 'string' || !AGENT_ID.test(event.agentId)) problems.push('agentId must look like <role>-<n>, for example token-converter-1');
  if (typeof event.role !== 'string' || !ROLE.test(event.role)) problems.push('role must be 2-40 lowercase letters, digits or dashes');
  if (!Number.isInteger(event.phase) || event.phase < 0 || event.phase >= PHASE_COUNT) problems.push(`phase must be an integer from 0 to ${PHASE_COUNT - 1}`);
  if (!STATUSES.includes(event.status)) problems.push(`status must be one of ${STATUSES.join(', ')}`);
  text('task', MAX.task);
  text('message', MAX.message, false);
  if (event.artifacts !== undefined) {
    if (!Array.isArray(event.artifacts) || event.artifacts.length > MAX.artifacts) problems.push(`artifacts must be a list of at most ${MAX.artifacts} paths`);
    else
      event.artifacts.forEach((a, i) => {
        if (typeof a !== 'string' || a.length === 0 || a.length > MAX.artifact) problems.push(`artifacts[${i}] must be a path of at most ${MAX.artifact} characters`);
        else if (looksSecret(a)) problems.push(`artifacts[${i}] looks like a secret; never log secrets`);
      });
  }
  return problems;
}

/** Builds an event from CLI-style input, stamping the time. */
export function buildEvent(input, now = new Date()) {
  return {
    ts: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    runId: input.run,
    agentId: input.agent,
    role: input.role,
    phase: input.phase,
    task: input.task,
    status: input.status,
    ...(input.message ? { message: input.message } : {}),
    ...(input.artifacts?.length ? { artifacts: input.artifacts } : {}),
  };
}

/** Validates, then appends exactly one JSON line. Throws (and writes nothing) on a problem. */
export function appendEvent(event, file = REGISTRY_FILE) {
  const problems = validateEvent(event);
  if (problems.length) throw new Error(`invalid event: ${problems.join('; ')}`);
  appendFileSync(file, `${JSON.stringify(event)}\n`, 'utf8');
}

function parseArgs(argv) {
  const input = { run: process.env.ONBOARDING_RUN_ID ?? 'github-onboarding', artifacts: [] };
  const flags = { '--run': 'run', '--agent': 'agent', '--role': 'role', '--phase': 'phase', '--task': 'task', '--status': 'status', '--message': 'message', '--artifact': 'artifact' };
  for (let i = 0; i < argv.length; i += 2) {
    const key = flags[argv[i]];
    const value = argv[i + 1];
    if (!key || value === undefined) throw new Error(`unknown or incomplete option "${argv[i]}"`);
    if (key === 'artifact') input.artifacts.push(value);
    else input[key] = key === 'phase' ? Number(value) : value;
  }
  return input;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const event = buildEvent(parseArgs(process.argv.slice(2)));
    appendEvent(event);
    console.log(JSON.stringify(event));
  } catch (error) {
    console.error(`log-event: ${error.message}`);
    process.exitCode = 1;
  }
}
