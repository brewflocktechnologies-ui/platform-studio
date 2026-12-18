# Chat widget Customisation: production-readiness audit

**Audited:** branch `chat-widget-port`, at commit `8586c47` (2026-12-11).

**Method:**
- The source was read line by line. Three independent read-only reviews were run, and every claim they made was re-checked against the source before it went in here.
- Every existing suite in scope was run.
- Two scratch harnesses were written, run, and then deleted (they were never committed):
  - a Vitest file run inside the dashboard's test setup;
  - a Playwright spec run against the dashboard's e2e production build.

**Companion docs:**
- [CUSTOMIZATION-TEST-COVERAGE.md](CUSTOMIZATION-TEST-COVERAGE.md): what each workflow is tested by, and what was run with what result.
- [CUSTOMIZATION-REMEDIATION-ROADMAP.md](CUSTOMIZATION-REMEDIATION-ROADMAP.md): the fixes, in order.

**Evidence tags:**
- **Verified:** a test or scratch run asserted it, with the output quoted in the coverage doc.
- **Code:** read in the source at the line cited, with no run.
- **Assumption:** neither the code nor a run settles it; the text says what would.

> **Update, 2026-12-11:** P1-1, P1-2 and P1-3 are fixed, each with the failing test that proved it, and so are P2-1 to P2-5 (P2-1 in part; P2-4 with a build-time switch, so a release build never accepts a test-only flag). The roadmap's Phase 1 and Phase 2 status blocks say what each fix covers and what it leaves. The rest of this document is the audit as it was run.

## Verdict

**Not production-ready, by design, and with defects to fix before it is.**

1. **It cannot run in production today.** This is deliberate and enforced, and it is not an exploitable hole. The Studio, which hosts Customisation, has no admin authentication, and a production build refuses to start with it on (see P0-1). The page is a development and e2e tool until authentication exists.
2. **The core is sound and well tested:**
   - The settings never touch a design system, and the reverse holds too.
   - Tenants and systems are isolated.
   - The settings are validated by the embed's own readers, escaped in the snippet, and written atomically under a lock.
   - Typecheck and the production build passed, all unit suites passed (327, 284 and 68), the dashboard e2e passed 87, and the embed e2e passed 156 with 3 skipped across 3 browsers. Details are in the coverage doc.
3. **There are defects a tenant can hit.** The worst ones:
   - The form can show the defaults after a Save that follows a Reset (P1-1).
   - One stored value that a newer reader rejects silently drops the tenant's whole widget to the defaults, and the next Save makes that loss permanent (P1-2).
   - One invalid attribute stops the widget from loading at all on the tenant's site (P1-3).
4. **The preview is a hand-written copy of the embed's behaviour.** Only its CSS is pinned to the embed. The two have already drifted in five places (P2-1).

The scope is the Customisation page, its server actions and store, the embed config readers it shares, and the preview. The design-system Studio, the token compiler and the embed's auth were audited only where the Customisation page touches them.

---

## Your checks, answered

