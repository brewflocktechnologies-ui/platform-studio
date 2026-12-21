# Plan: zip-to-publish stepper and UI refresh in the Studio

Status: implemented (pull request 6). The sections below are the original plan; what changed while building it is listed in "As built".

Paths and routes are those of `main` at `6f4ee06`: the Studio page is `/tenant-ds` (formerly `/dashboard`). Implement on a branch cut from `main`.

## Goal

Someone who uploads a design tool export should see which checks ran, what each one found, and what still blocks publishing. Today the draft page shows errors, warnings and contrast results in separate places and does not show the order of the checks.

## Scope

Two steps, each its own change so it can be reviewed alone:

1. **Stepper and tables** (the sections up to "Tests").
2. **Layout polish** (see "Step 2").

- Only `apps/dashboard`. No change to the `design-tokens` package, storage, or the publish pipeline.
- Out of scope: live progress while the server works. A compile returns one result, so the stepper reports outcomes and does not animate stages.

## Steps shown

| # | Step | Data it uses | States |
|---|------|--------------|--------|
| 1 | File | `exportZipUpload` result from `inspectExportZipAction` | passed, failed |
| 2 | Read export | `ExportInspection`: `vendor`, `schemes`, `warnings`, `error` | passed, warning, failed |
| 3 | Convert | result of `importExportZipAction` (`convertExportZip`), `report.unmapped` | passed, warning, failed |
| 4 | Check values and settings | `report.errors` whose reason does not start with `missing:` | passed, failed |
| 5 | Fill gaps | `report.errors` starting with `missing:`, `report.provenance` | passed, failed |
| 6 | Contrast | `report.contrast` | passed, failed, not run |
| 7 | Build files | runs whenever contrast ran | passed, not run |
| 8 | Publish | `report.passed` and the publish action | ready, blocked |

A step is `warning` when it passed and has warnings.

## What each step runs

All reading, converting, checking and file building is in `@brewflocktechnologies-ui/design-tokens` (0.1.0). It unpacks zip entries with its own reader over `node:zlib`, generates tones with `@material/material-color-utilities` (bundled), parses colours with `culori` and writes CSS with `style-dictionary`.

| # | Step | Code | Logic |
|---|------|------|-------|
| 1 | File | `exportZipUpload`, `readZip` | A zip of at most 2 MB, 500 entries and 1 MB per unpacked entry; no encryption or zip64. Entries are unpacked in memory only. |
| 2 | Read export | `detectConverter`, `listSchemes`, `defaultPair`, `pairAdvice` | Exactly one layout must match: Material Theme Builder (`m3`) or Fluent 2. For Material, pick a light and dark scheme and warn when they do not look like one theme. |
| 3 | Convert | the vendor's `convert`, `runRules` | One rule per token gives a light and a dark DTCG document. Each `$description` starts with the origin: `zip`, `dark-theme`, `gate-adjusted` or `inferred`. A rule the export no longer satisfies stops the import. |
| 4 | Check values and settings | `validateMeta`, `checkDocuments`, DTCG importer, `sanitizeMode`, `sanitizeValue`, `applyPins` | ID, version, label, fonts and base preset; 512 KB, 2,000 tokens, depth 32; aliases and alias loops; known token name and type; no `url()`, `var()`, `@import`, comments or hidden characters; px lengths and opaque colours only. |
| 5 | Fill gaps | `generate`, `baseLayer`, `missingTokens`, `deriveMissing` | Precedence: authored (export and pins), generated (brand hover and pressed, a missing mode), base preset, derived rules. An unfilled token is a `missing:` error and the compile stops. |
| 6 | Contrast | `contrastGate`, `suggestFix`, `planFixes` | Fixed pairs in both modes, 4.5:1 for text and 3:1 for borders, focus rings and presence. Suggests the nearest passing tone, combined over at most 10 rounds. |
| 7 | Publish | `publish` and the Studio's publish action | No errors and every pair passing, else `PublishBlockedError`. The Studio locks the tenant, numbers the version and handles fonts; the package compiles again, saves the version and moves the current pointer. |

Step 7, Build files: `artifactsFor` runs after contrast, also when it fails: `tokens.css` through Style Dictionary, `tokens.json` and `manifest.json` through `JSON.stringify`. Publish (row 7 above) is step 8.

Each step has a panel naming the functions that ran; Publish says what will run.

## Rules that keep the stepper truthful

