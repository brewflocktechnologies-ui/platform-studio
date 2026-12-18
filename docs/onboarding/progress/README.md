# Onboarding progress registry

A live record of who is doing what during a tenant onboarding, so a human can follow work done by agents.

- `registry.jsonl`: the log. **Append-only**, one JSON object per line.
- `index.html`: the viewer. It folds the log into a phase stepper, an agent registry (who is doing what, since when, status) and a timeline. No dependencies.
- `log-event.mjs`: the one supported way for an agent to write an event. It validates the event, refuses secrets, and appends exactly one line.

## Watch it

```powershell
npx serve docs/onboarding/progress
```

Open the printed URL. The page polls `registry.jsonl` every 3 seconds. Opened straight from disk (`file://`), browsers block that fetch, so use **Load file** or drop `registry.jsonl` onto the page; it then shows a static snapshot.

## Log an event (agents)

```powershell
node docs/onboarding/progress/log-event.mjs --agent token-converter-1 --role token-converter `
  --phase 1 --task "Convert primer.zip" --status started --message "Resolving aliases"
```

Log `started` when you begin, `progress` for notable steps, and exactly one of `completed`, `failed` or `blocked` (with the reason in `--message`). Repeat `--artifact <path>` to point at files you produced. `--run <id>` (or the `ONBOARDING_RUN_ID` environment variable) names the onboarding; it defaults to `github-onboarding`.

## Event schema

| Field | Rule |
|---|---|
| `ts` | ISO UTC, set by `log-event.mjs` (for example `2026-11-21T09:00:00Z`) |
| `runId` | 1 to 64 letters, digits, `.`, `-` or `_` |
| `agentId` | `<role>-<n>`, unique per agent (`token-converter-1`) |
| `role` | 2 to 40 lowercase letters, digits or dashes |
| `phase` | integer 0 to 7, the phases of [GOLDEN-FLOW.md](../GOLDEN-FLOW.md) |
| `task` | what the agent is doing, up to 120 characters |
| `status` | `registered`, `started`, `progress`, `blocked`, `completed` or `failed` |
| `message` | optional, up to 500 characters |
| `artifacts` | optional, up to 10 file paths |

## Rules

1. **Append only.** Never edit or delete a line; correct a mistake with a new event. Concurrent agents are safe because each event is a single small append.
2. **One line per event**, UTF-8 **without BOM** (a BOM breaks the first line). Use `log-event.mjs` rather than hand-writing JSON.
3. **Never log secrets**: tenant secrets, tokens, JWTs, keys. The validator rejects values that look like them; do not try to get around it. Reference artifacts by path instead.
4. The viewer treats all event text as untrusted and shows it as plain text.
5. A malformed line is skipped (and counted at the bottom of the page), never fatal.

## How the viewer reads the log

- **Agent registry**: the latest event per `agentId`. *Started* is the first `started` event, *Elapsed* runs until the agent's last `completed` or `failed` event, and ticks live while it is working.
- **Phase stepper**: per phase, from the latest event of each agent in it: any `failed` → failed; else any `blocked` → blocked; else any agent still working → active; else at least one `completed` → done; otherwise pending.
- **Run filter**: choose one `runId`, or all.
