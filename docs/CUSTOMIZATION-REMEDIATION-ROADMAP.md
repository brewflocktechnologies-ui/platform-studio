# Chat widget Customisation: remediation roadmap

This plan fixes the findings in [CUSTOMIZATION-AUDIT.md](CUSTOMIZATION-AUDIT.md), in priority order. Phases 1 to 3 and P2-4 are implemented, except P3-12 (see each status block); P0-1 is not. Each item has:
- **Fix:** what changes.
- **Tests:** what must be added, and what fails until it lands.
- **Size:** S is under half a day, M is one to two days, L is more than that.
- **Area:** the owning part of the code.

These rules apply to every item: keep the architecture as it is; add no configs; no `@ts-ignore`; never weaken an existing test.

## Phase 0: before calling Customisation production-ready

| ID | Fix | Tests to add | Size | Area |
|---|---|---|---|---|
| P0-1 | Add admin authentication and per-tenant authorisation to the Studio at the `TODO(auth)` seams (`server/studio-access.ts`, `server/embed/config.ts` `studioMutationsAllowed`). Then remove the production startup refusal for an authenticated Studio. The proxy and `studioTenant()` stay as they are. | e2e: no session means 401/redirect on the page and on every Server Action. A session for tenant A cannot change tenant B, whether by `Host` or by a `system` field. Startup refuses a Studio that has no auth configured. | L | dashboard / auth |

**P2-4 status, 2026-12-11: fixed with a build-time switch.** The first change, listening on loopback by default, was only a mitigation: the environment at run time still decided, so a reachable server could be started with the flags. Now:
- **The build decides.** `DS_E2E_BUILD=1` at `next build` makes an e2e build; `next.config.ts` always defines it, so Next writes its value into the code (`isE2eBuild` in `server/embed/config.ts`). A release build's code holds `""` and has no runtime lookup left. Checked: a release build's server JavaScript does not contain `DS_E2E_BUILD`.
- **A release build refuses to start** when any test-only flag is set (`refuseTestOnlyFlagsInRelease`, the first startup check), even on a loopback origin and with `DS_E2E_BUILD=1` set at run time.
- **Tests:**
  - Unit: `embed.test.ts`, "a release build … accepts no test-only flag". `actions.test.ts` and `catalog.test.ts` show a loopback origin alone no longer opts in.
  - e2e: `startup.spec.ts`, "a release build … never accepts a test-only flag". It builds a release build into `.next-release` (`DS_NEXT_DIST_DIR`) and starts it with every flag, a loopback origin and the switch set at run time, and it exits with the refusal.
- **Kept:** `start` listens on loopback (`-H 127.0.0.1`).
- **Still open with P0-1:** the e2e build itself contains the unauthenticated Studio opt-in. It must never be deployed. When admin authentication lands, `STUDIO_E2E_UNAUTHENTICATED` should go.

| ID | Fix | Tests to add | Size | Area |
|---|---|---|---|---|
| P2-4 | Ship with P0-1. Test-only flags must also need a loopback listen address, or be removed from production builds. Make `start` listen on loopback by default (`next start -H 127.0.0.1`), and document how to expose it on purpose behind a proxy. | Unit: `startup.ts` refuses `STUDIO_E2E_UNAUTHENTICATED` when the listen address is not loopback. | S | dashboard / startup |

## Phase 1: defects a tenant can hit (fix now, independent of auth)

**Status: all three fixed on 2026-12-11.** Each fix landed with its tests, which were seen to fail before it:
- **P1-1:** `chat-widget-form.tsx` applies the defaults once per Reset result. e2e: `chat-widget.spec.ts`, "after a reset, the next save shows what was saved".
- **P1-2:** `readStoredWidget` in `server/studio/widget.ts` drops only the refused values and names them; the page shows `chat-widget-dropped`. Unit: `widget.test.ts`, "a stored value no longer valid is dropped alone and named". e2e: "a saved value no longer valid is named on the page".
- **P1-3:** the loader uses `readEmbedConfigLeniently` in `@ds/embed/config`, with `readWidgetLeniently` shared with P1-2. Unit: `config.test.ts`, "lenient reading" (3 tests), and `loader.test.ts`, "still mounts the widget when a setting is invalid". Fixture e2e in 3 browsers: "one invalid setting in the snippet".


