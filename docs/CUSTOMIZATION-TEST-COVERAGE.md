# Chat widget Customisation: test coverage

This is a companion to [CUSTOMIZATION-AUDIT.md](CUSTOMIZATION-AUDIT.md). It covers what each workflow is tested by, what was actually run in this audit with what result, and which regression tests are missing.

**Run date:** 2026-12-11. Branch `chat-widget-port` at `8586c47`, on Windows 11, run locally with no CI.

**Status vocabulary:**
- **passed / failed / skipped:** what the runner reported.
- **could not run:** not executed, with the reason given.

## 1. Suites run

| Command | Status | Result | Baseline (`docs/regression/CHECKLIST.md`) | Notes |
|---|---|---|---|---|
| `pnpm tokens` | passed | exit 0 | — | |
| `pnpm typecheck` (runs every `build`, including `next build`, so it is also the **production build**) | passed | `Tasks: 19 successful, 19 total` | — | |
| `pnpm --filter dashboard test` | passed | 23 files, **327 passed** | 327 | Includes `widget.test.ts` (24), `chat-widget-catalog.test.ts` (7) and `chat-window-shell.test.ts` (6). |
| `pnpm --filter @ds/embed test` (Vitest, then size-limit) | passed | 9 files, **284 passed**. Sizes: loader 4.48 kB of 15 kB; launcher 33.46 kB of 35 kB | 284 | The launcher is at 95.6 % of its budget (audit P3-8). |
| `pnpm --filter @ds/conformance test` | passed | 4 files, **68 passed** | 68 | This is the repo's only lint-like gate: tokens only, logical properties, no style writes. |
| `pnpm dashboard:e2e` (Chromium, `next start` on 127.0.0.1:3100) | passed | **87 passed**, 0 failed, 0 flaky (no retries in the log), 5.0 min | **85**: the baseline is stale, there are 2 more tests | Includes all of `chat-widget.spec.ts`, `systems.spec.ts`, `embed.spec.ts` and `startup.spec.ts`. |
| Embed fixture e2e: `EMBED_HOST_PORT=5184 EMBED_CDN_PORT=5185 pnpm --filter embed-fixture exec playwright test` (Chromium, Firefox and WebKit) | passed | **156 passed, 3 skipped**, 6.5 min | 156 passed, 3 skipped | The 3 skips are WebKit: native scoped registries ×2, and Tab. The default ports 5174 and 5175 were held by the user's own running servers, so the suite ran on spare ports to test this checkout's code. The local `apps/embed-fixture/pages/clean.html` was swapped for `HEAD`'s copy for the run and restored afterwards; `cmp` found it identical. The embed build was the one `pnpm typecheck` made from this checkout minutes earlier. |
| Lint | could not run | — | — | There is no `lint` script and no ESLint config in the repo (audit P3-12). |
| `pnpm playwright` (the lab) and `pnpm smoke` | not run | — | 72 passed; smoke 11/11 | Out of scope: they don't exercise Customisation. |

## 2. Scratch verifications

These were written for this audit, run, and deleted; none were committed.