- The compiler stops early when the settings are invalid or a token is missing. `report.contrast` is then empty and `report.provenance` is all zeros. Show step 6 as **not run** and step 5 without counts, never as passed.
- The authored count is not "from your export": it also holds pinned fixes and the converter's `dark-theme`, `gate-adjusted` and `inferred` values. For a zip import, show three counts: from your export (`zip`), set by the converter (the other three origins) and your pins. A pinned token counts only as a pin. Take the origins from the `$description`s of the draft's stored source documents, not from warning text. Drafts without these prefixes show one "authored" count.
- Steps 1 and 2 belong to the upload. The draft does not keep the zip, so the draft page shows steps 3 to 7 only.
- Steps 1 to 3 are shown only for a zip import. Drafts from a template, brand basics, DTCG or shadcn show steps 4 to 7.
- A draft records the flow `dtcg` for both zip and DTCG imports, so the draft page cannot tell them apart. It labels step 3 "Import" and shows the unmapped count.

## Changes

1. `apps/dashboard/src/app/tenant-ds/compile-steps.ts` (new): a pure function from `CompileReport` and the draft's source documents and pins to a list of `{ id, label, state, summary }`.
2. `apps/dashboard/src/app/tenant-ds/compile-stepper.tsx` (new): renders that list as an ordered list. Each step states its status in text, not by colour or icon alone, and links to the section with its details.
3. `apps/dashboard/src/app/tenant-ds/page.tsx`: put the stepper at the top of the Draft card; give the Errors, Contrast and Publish sections ids for the links.
4. `apps/dashboard/src/app/tenant-ds/start-forms.tsx`: show steps 1 to 3 under the zip form from the inspection and import results, inside a polite live region.

## Tables (step 1)

One table style for the page: a shaded header row, hairline row dividers, fixed column widths, status badges with text, and row actions in the last column. Wide tables scroll inside their card on narrow screens. Each keeps its caption or label and its row headers.

| Table | Columns | Change |
|-------|---------|--------|
| Contrast failures | Pair, ratio and minimum, suggested fix with current and new swatches, action | Restyle; "Apply all fixes" moves to the card header. |
| Versions | Version, published, status, action | Restyle; the current version gets a badge. |
| Tenants | The current columns | Restyle only. |
| Errors and warnings | Token, mode, reason | Replace the bulleted lists with tables; keep the `diagnostics-danger` and `diagnostics-warning` test ids. |

## Step 2: layout polish

Starts after step 1 is merged. No server action, form field or stored data changes.

| Component | Change |
|-----------|--------|
| Start a draft | A source picker (template, brand basics, DTCG, design tool zip, shadcn) that shows one form at a time. Without JavaScript, every form stays on the page. |
| Publish | Shows what blocks publishing, with links to the failing sections. |
| Embed, Design systems | Consistent spacing and grouping of their sections. Same content. |

Left as they are: Mapping, Font, Preview, and the Chat Widget Customisation page (separate work if wanted).

The end-to-end specs that use the start forms must first pick the source; update them in the same change.

## Tests

- `apps/dashboard/test/compile-steps.test.ts` (new): passing draft; invalid value; missing token (contrast is not run); contrast failure; warnings only; a zip import with converter-set values and a pin (the three counts). Step 2: an end-to-end check that each source can be picked and submitted, and that all forms show without JavaScript.
- `apps/dashboard/e2e/zip-import.spec.ts`: choosing a zip shows steps 1 and 2; importing shows the draft stepper; a contrast failure marks step 6 failed and step 7 blocked.

## Verification

```powershell
pnpm --filter dashboard exec vitest run test/compile-steps.test.ts
pnpm typecheck
pnpm dashboard:e2e
```

On `main` the end-to-end suite already fails at `e2e/systems.spec.ts:149` (it expects `data-brand` in the embed snippet, which only carries `data-system`), and the two tests after it do not run.

## Open questions

- Should a zip import be recorded on the draft (file name, vendor, warnings), so that steps 1 to 3 remain visible after a reload? That changes the draft's stored shape and is not part of this plan.
- The `missing:` prefix is matched on message text. A structured error code from `design-tokens` would be sturdier and belongs in `platform-designtokens`.

## As built

- The source picker lists the design tool zip first.
- "Build files" is its own step, so the checks have 8 steps.
- Tenant edit and delete are icons that open popups; Add tenant is a popup on the admin host.
- The admin host shows the page as a horizontal stepper, one block at a time: Tenant, Design systems, Start, Draft, Mapping (only when needed), Contrast, Font, Preview, Publish (with versions), Embed. A tenant's Studio stays one page. This replaces the one-page layout assumed above for that host.
- The admin host can edit any tenant's design system (see the ADR in `DECISIONS.md`), which is outside the scope this plan set.
- A tenant's own design system has no "Rename or delete" box.