| ID | Fix | Tests to add (they fail before the fix) | Size | Area |
|---|---|---|---|---|
| P1-1 | `chat-widget-form.tsx:273-276`: apply `defaults` once per Reset success, not on every new `defaults` prop. For example, track which reset state was already applied, or set the values in the reset's success handling. | e2e in `chat-widget.spec.ts`, with no reload in between: edit, Save, Reset, then edit `brand` to `X` and Save. The field shows `X`, and so do the preview and the snippet. | S | dashboard / form |
| P1-2 | `storedWidget` (`server/studio/widget.ts:59-66`): read field by field. Keep the valid values, drop only the invalid ones, and return the list of dropped fields. The page shows a notice naming them, and nothing is overwritten until the tenant saves. | Unit: a stored widget with one invalid value keeps all its other values and reports that one field. e2e: a seeded settings file with an outdated value shows the notice and the other saved values. | M | dashboard / server |
| P1-3 | The loader (`packages/embed/src/loader.ts:43`) gets a lenient mode for `readEmbedConfig`: an invalid attribute becomes its default and logs one `console.warn` naming it. `data-system` and the CDN base stay strict. The Studio's `parseWidget` stays strict. Add a "never tighten a v1 reader" rule to `docs/integration/versioning.md`. | Embed unit: a snippet with one invalid attribute mounts the widget with that setting at its default and one warning. Fixture e2e: a hostile page with a bad attribute still shows the launcher. Size-limit: the launcher stays within budget. | M | embed / config |

## Phase 2: reliability and preview parity

**Status: done on 2026-12-11.** Each fix landed with tests that were seen to fail before it:
- **P2-2:** `FsStudioRepository.getEmbedSettings` checks the shape. A file that cannot be used is set aside as `<tenant>.json.corrupt-<uuid>` under the tenant's embed lock, logged with `console.error`, and read as empty, so nothing is allowed. A change to it starts from empty settings. Unit: `fs-repository.test.ts`, "unreadable embed settings" (6 tests), and `embed.test.ts`, "a tenant whose settings file is unreadable allows nothing".
  - **Not done:** the Studio shows no error of its own. The tenant sees no origins and no keys and adds them again; the server log names the file kept aside.