**Vitest** (`apps/dashboard/test/zz-audit-scratch.test.ts`, run inside the dashboard's own test setup): **16 passed**. It also logged 1 unhandled error, an `ENOENT` from a `mkdir` under a temp directory the harness had already removed. That error was not traced to product code, and no finding rests on it.

| Check | Output, quoted from the run | Tag |
|---|---|---|
| 2: saving and resetting the settings of 2 systems changes no design-system file | `design-system files hashed: 13` · `after save+reset x2, changed design-system files: 0` | Verified |
| 2: publishing the default and a variant leaves the settings as they were | `after 2 publishes, embed settings unchanged: true` | Verified |
| 2: deleting a system at the service level | `service-level deleteSystem leaves systemWidgets keys: ["auditco--night"]` | Verified (P2-3) |
| 4: 40 parallel saves and 10 origin adds | `one tenant: origins kept / widget whole: 10 / Alpha` (and the JSON parses) | Verified |
| 4: two tenants and two systems in parallel | `cross-tenant / cross-system: each holds only its own` | Verified |
| 4: another tenant's system, a draft-only system, the built-in `default` | `foreign system / draft-only / built-in default: refused` | Verified |
| 7: an older stored shape | `old shape: values kept, new groups default` | Verified |
| 7: one stored value no longer valid | `whole widget reset by one bad key (brand now): Chat` · `hint survived: (lost)` | Verified (P1-2) |
| 9: a POST with fields missing | `missing fields became defaults; launcher equals defaults: true` | Verified (P3-4) |
| 9: saving the default again leaves the variant alone | `variant after default re-save: unchanged` | Verified |
| 8: hostile values for every field | `98 x 11: refused 559, accepted 519, unexpected errors 0`. Text fields accept markup as plain text (for example `hint=<script>…`), which the snippet escapes. | Verified |
| 8: snippet escaping | `snippet escaping: no raw markup` | Verified |
| 10: unknown attributes in an old snippet | `unknown data-* attributes: ignored` | Verified |
| 11: a corrupt settings file | `corrupt embed json, get(): throws SyntaxError…` · `saveWidget(): throws SyntaxError` | Verified (P2-2) |
| 11: a settings file of the wrong shape | `get() returns: {"widget":5}` · `addOrigin(): throws TypeError: Cannot read properties of undefined (reading 'includes')` | Verified (P2-2) |
| 11: an orphan lock file | `stale lock taken over after ms: 19` (`staleLockMs` set to 500 for the test) | Verified |

**Playwright** (`apps/dashboard/e2e/zz-audit-scratch.spec.ts`, Chromium, against the e2e production build): **2 passed**.

The first run failed on the scratch spec's own wrong assertion: every snippet carries `data-system`. That assertion was corrected and the spec run again. An earlier start failed at `next build` because of a type error in the scratch spec itself.

| Check | Output, quoted from the run | Tag |
|---|---|---|
| 3: edit, preview before saving | `edit → preview before save: preview shows hint; snippet unchanged` | Verified |
| 3: save, then the snippet with no reload | `snippet right after save (no reload) has data-brand: true` | Verified |
| 3: reload | `reload: field, preview and snippet kept` | Verified |
| 3: Reset, edit, Save, with no reload | `reset → edit → save: brand field shows: Chat` · `snippet has data-brand="AfterReset": true` · `after reload: brand field (server truth): AfterReset` | **Verified defect: P1-1** |
| 3: final reset and reload | `final reset + reload: bare snippet` | Verified |
| 12: launcher properties, preview vs real embed | preview and embed are both `{"hint":"Need help?","placement":"top","tone":"brand","size":"lg","shape":"rounded","ring":"always"}` · `equal: true` | Verified |
| 12: window size and welcome card, preview vs embed | preview `{"w":387,"h":579,"layout":"boxed"}`, embed frame `{"w":386,"h":578,"layout":"boxed","heading":true}` | Verified. They differ by 1 px each way; the cause was not investigated. |
| 12: the launcher control's computed size and corner | `{}` on both sides: the scratch selector matched no element | **Could not verify**, a harness gap. The existing `chat-window-shell.test.ts` pins the window's CSS, not the launcher's. |

## 3. Workflow × test matrix

Abbreviations:
- **U:** unit test.
- **E:** dashboard e2e.
- **F:** fixture e2e.
- **S:** scratch run in this audit.
- **Gap:** nothing asserts it.

| Workflow | Covered by | Gap |
|---|---|---|
| Open the page, see its tabs and sections, and the old form's settings in their places | E `chat-widget.spec.ts:27`, `:377`; U `chat-widget-catalog.test.ts:14-75` | — |
| Edit, then the preview updates before a save (light, dark, desktop, mobile) | E `chat-widget.spec.ts:79`, `:305`; S | — |
| Save, then the snippet carries only the changed settings; reload, then the form shows them | E `:444`; U `widget.test.ts:178-217`; S | — |
| Reset, then the defaults; origins, keys and the design system stay | E `:597`; U `widget.test.ts:254` | Reset, then edit and Save with no reload (P1-1) |
| An invalid value is a field error and nothing is saved | E `:577`; U `widget.test.ts:100-169` | An invalid field in a hidden tab gets focus (P3-6) |
| Welcome colours: gradient or solid, custom colours per mode, the contrast refusal | E `:495`; U `widget.test.ts:311-360` | The contrast check passing vacuously without the token (P3-9) |
| Each design system has its own settings; a variant follows the default until it is saved | E `systems.spec.ts:144`; U `embed-settings` via `widget.test.ts`; S | Deleting a system at the service level leaves its settings (P2-3) |
| Tenant isolation | E `chat-widget.spec.ts:677`, `systems.spec.ts:90`, `:144`; S | — |
| Concurrent saves | U `widget.test.ts:296` (4+1+4 calls); S (40+10, cross-tenant) | Across processes (out of scope: single instance) |
| No JavaScript (plain POST) | E `chat-widget.spec.ts:712`, `studio.spec.ts:310` | — |
| Accessibility | E `chat-widget.spec.ts:738` (axe, light and dark); F axe ×3 browsers | Focus on errors, checkbox hints (P3-6) |
| Snippet escaping and XSS | E `:646`; U `widget.test.ts:191`; S | — |
| The snippet drives the real widget | E `embed.spec.ts:121`, `:241`; F (hint, greeting, window, phone layout) | — |
| **Preview matches the embed** | U `chat-window-shell.test.ts` (CSS only); S (launcher properties, window size) | **Behaviour parity** (P2-1, P2-5) |
| Older saved settings | U `widget.test.ts:228`, `:287`; S | **A stored value that later becomes invalid** (P1-2) |
| Old snippets keep working | U `config.test.ts` (readers); S (unknown attributes) | **An invalid attribute stops the widget** (P1-3) |
| Recovery: corrupt file, stale lock | U `fs-repository.test.ts:85` (stale lock); S (corrupt and wrong-shape file) | **No permanent test for a corrupt or wrong-shape file** (P2-2) |
| Production refusal of the unauthenticated Studio | E `startup.spec.ts`; U `embed.test.ts` (`validateStartup`) | None since 2026-12-11: a release build refusing every test-only flag is tested (P2-4) |
| Changes to the design system and the settings stay independent | U `widget.test.ts:254` (settings → embed file only); S (hashes both ways) | **No permanent test** of "publishing leaves the settings" |

## 4. Missing regression tests, in priority order

Items 1 to 3 were added with the P1 fixes on 2026-12-11, and items 4 to 6 with the P2 fixes the same day; see the roadmap. Item 6 landed in part: the parity e2e compares properties and drawn icons in light mode, and a second one the painted colours in dark mode (custom welcome colours included); Escape with IME composition and the consent note on restart are unit tests of the shared rule and the panel. Sizes and corners are not compared. Item 8 was added with the P3 fixes on 2026-12-11 (`chat-widget-catalog.test.ts`), with the P3 tests the roadmap's Phase 3 lists. Item 7 is still missing.

1. **e2e:** Reset, then edit and Save with no reload; the form shows the saved values (P1-1).
2. **Unit:** a stored widget with one outdated value keeps its other values and reports that field (P1-2).
3. **Embed unit and fixture e2e:** a snippet with one invalid attribute still mounts the widget (P1-3).
4. **Unit:** a corrupt or wrong-shape settings file is quarantined, and the token endpoint fails closed rather than with a 500 (P2-2).
5. **Unit:** `studio.deleteSystem` removes the variant's widget settings (P2-3).
6. **Parity e2e:** the same saved settings in the preview and on a real host page, compared on properties, sizes and corners, light and dark, plus Escape with IME composition and restart with the consent banner (P2-1, P2-5). The scratch spec here is a starting point; its launcher-control selector needs fixing.
7. **Unit:** publishing and deleting design systems leaves every other system's widget settings byte-identical (check 2, permanently).
8. **Unit:** every `WIDGET_FIELDS` key has a form spec (P3-10).
9. **Update the baseline:** in `docs/regression/CHECKLIST.md`, the dashboard e2e goes from 85 to 87.