| # | Check | Result | Tag |
|---|---|---|---|
| 1 | Is the missing Studio authentication a P0 or a deliberate restriction? | **Deliberate and enforced in 4 layers.** It blocks the release but is not a vulnerability. One configuration-level weakness remains (P2-4). See P0-1. | Verified + Code |
| 2 | Settings and design tokens isolated both ways | **Yes.** 13 design-system files were hashed before and after saving and resetting the settings of 2 systems: 0 changed. After 2 publishes, the settings were byte-identical. The only settings that act like tokens are the welcome card's custom colours, scoped to `ds-welcome-card` (P3-9). | Verified |
| 3 | Full edit → preview → save → reload → reset workflow | **The main path works.** The preview follows edits before a save, and the snippet, fields and preview hold after a reload. A reset followed by a reload gives the bare snippet. **Reset, then edit and Save with no reload, is broken:** the field shows `Chat` while the server holds `AfterReset` (P1-1). | Verified |
| 4 | Concurrent updates and tenant isolation | **They hold.** 40 parallel saves plus 10 origin adds on one tenant: whole last write, 10 of 10 origins, valid JSON. Two tenants and two systems in parallel each kept only their own changes. Another tenant's system, a draft and the built-in `default` were all refused. | Verified |
| 5 | Evidence for every finding | Every finding below cites a line or a run. | — |
| 6 | Passed, failed, skipped, not run | See the run tables in the coverage doc. | — |
| 7 | Saved settings from older versions still load | **Yes, while every stored value is still valid:** missing groups and keys get their defaults. **No, once one value has become invalid:** the whole widget drops to the defaults (P1-2). | Verified |
| 8 | Safe defaults for missing or invalid properties | **Missing:** default, for every field. **Invalid:** refused, never clamped. 98 fields were each given 11 hostile values: 559 refused, 519 accepted as plain text, 0 unexpected errors. The edges are P3-1 to P3-3. | Verified |
| 9 | Partial updates keep the other settings | **Between systems:** yes, the variant is unchanged after the default is saved again. **Within one form POST:** no, a field missing from the POST resets to its default and is not merged (P3-4). | Verified |
| 10 | Existing snippets still work after changes | **Old snippets:** unknown attributes are ignored and missing ones get defaults. **Once a reader is tightened:** an old value it now rejects stops the widget (P1-3). **After saving:** a page keeps running its old snippet until the tenant pastes the new one, by design. The save message says so. | Verified + Code |
| 11 | Recovery when loading or parsing fails | **Stale lock:** taken over (in 19 ms in the scratch run, with `staleLockMs` set to 500 ms; the default is 60 s). **Corrupt or wrong-shape settings file:** not recovered. The page, saving, and that tenant's token endpoint all fail (P2-2). **Embed with a bad attribute:** does not start (P1-3). | Verified |
| 12 | The preview matches the real embed | **The launcher's properties match exactly:** hint text, placement, tone, size, shape and ring. **The window and the embed's frame differ by 1 px each way:** 387×579 vs 386×578, cause not investigated. The welcome card's layout and heading match. **Not verified:** the launcher control's computed corner and size, because the scratch selector matched nothing. **Behaviour differs** in 5 places (P2-1). | Verified, scratch run (Chromium) |

---

## Findings

Ranked P0 → P3. Each finding lists its evidence, the files affected, its impact and the recommended fix. The roadmap orders the fixes.

### P0: critical

#### P0-1: Customisation cannot run in production: the Studio has no admin authentication. This is deliberate, and it blocks the release.