- **P2-3:** `studio.deleteSystem` removes the variant's `systemWidgets` entry under the tenant's lock, and the action no longer does it separately. Unit: `manage.test.ts`, "its own chat widget settings go with it".
- **P2-1:** these rules are now shared:
  - **The launcher label, the welcome heading and Escape** (with IME composition) are pure functions in `@ds/embed/config` (`launcherLabel`, `welcomeHeading`, `isDismissKey`), used by `widget.ts`, `panel.ts` and the preview. Unit: `config.test.ts`, "rules the embed and the Studio preview share".
  - **Icon resolution** moved into the Lit components (`registryIconOr` in `icon-glyphs.ts`). A name the registry lacks is drawn as the component's default, in the embed and in the preview alike. Lit browser tests: "icons not in the registry" (5).
  - **Restart:** the panel now shows the consent note again for a new conversation, as its own comment ("for this conversation") and the preview already did. Unit: `panel.test.ts`, "the consent note is dismissed for one conversation".
  - **Not shared:** corner stacking (CSS on each side, the insets pinned by `chat-window-shell.test.ts`), the greeting delay (one `setTimeout` of `delay` seconds on each side) and the restart sequence itself (React state vs the panel's state). These are short and covered by the parity e2e.
- **P2-5:** e2e `embed.spec.ts`, "the Studio preview draws what the real widget draws for the same saved settings". It saves settings, including an icon name the registry lacks, then compares the launcher and hint, the greeting and the welcome card between the preview and a real host page: their properties and the icons they draw.
  - **Dark mode, added later on 2026-12-11:** e2e `embed.spec.ts`, "in dark mode too, the Studio preview paints what the real widget paints". The preview in dark and the real widget in a dark browser (the snippet names no mode) paint the same set of colours (text, fill, border, gradient) on the launcher and hint, the greeting and the welcome card, with custom welcome colours that differ per mode. It was seen to fail against a light widget.
  - **Not covered:** box sizes (the preview is scaled to fit).

| ID | Fix | Tests to add | Size | Area |
|---|---|---|---|---|
| P2-2 | `FsStudioRepository.getEmbedSettings`: check the shape (`allowedOrigins` and `keys` are arrays, `widget` and `systemWidgets` are objects). A corrupt file is renamed aside to `*.corrupt-<uuid>`, as stale locks are, and logged. Origins and keys are then served as empty, which fails closed, and the Studio shows an error. | Unit: with corrupt JSON or the wrong shape, `get()` returns empty settings, quarantines the file, and token minting for that tenant returns 403/401, not 500. | S | dashboard / repository |
| P2-3 | Move "drop the variant's widget settings" into `studio.deleteSystem`, under its lock, and keep the action thin. | Unit: after `studio.deleteSystem` alone, `systemWidgets` has no entry for the variant. Recreating the variant starts with no settings of its own. | S | dashboard / studio |
| P2-1, P2-5 | Move the behaviour the preview copies into `@ds/embed`, as pure functions both sides import: Escape handling, restart, corner stacking, the launcher label, icon resolution and the greeting timing. Remove the copies from `chat-widget-preview.tsx`. | Unit tests in `@ds/embed` for each function, run by both. A permanent **parity e2e**, built from the audit's scratch spec: save settings, then compare the launcher properties, the control's box and corner, the window size and the welcome card between the preview and a real host page, in light and dark. Behaviour checks (Escape with IME composition, restart with consent) on both sides. | L | embed + dashboard / preview |

## Phase 3: polish

**Status: P3-1 to P3-11 done on 2026-12-11; P3-12 open.** Each fix landed with tests that were seen to fail before it, except where noted:
- **P3-1:** a field left empty shows what it reads as: its placeholder and an "Empty: …" hint. The values come from the loader's own readers (`emptyFieldValues` in `server/studio/widget.ts`), so a copy field shows its default (brand "Chat"), a number its default (greeting delay 2) and a list or the hint nothing. Unit: `widget.test.ts`, "emptyFieldValues" (written with the function, not seen failing first). e2e: `chat-widget.spec.ts`, the placeholder and description of `greetDelay` and `brand`.
- **P3-2, changed from the plan:** `docs/integration/versioning.md` forbids narrowing a v1 reader, so the loader still reads `"0x10"` as 16 and an empty flag as on; both are documented there. The 2048-character limit is enforced on save by the Studio (`parseWidget`), not by the loader.
- **P3-3:** the Studio refuses an image or link address that is not https unless local origins are allowed (`embedAllowsLocalhost`, development), on save; the loader is unchanged, for the same reason as P3-2. Unit: `widget.test.ts`, "image and link addresses".
- **P3-4:** the Save button says that a save stores every field on every tab. The behaviour is unchanged, as planned.
- **P3-5:** the loader's reader ignores an invalid custom welcome colour while `data-welcome-colors` is not `custom` (a widening, which v1 allows); a valid one is kept. Unit: `config.test.ts`, "custom welcome colours not in use", and `widget.test.ts`, "a hidden custom colour".
- **P3-6:** after a refused save, the first invalid field's tab is selected and its `<details>` opened before it is focused; with no invalid field, the status (`<output>`) is focused. A checkbox's hint is its `aria-describedby`. The preview's invalid-settings warning is a live region. e2e: `chat-widget.spec.ts`, an invalid image in a closed accordion of another tab is shown and focused; the contrast refusal focuses the status.
- **P3-7:** a `LockTimeoutError` reads "Someone else is saving changes to this design system. Try again in a moment." and is not logged as a failure. Reset needs its box ticked, checked again on the server (`parseResetWidget`), so it holds without JavaScript. Unit: `actions.test.ts`.
- **P3-8:** typing on in a greeting field keeps the preview's visit; a new one starts only when the greeting area is entered again, or the window is open, or the greeting was retired. The sample greeting is read only while it can show. `rowContext` is memoised and the section cards are `memo`, so the preview's zoom, mode and scale no longer re-render the fields (a keystroke still re-renders them: every row reads the values). e2e: the launcher keeps its element while the greeting text is typed. The launcher chunk's budget is unchanged (see the size-limit output in `docs/regression/CHECKLIST.md`).
- **P3-9:** the contrast check refuses custom colours on a system without `color.foreground.on-brand` in a mode, instead of passing. Unit: `widget.test.ts`, "on a system without the on-brand text colour".
- **P3-10, changed from the plan:** `OldControl` and the rows' `control` (82 entries) are removed: they drew the disabled copies that `8586c47` removed. `status` and `tokens` stay: they are the record of where each of the old form's paths went, which the catalogue test and `chat-components.md` rely on. The field specs moved to `chat-widget-fields.ts`, and a unit test pins them to `WIDGET_FIELDS`. `useHydrated` and the own-system check are shared. The three stale comments are fixed. `WIDGET_FLAGS` stays: the tests build the form's POST with it.
- **P3-11:** the lock file holds a random token; its holder refreshes it (a heartbeat at a third of `staleLockMs`), so a slow holder keeps it, and removes it only if it still holds its token, warning otherwise. Unit: `fs-repository.test.ts`, "a slow holder keeps its lock" (2).
- **P3-12:** not done: a linter is a new config and needs the owner's decision.

| ID | Fix | Tests to add | Size |
|---|---|---|---|
| P3-1 | Show the default as the placeholder of each copy field, with a hint that leaving it empty uses the default. | e2e: clearing `brand` and saving shows the default, as the hint says. | S |
| P3-2 | `readCount` accepts digits only (`/^\d+$/`). `readUrl` gets the same 2048 maximum as the form. | Embed unit: `"0x10"` is refused; a URL over 2048 characters is refused. | S |
| P3-3 | Image URLs follow the server's localhost policy. The Studio passes `allowLocalhost: embedAllowsLocalhost(env)` into the reader. The loader on a live site still accepts only https. | Unit: in production, `http://localhost/x.png` is a field error. | S |
| P3-4 | Document in the Studio help that saving writes every setting, and that clearing the hint or the greeting drops its options. No code change. | n/a | S |
| P3-5 | While `welcomeColors=system`, don't submit the hidden colour fields, or make the server ignore them. | e2e: an invalid hidden colour does not block saving. | S |
| P3-6 | `useFormAction` falls back to `output` as well as `[role=status]`. Before focusing an invalid field, open its tab and its `<details>`. Tie each checkbox hint to its checkbox with `aria-describedby`. Make the preview's warning `role="status"`. | e2e: an invalid field in another tab gets focus and its tab opens. axe still passes. | M |
| P3-7 | Treat `LockTimeoutError` as a known error, with "Another change is being saved; try again." Ask for confirmation before Reset. | Unit: `failure(new LockTimeoutError(...))` returns the friendly message. | S |
| P3-8 | Start a new preview visit only when the greeting's timing or presence changes, not on every keystroke in its text. Memoise `rowContext`. Track the launcher chunk's budget headroom (95.6 %). | e2e: typing in the greeting text keeps the same launcher element. | S |
| P3-9 | Assert that every published system has `color.foreground.on-brand`, so the contrast check never passes vacuously. | Unit: `welcomeContrastProblem` with a system missing the token refuses the save. | S |
| P3-10 | Remove `CatalogStatus` and `OldControl`, and the catalogue fields only tests read (keep the 341-path placement test by moving its reason data into the test fixture). Fix the 3 stale comments. Derive `widgetFieldSpecs` coverage in a unit test. | Unit: every `WIDGET_FIELDS` key has a spec. | S |
| P3-11 | Write a lock token, and only remove the lock file in `finally` when it still holds this holder's token. | Unit: a holder that lost its lock to the stale rule does not delete the new holder's lock. | S |
| P3-12 | Decide on a linter (ESLint with `react-hooks` and `@typescript-eslint/no-floating-promises`). This is a new config, so it needs the owner's approval first. | n/a | M |

## Order and dependencies

1. **Phase 1, all three together.** P1-1, P1-2 and P1-3 are independent. P1-2 and P1-3 share the "lenient read" idea, but in different packages, so they don't touch the same files.
2. **Then P2-2 and P2-3,** which are small and independent.
3. **Then the P2-1 and P2-5 parity work.** It is the largest item and touches both `@ds/embed` and the preview, so it should be done after Phase 1 to avoid conflicts in `chat-widget-form.tsx`.
4. **P0-1 with P2-4,** on their own track: authentication is a product decision, covering identity provider, roles and admin host.
5. **Phase 3** at any point, one small change at a time.

After each phase, update the baselines in `docs/regression/CHECKLIST.md` for the tests added.
