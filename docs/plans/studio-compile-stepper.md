# Plan: show the zip-to-publish checks as a stepper in the Studio

Status: proposed, not implemented.

Paths and routes are those of `main` at `6f4ee06`: the Studio page is `/tenant-ds` (formerly `/dashboard`). Implement on a branch cut from `main`.

## Goal

Someone who uploads a design tool export should see which checks ran, what each one found, and what still blocks publishing. Today the draft page shows errors, warnings and contrast results in separate places and does not show the order of the checks.

## Scope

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
| 7 | Publish | `report.passed` and the publish action | ready, blocked |

A step is `warning` when it passed and has warnings.

## Rules that keep the stepper truthful

- The compiler stops early when the settings are invalid or a token is missing. `report.contrast` is then empty and `report.provenance` is all zeros. Show step 6 as **not run** and step 5 without counts, never as passed.
- "From your export" counts include pinned fixes, because pins are part of the authored layer. Label the count "yours (export and pins)".
- Steps 1 and 2 belong to the upload. The draft does not keep the zip, so the draft page shows steps 3 to 7 only.
- Steps 1 to 3 are shown only for a zip import. Drafts from a template, brand basics, DTCG or shadcn show steps 4 to 7.
- A draft records the flow `dtcg` for both zip and DTCG imports, so the draft page cannot tell them apart. It labels step 3 "Import" and shows the unmapped count.

## Changes

1. `apps/dashboard/src/app/tenant-ds/compile-steps.ts` (new): a pure function from `CompileReport` to a list of `{ id, label, state, summary }`.
2. `apps/dashboard/src/app/tenant-ds/compile-stepper.tsx` (new): renders that list as an ordered list. Each step states its status in text, not by colour or icon alone, and links to the section with its details.
3. `apps/dashboard/src/app/tenant-ds/page.tsx`: put the stepper at the top of the Draft card; give the Errors, Contrast and Publish sections ids for the links.
4. `apps/dashboard/src/app/tenant-ds/start-forms.tsx`: show steps 1 to 3 under the zip form from the inspection and import results, inside a polite live region.

## Tests

- `apps/dashboard/test/compile-steps.test.ts` (new): passing draft; invalid value; missing token (contrast is not run); contrast failure; warnings only.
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