- **Evidence (Code + Verified):**
  - **Layer 1, startup:** `apps/dashboard/src/server/startup.ts:16-19` refuses to start: `'[studio] STUDIO_ENABLED=1 is refused in production: the Studio has no admin authentication yet and would let anyone issue embed secrets'`. `instrumentation-node.ts` exits on it, and `e2e/startup.spec.ts` asserts it; that spec passed in this run.
  - **Layer 2, every action:** `apps/dashboard/src/app/studio/actions.ts:82`: `if (!studioMutationsAllowed(process.env)) return { status: 'error', … }`.
  - **Layer 3, the proxy:** `apps/dashboard/src/proxy.ts:13` returns a 404 for `/studio/*` and for every Server Action POST unless the Studio is on and the `Host` is a registered tenant.
  - **Layer 4, a page that isn't the tenant's:** `customisation/page.tsx:41-44` (`studioTenant()`, and only the tenant's own published `?system=`).
- **It is intentional:**
  - `DECISIONS.md:228`: "there is no admin authentication yet".
  - `DECISIONS.md:235`: "The Studio is a development and e2e tool until admin authentication exists."
  - `ROADMAP.md:23` lists it as deferred.
  - The source marks the spot with `TODO(auth)` (`server/embed/config.ts:67`, `server/studio-access.ts:12`).
- **Impact:**
  - **Security:** nothing exploitable in a correctly configured production; the one misconfiguration risk is P2-4.
  - **Readiness:** tenants cannot customise their widget in production at all.
- **Affected:** the whole Studio, including `/studio/customisation`.
- **Fix:** add admin authentication and per-tenant authorisation to the Studio, then lift the startup refusal. The `TODO(auth)` markers are the seams. Until then, the Customisation page must not be called production-ready.

### P1: high

#### P1-1: After a Reset, a later Save can set the visible fields back to the defaults

- **Evidence (Verified):** a scratch e2e against the production build showed `reset → edit → save: brand field shows: Chat`, while `snippet has data-brand="AfterReset": true` and `after reload: brand field (server truth): AfterReset`. The output is in the coverage doc, section 2.
  - The cause is in `apps/dashboard/src/app/studio/chat-widget-form.tsx:273-276`:
    ```ts
    useEffect(() => {
      if (reset.state.status === 'success') setValues(defaults);
    }, [reset.state, defaults]);
    ```
  - `defaults` is a new object on every server render (`customisation/page.tsx:93`).
  - Every action calls `revalidatePath('/', 'layout')` (`actions.ts:89`), so a Save after a Reset sends new `defaults` while `reset.state` is still `success`, and the effect runs again.
- **Impact:**
  - The server stores the edits, but the form and the preview show the defaults.
  - If the tenant then saves again, those defaults overwrite what they had saved.
  - The existing reset test (`e2e/chat-widget.spec.ts:597`) does not cover this sequence: it reloads after the Reset.
- **Affected:** `chat-widget-form.tsx`.
- **Fix:** apply the defaults once per Reset success, not whenever `defaults` changes. For example, key the effect on the reset state's identity alone, or move `setValues(defaults)` into the reset submit's success path. Add an e2e test of Reset, then edit, then Save with no reload.

#### P1-2: One stored value that is no longer valid silently resets the whole widget, and the next Save makes the loss permanent

- **Evidence (Verified):** in the scratch run, a saved widget with brand `KeepMe` and a hint had one value changed to something the readers refuse (`launcher.shape: 'hexagon'`). `storedWidget` returned the defaults: `[AUDIT] whole widget reset by one bad key (brand now): Chat`, `hint survived: (lost)`.
  - The cause is `apps/dashboard/src/server/studio/widget.ts:59-66`: `try { return readWidget(…) } catch { return defaultWidget(); }`.
  - The page renders those defaults as the saved values (`customisation/page.tsx:50, 92`), with no notice.
- **When it happens:** any future release that tightens a reader, such as removing a choice, lowering a maximum length or narrowing a URL rule. A hand-edited file also triggers it.
- **Impact:** the tenant sees the defaults as their settings. Saving any change then overwrites every other customisation they had. The snippet on their site still holds the old values, so the Studio and their site disagree silently.
- **Affected:** `server/studio/widget.ts`, `customisation/page.tsx`.
- **Fix:**
  - Read the stored settings field by field, keeping the valid fields and dropping only the invalid ones.
  - Show a notice naming the dropped fields.
  - Never return the defaults silently.
  - Add a migration note to the versioning doc for any reader that is tightened.

#### P1-3: Any invalid `data-*` attribute stops the widget from loading on the tenant's site

- **Evidence (Code):**
  - `packages/embed/src/loader.ts:43` calls `readEmbedConfig(script.dataset)`, and every reader throws on an invalid value: `config.ts:485-647`, 14 `throw new Error('[ds-chat] invalid …')` sites.
  - `loader.ts:71` catches the error and only logs `'[ds-chat] the chat widget could not start.'`.
  - The scratch run confirmed that readers refuse rather than clamp: 559 of 1,078 hostile inputs were refused.
- **Impact:**
  - Snippets made by the Studio are always valid, because the same readers check them.
  - A hand-edited snippet, a CMS that rewrites attributes, or a reader tightened in a later release (as in P1-2) takes the whole chat offline for that site, with only a console message. Visitors get no chat at all.
  - This is the backward-compatibility risk for existing snippets.
- **Affected:** `packages/embed/src/config.ts`, `loader.ts`, `docs/integration/versioning.md`.
- **Fix:**
  - In the loader only, fall back per attribute: use the default for an invalid value and warn once.
  - Keep the Studio strict: `parseWidget` must still refuse.
  - Write in the versioning doc that readers are never tightened within v1.

### P2: medium

#### P2-1: The preview copies the embed's behaviour by hand, and the copies have drifted

- **Evidence (Code):** `chat-widget-preview.tsx:9-10` says that it follows `widget.ts` and `panel.ts`. At least 16 behaviours are copies rather than shared code, among them:
  - the greeting delay (`:301-306` vs `widget.ts:217-219`);
  - Escape (`:708-713` vs `panel.ts:546-554`);
  - restart (`:289-298` vs `panel.ts:269-277`);
  - corner stacking (`:677-682` vs `widget.ts:89-97`);
  - the launcher label (`:745` vs `widget.ts:391-394`).

  Differences confirmed in the source:
  - **Escape:** the preview does not check `event.isComposing` (`:710`); the panel (`panel.ts:548`) and the widget (`widget.ts:422`) do.
  - **Restart:** the preview clears the consent banner's dismissal (`:294`, `setConsentDismissed(false)`); the panel's `restart` (`panel.ts:269-277`) does not.
  - **Launcher label:** the preview compares against the literal `'Chat'` (`:745`); the widget uses `CHAT_DEFAULTS.brand` (`widget.ts:393`).
  - **Icons:** the preview passes icon names unchecked (`:508`, `:510`, `:648`, `:768`); the widget and panel check them against the registry (`widget.ts:237`, `panel.ts:84`).
  - **Welcome heading:** the panel personalises it (`panel.ts:384`); the preview always shows "Hi there" (`:499`).
- **What is pinned:**
  - `apps/dashboard/test/chat-window-shell.test.ts` pins only CSS: the frame size, border, shadow, shell, replies and insets. Its inset check is a match on the source text (`:66`).
  - The scratch run showed the static launcher matches.
  - Nothing pins behaviour.
- **Impact:** a tenant tunes the widget against a preview that may behave differently from their live site. Every behaviour change in the embed must be made twice.
- **Fix:** move the shared rules (open and close, Escape, restart, corner stacking, labels, icon checks) into `@ds/embed`, and import them in both. Add a parity e2e that drives the same settings through the preview and a real host page.

#### P2-2: A corrupt or wrong-shape settings file breaks the page, saving, and that tenant's live chat authentication

- **Evidence (Verified):** results from the scratch run:
  - **Corrupt JSON:** `get()` throws `SyntaxError`, and `saveWidget()` throws `SyntaxError`.
  - **Valid JSON of the wrong shape:** `get()` returns `{"widget":5}` unchecked, and `addOrigin()` throws `TypeError: Cannot read properties of undefined (reading 'includes')`.

  The causes:
  - `fs-repository.ts:27-34`: `readJson` casts with `as T` and rethrows any error other than ENOENT.
  - `customisation/page.tsx:46` reads the file unguarded.
  - `server/embed/registry.ts:43-56` reads the same file to mint embed tokens (`allowedOrigins.filter`, `keys.map`).
- **Impact:**
  - The Customisation and Studio pages return 500 for that tenant, and the tenant cannot repair it from the UI.
  - That tenant's token and session endpoints fail, so their live chat cannot authenticate.
  - Other tenants are not affected: the registry is per tenant (`registry.ts:61-69`).
  - It is unlikely in practice: writes are atomic (`fs-repository.ts:43-46`, temp file then rename). A disk fault or a manual edit can still cause it.
- **Fix:**
  - Validate the shape of the settings when reading them.
  - On a corrupt file, quarantine it (rename it aside, as the lock code does) and log it.
  - Serve the origins and keys as empty, which fails closed, and show an error in the Studio.

#### P2-3: Deleting a design system resets its widget settings in the action, not in the service

- **Evidence (Verified):** in the scratch run, `studio.deleteSystem` left `systemWidgets` holding `["auditco--night"]`.
  - The cleanup happens only in `deleteSystemAction` (`actions.ts:330-333`), after the delete, as a separate write.
  - `studio.deleteSystem` (`server/studio/studio.ts:203-210`) does not do it.
- **Impact:**
  - If the process stops between the two writes, or another caller uses the service (as `manage.test.ts` does), an orphaned entry remains.
  - A variant created later under the same name inherits those settings without the tenant knowing.
- **Fix:** remove the variant's widget settings inside `deleteSystem`, under its lock, and test it at the service level.

#### P2-4: The production safety check reads `PLATFORM_ORIGIN`, not the address the server listens on

- **Evidence (Code):**
  - `server/embed/config.ts:56-58`: a test-only flag counts in production when `isLoopbackOrigin(env.PLATFORM_ORIGIN)`.
  - `apps/dashboard/package.json:13`: `"start": "next start -p 3000"`, with no `-H`, so it listens on every interface.
  - The e2e passes `-H 127.0.0.1` (`playwright.config.ts:46`).
- **Impact:** a deployment that sets `STUDIO_ENABLED=1`, `STUDIO_E2E_UNAUTHENTICATED=1` and a loopback `PLATFORM_ORIGIN` would serve an unauthenticated Studio to any client that sends a tenant's `Host` header. That includes issuing embed secrets. This needs three wrong settings, so it is a hardening gap rather than an open hole.
- **Fix:** refuse test-only flags in production unless the server's listen address is loopback as well, or remove them from production builds. At minimum, have `start` listen on loopback by default and document the risk.

#### P2-5: The preview's behaviour, and its parity with the embed, have no tests

- **Evidence (Code):**
  - `chat-widget-preview.tsx` is 997 lines.
  - Its only unit test is the CSS parity in `chat-window-shell.test.ts`.
  - The e2e test `chat-widget.spec.ts:79` drives the preview on its own.
  - `e2e/embed.spec.ts:121` and `:241` drive the real embed from the snippet, but never compare it with the preview.
- **Impact:** drift like P2-1 is found by people, not by tests.
- **Fix:** turn the scratch parity spec into a permanent e2e (see the roadmap).

### P3: low

**Status, 2026-12-11:** P3-1 to P3-11 fixed (P3-2 and P3-3 in the Studio only, as `versioning.md` forbids narrowing a v1 reader; P3-10 keeps the catalogue's `status` and `tokens` as its record). P3-12 is open. Details: `CUSTOMIZATION-REMEDIATION-ROADMAP.md`, Phase 3.

1. **P3-1: An empty copy field cannot be cleared.** It snaps back to its default without saying so: `readCopy` uses `|| CHAT_DEFAULTS[key]` (`config.ts:677-678`). This applies to brand, agent name, placeholder and the end-chat labels. Verified by code; the scratch run showed no error. The UI should say so, or show the default as a placeholder.
2. **P3-2: Reader edge cases.**
   - An empty flag attribute counts as on (`config.ts:509`). This matches HTML boolean attributes, but it surprises anyone editing a snippet.
   - `readCount` accepts hexadecimal such as `"0x10"`, because it parses with `Number` (`config.ts:584`).
   - A URL's 2048-character limit is checked only in the browser (`chat-widget-form.tsx:61`); `readUrl` has no maximum (`config.ts:612-623`).
3. **P3-3: Image addresses may be `http://localhost` in production.** `readUrl` calls `isSecureOrLocal(url)`, whose `allowLocalhost` defaults to `true` (`config.ts:621`, `origin.ts:22-25`). Origins, unlike images, are checked against the server's policy (`embedAllowsLocalhost`). The impact is a visitor's browser requesting an image from its own localhost. Gate images the same way origins are gated.
4. **P3-4: A POST with fields missing resets them to their defaults rather than merging.**
   - Verified: `missing fields became defaults; launcher equals defaults: true`.
   - The JavaScript form always sends every field. A form left open from before a field existed also takes the default, which is the same as not having the field.
   - The test `widget.test.ts:78` documents it.
   - Clearing the hint text, or the greeting's heading and text together, drops every `hint*` or `greet*` setting by design (`config.ts:515-516`, `:654`).
   - Keep it, and document it in the Studio's help.
5. **P3-5: A hidden welcome colour can block a save, and the save error then points at a field the user can't see.** The colour fields are hidden while the design system's colours are chosen, but they are still submitted (`chat-widget-form.tsx:611-614`). `readColor` refuses an invalid hex even when `welcomeColors=system` (`config.ts:711`).
6. **P3-6: Accessibility gaps.** The tabs, labels, `aria-invalid` and `aria-describedby` on fields, and the polite `<output>` status are correct, and axe passes in light and dark (the e2e at `chat-widget.spec.ts:738`). The gaps:
   - **The focus fallback never fires.** It looks for `[role="status"]` (`use-form-action.ts:40`), but `FormStatus` is an `<output>` without that attribute (`ui.tsx:18-28`).
   - **Invalid fields can be out of reach.** An invalid field inside a hidden tab, a closed `<details>` or a hidden colour group is not revealed before it is focused (`chat-widget-form.tsx:343, 350-353, 614`).
   - **Checkbox hints are not announced.** A checkbox's hint is not tied to it with `aria-describedby` (`chat-widget-form.tsx:664`, `ui.tsx:96`).
   - **The preview's invalid-settings warning is silent.** It is not a live region (`chat-widget-form.tsx:429-433`).
7. **P3-7: Error messages and confirmation.**
   - A lock timeout shows the generic "Something went wrong. Reload…": `LockTimeoutError` (`repository.ts:82`) is not a `StudioError`, so `failure()` (`actions.ts:64-66`) treats it as unexpected.
   - Reset can't be undone and asks for no confirmation (`chat-widget-form.tsx:380-388`).
8. **P3-8: Performance.**
   - Every keystroke in a greeting field starts a new preview visit, which remounts the launcher or chat bar: `previewAreaOf` → `'greeting'` → `newVisit()` (`chat-widget-preview.tsx:344-347`, keys at `:759`, `:801`).
   - Every keystroke re-renders every row, because `rowContext` is a new object each render (`chat-widget-form.tsx:301`), and runs `readWidget` twice (`:266`, `:282`).
   - The launcher chunk is 33.46 kB of its 35 kB gzip budget, or 95.6 %, per the size-limit output in this run.
9. **P3-9: The welcome card's custom colours are the one place where a setting replaces design tokens.** They are scoped correctly:
   - **Embed panel:** `panel.ts:118-124`, `[data-ds-mode='…'] ds-welcome-card`.
   - **Preview:** an inline style on `<ds-welcome-card>` (`chat-widget-preview.tsx:442`, `:506`). This skips the engine's `UNSAFE_VALUE` check, but the values are validated `#rrggbb` (`config.ts:498-503`).
   - **Server:** the contrast check runs at save time (`actions.ts:284-285`), so it cannot be skipped with a POST without JavaScript.
   - **The check can pass vacuously.** It passes when the system has no `color.foreground.on-brand` (`welcome-colors.ts:45`). That cannot happen for a system that passed the publish gate, which requires the token, but nothing asserts it.
10. **P3-10: Maintainability.**
    - **Dead after `8586c47`:** `CatalogStatus`, `OldControl`, and the row fields `status`, `control` and `tokens` are read only by `test/chat-widget-catalog.test.ts`. `WIDGET_FLAGS` is used only by tests.
    - **Stale comments:**
      - `chat-widget-form.tsx:4-6` still lists 8 tabs;
      - `chat-widget-catalog.ts:13` still mentions "a disabled copy";
      - `customisation/page.tsx:64` still says "Every setting of the old customisation form".
    - **A hand-written key list:** `widgetFieldSpecs` (`chat-widget-form.tsx:76-184`) is used with `!` (`:602`, `:609`). Only the e2e render guards it, through the catalogue test pinning the catalogue to `WIDGET_FIELDS`.
    - **Duplicated helpers:** `prefixed` (`widget.ts:29`, `config.ts:811`), `useHydrated` (`chat-widget-form.tsx:225`, `code-block.tsx:12`), and the "own system" test, three times (`actions.ts:287`, `:296`, `embed-settings.ts:20`).
11. **P3-11: Locking.**
    - The lock file records its holder's pid, but nothing reads it (`fs-repository.ts:235-247`).
    - A holder that is still alive after 60 s (`staleLockMs`) loses its lock to the next caller, and its `finally` then deletes the new holder's lock (`:256`).
    - A widget save takes milliseconds, so this would take a stalled publish on the same tenant.
12. **P3-12: There is no lint step.** The repo has no `lint` script and no ESLint config. The conformance suite (68 tests) enforces the architecture rules: tokens only, logical properties, no style writes in Lit. No general-purpose linter covers hooks rules, unused code or floating promises. Two of the findings here (P1-1, P3-8) are of the kind a hooks linter flags.

---

## Strengths, with evidence

- **One validator.** The Studio's `parseWidget` (`server/studio/validation.ts:323-336`) calls the loader's own `readWidget`, so a saved setting is one the embed accepts. The test `widget.test.ts:100` asserts that the Studio rejects exactly what the loader rejects.
- **Escaping.** `escapeAttribute` (`widget.ts:90`) escapes `& " < >`, and every attribute is double-quoted. Markup in a field was escaped in the snippet in the scratch run, and by `chat-widget.spec.ts:646`.
- **Isolation, verified both ways:** see checks 2 and 4.
- **Persistence.** Each write goes to a temp file, then a rename. Reads and writes happen under a FIFO queue and a `wx` lock file, and a stale lock is recovered.
- **Access.** The tenant comes from `Host` only (`studio-access.ts:24`). `?system=` must be one of the tenant's own published systems. Next's Server Action origin check is on (`next.config.ts:19`, `allowedOrigins: []`).
- **Works without JavaScript and passes axe.** The form works by plain POST (`chat-widget.spec.ts:712`), and axe passes in both colour schemes (`:738`).

## Environment limits

- **Platform:** Windows 11 and one developer machine. There is no CI run to compare with.
- **Browsers:**
  - The dashboard e2e runs in Chromium only.
  - The embed fixture e2e runs in Chromium, Firefox and WebKit. WebKit skips 3 tests: native scoped registries ×2, and Tab.
  - The scratch parity check ran in Chromium only.
- **Ports:** the user's own servers held ports 3000, 5174 and 5175 during the run. The embed fixture e2e ran on other ports so as not to test those servers (see the coverage doc).
- **Not testable:**
  - The chat backend does not exist yet. The backend's switches (typing, ticks, calls, forms) are only stored and previewed.
  - Multiple instances are not supported: locks and replay guards are per process (CLAUDE.md, "Single instance"), so concurrency was tested within one process only.
  - There is no load or performance testing beyond the bundle sizes.
- **Scratch harness noise:** the scratch Vitest run passed 16 of 16, but logged one unhandled `ENOENT` (a `mkdir` under a temp directory the harness had already deleted). It was not traced to product code, and no finding rests on it.
