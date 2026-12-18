# Google tenant (Material 3): inputs, decisions and how to add a theme

The second worked example of the [golden flow](../GOLDEN-FLOW.md), after [GitHub](../github/README.md). Google sent `material.zip`, a **Material Theme Builder** export (Token Press 3.0, Figma variables in DTCG form). This folder holds what was derived from it and the decisions behind it.

| Item | Value |
|---|---|
| Tenant id / default system id | `google` (the system id is `google` after the first publish; `google--<variant>` for any further theme) |
| Dev host | `google.localhost` |
| Extends | `default` (supplies what the export does not; the only built-in system) |
| Default theme | the zip's baseline: `light/` and `dark/` (primary `#6750A4`) |
| Inputs to upload | [`inputs/light.tokens.json`](inputs/light.tokens.json), [`inputs/dark.tokens.json`](inputs/dark.tokens.json) |
| Token-by-token mapping | [`mapping.md`](mapping.md) (generated) |
| Converter | [`scripts/onboard/m3-to-canonical.mjs`](../../../scripts/onboard/m3-to-canonical.mjs) |
| Trimmed export for tests | [`fixture/`](fixture) (only the fields the converter reads) |

## What the zip is

| Part | Content |
|---|---|
| `light/`, `dark/` | The baseline scheme: 49 colour roles (`Schemes.Primary`, `Surface-Container-*`, `Error-Container`, ...), 49 x 3 `State-Layers` tints, an add-on and a few stray primitives (`radius.49-71`, `font-size.162-5`) |
| `light-high-contrast/`, `dark-high-contrast/`, `*-medium-contrast/`, `monochrome-lt/dt`, and 12 colour seeds (`pink-lt/dt` ... `purple-lt/dt`) | 28 more schemes in the same shape |
| `shared/` | `shape.json` (corner steps), `typescale.json` (sizes, line heights), `typography.json` (composites), `shadows.json` (`Elevation-Light/Dark` 1 to 5) |
| `baseline/font-theme.json`, `wireframe/font-theme.json` | Fonts and weights (Roboto) |

Everything is an **opaque sRGB colour** or a px dimension, and the importer already reads that form. So, unlike Primer, **no value had to be invented**: the export has a role for every canonical colour except the success and warning families.

| Finding in the export | Effect | How it was handled |
|---|---|---|
| No success or warning roles (Material 3 has only Error) | `color.status.success.*` and `warning.*` have no source | Left to Default (flagged for Google, below) |
| `State-Layers.*` are alpha tints | Canonical colours must be opaque | Not imported. Hover, pressed and the disabled tints are recomputed as opaque blends using M3's own opacities (8%, 10%, 12%, 38%) |
| Fixed, Dim, Bright, Scrim, Inverse roles | No canonical slot | Not imported |
| `typography.json` composites, tracking | No canonical slot (composite types unsupported) | Not imported; sizes and line heights come from `typescale.json` |
| `Corner/Full` is 1000 px | Fine as a pill, but not for very large surfaces | Raised to 9999 px, the platform's circular radius |
| The font theme names Roboto but ships no web font | Nothing to serve | `Roboto` plus a system fallback stack. A licensed WOFF2 can be uploaded in the Studio Font card later |
| The spacing, radius and font-size primitives (`49-71`, `162-5`) | Junk Figma scratch values | Not used. M3's component sizes (40 px buttons, 56 px fields) are not in the export either, so Default's sizes apply |

## Compile result

Checked with the token compiler before any Studio step (`apps/dashboard/test/google-onboarding.test.ts` keeps this true): **0 errors, 0 warnings, 0 unmapped, every contrast pair passes** in both modes. The export authors **56 of the 79** canonical tokens in each mode; the other 23 come from Default: the six success and warning colours, the eight spacing steps and `spacing.control-padding-x`, `size.control-height`, `size.input-height`, `size.unit`, the two stroke widths, `focus.width`, `font.family.monospace` and `font.weight.bold`.

## Needs Google sign-off

None of the values is inferred. Two things are worth confirming with Google:

1. **Success and warning colours.** Material 3 defines none, so Default's green and amber show beside Google's purple. Send Google the two families; replace them by adding `color.status.success.*` / `warning.*` to the input files (or to the converter's mapping) and re-import.
2. **One gate adjustment.** In the baseline light scheme `Schemes.Outline` (`#79747E`) is below 4.5:1 on the canvas, so `color.foreground.3` (hint text) uses Outline blended 50% toward On-Surface-Variant (`#615D67`). The mapping table marks it `gate-adjusted`.

## Decisions taken

1. **Default theme** is the baseline scheme (`light` + `dark`). The other schemes stay available as future themes.
2. **Shape** follows Material 3: pill controls (`radius.control` = 9999 px), 4 px inputs, 12 px cards, 8/12/16/28 px steps.
3. **Type**: Label/Body/Title/Headline/Display steps become `font.size.200` to `700` (12, 14, 16, 22, 28, 36 px) with line heights 16, 20, 24 and 36 px.
4. **Elevation**: M3 levels 1, 2, 3, 4 become `shadow.2`, `4`, `8`, `16` (and `card` = level 2), from the light or dark elevation set per mode.
5. **Reusable converter** instead of a one-off: a different pair of scheme folders is a different theme (next section).

## Adding another Google theme later

The golden flow's "Adding a theme variant" applies unchanged; the converter supplies the input files.

1. Convert the scheme pair (for example the high-contrast one; a pair that cannot satisfy the gate fails with the token and the surfaces named):

   ```powershell
   node scripts/onboard/m3-to-canonical.mjs --zip material.zip --light light-high-contrast --dark dark-high-contrast `
     --label "Google high contrast" --out docs/onboarding/google/inputs-high-contrast --mapping docs/onboarding/google/mapping-high-contrast.md
   ```

2. On `google.localhost:3000/studio` use **New design system** (name `high-contrast`): the Studio creates the draft `google--high-contrast`. Import the two files like phase 3 (one file per mode, Fill gaps from Default).
3. Publish it. The tenant's Settings, the lab header and the Storybook toolbar now show a **Theme** selector; the embed accepts `data-system="google--high-contrast"`.

All 15 scheme pairs in the zip (baseline, medium and high contrast, monochrome, the 12 colour seeds) convert with this converter without error. The converter's tests compile the **high-contrast** pair through the Studio gate (it needs the converter's fallback roles, and passes); the other pairs were converted but not gate-checked in tests, so run the Studio import and read `gate-status` before publishing one.

## How to re-run

1. `node scripts/onboard/m3-to-canonical.mjs --zip material.zip --label Google --out docs/onboarding/google/inputs --mapping docs/onboarding/google/mapping.md` (add `--check` to verify the committed files are up to date). Without the zip, use `--from docs/onboarding/google/fixture`.
2. Registered tenant `google` on `google.localhost` (golden flow phase 2).
3. Studio on `google.localhost:3000/studio`, "Import DTCG tokens": **One file per mode**, upload the two files, keep **Default** in **Fill gaps from**, import.
4. Expect no Mapping card, no errors or warnings, and "The draft passes the publish gate."
5. Publish `1.0.0`, then follow phases 5 and 6.
