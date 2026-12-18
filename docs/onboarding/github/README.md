# GitHub tenant (Primer): inputs, decisions and sign-off

The worked example of the [golden flow](../GOLDEN-FLOW.md). GitHub sent `primer.zip`, a Figma-variable export of Primer in DTCG form. This folder holds what was derived from it and the decisions behind it.

| Item | Value |
|---|---|
| Tenant id / default system id | `github` (the system id is `github` after the first publish; `github--high-contrast` is its variant, if added) |
| Dev host | `github.localhost` |
| Extends | `default` (supplies what the export does not; the only built-in system) |
| Inputs to upload | [`inputs/light.tokens.json`](inputs/light.tokens.json), [`inputs/dark.tokens.json`](inputs/dark.tokens.json) |
| Token-by-token mapping | [`mapping.md`](mapping.md) |

## What the zip is, and why it was not uploaded as is

The export is **component-level** Figma output (Token Press 3.0): 884 tokens across 9 files. Uploading it directly would fail in the Studio for four reasons, so it was converted once into two canonical files.

| Finding in the export | Effect on the platform | How it was handled |
|---|---|---|
| `semantic/light.json` and `dark.json` are 100% aliases into `primitive-theme-values`, `base-size` and others | Needs cross-file resolution | Aliases resolved across the merged documents per mode |
| 80 of 107 primitive colours are translucent | Canonical colours must be opaque; the DTCG importer does not composite | Composited over the mode's canvas or card (light white, dark `#0D1117` / `#151B23`) |
| About 40 lengths are `$type: number` (for example `text.body.size.medium = 14`) | Fail the canonical `dimension` type check | Written as px dimensions |
| `typography.json` composites, `string` tokens, `data-table`, `buttongroup` | No canonical slot | Not imported |
| **No core colour roles**: no page background, default text, default border, neutral scale or accent scale | Cannot be mapped 1:1 | Inferred from colours that do appear in the export (see below) |
| Export quirks: every `fontStack.*` resolves to `Inter` (including monospace); `avatar.shadow.offsetY` aliases `offsetX`; dark has no `button.primary.bgColor.rest` | Would produce wrong values | Primer's monospace is not used; wrong aliases are not used; dark rest is extrapolated |

The result authors **74 of the 79 canonical tokens** in each mode. The other five come from Default: `stroke.width.thin`, `stroke.width.thick`, `focus.width`, `font.family.monospace`, `font.weight.bold`.

## Compile result

Checked with the token compiler before any Studio step (`apps/dashboard/test/github-onboarding.test.ts` keeps this true): **0 errors, 0 warnings, 0 unmapped, all 38 contrast pairs pass**, provenance 74 authored / 5 base per mode.

## Needs GitHub sign-off (16 values)

None of these exist in `primer.zip`. They keep the tenant on-brand and accessible until GitHub supplies the real tokens. Send this list back to GitHub; replace a value in `inputs/*.json` and the table in `mapping.md`, then re-run the import and the checks.

| Mode | Token | Value | Why |
|---|---|---|---|
| light | `color.surface.canvas`, `surface.card`, `surface.raised`, `focus.stroke-inner` | `#FFFFFF` | White is the only canvas anchor in the export |
| light | `color.foreground.2` | `#59636E` | Muted text chosen to pass AA on white |
| light | `color.foreground.3` | `#636C76` | Hint text chosen to pass AA on white and tinted fills |
| light | `color.background.3` | `#E6E8EA` | One step above `background.2` (neutral at alpha 0.2) |
| light | `color.status.success.foreground` | `#116329` | Success text chosen to pass AA on the success tint |
| light | `color.status.warning.foreground` | `#7D4E00` | Warning text chosen to pass AA on the warning tint |
| light | `color.status.warning.background` | `#F9F2DF` | Attention base at alpha 0.15 over white |
| dark | `color.brand.background` | `#248636` | Dark rest is missing from the export; extrapolated from hover and active |
| dark | `color.foreground.2` | `#9198A1` | Muted text chosen to pass AA on dark surfaces |
| dark | `color.foreground.3` | `#848D97` | Hint text chosen to pass AA on dark surfaces |
| dark | `color.background.3` | `#2D333C` | One step above `background.2` (neutral at alpha 0.3) |

And two **gate-adjusted** values (the export's value fails the platform's contrast gate, so the compiler's own suggestion is used):

| Mode | Token | Export value | Used | Reason |
|---|---|---|---|---|
| dark | `color.brand.background-hover` | `#29903B` | `#1C8633` | White text 4.08:1, needs 4.5 |
| dark | `color.brand.background-pressed` | `#2E9A40` | `#178932` | White text 3.61:1, needs 4.5 |

Total: 14 inferred (10 light, 4 dark; the first light row covers four tokens) plus 2 gate-adjusted = 16.

## Decisions taken

1. **Missing colour roles** are inferred from the export's anchors and flagged here, not blocked on and not left to Default (which would not look like GitHub).
2. **Font**: `font.family.base` is `Inter` plus a system fallback stack. No web font ships with the import. To serve Inter, upload a licensed WOFF2 through the Studio Font card later.
3. **Shadows**: the export has one shadow set; it is used in both modes.
4. **Variants** (high contrast, dimmed, colour-blind) are not part of `primer.zip`. The platform supports them as `github--<variant>` design systems added in the Studio (see "Adding a theme variant" in the [golden flow](../GOLDEN-FLOW.md)); none is built from these inputs.

## How to re-run

1. Registered tenant: `github` on `github.localhost` (golden flow phase 2).
2. Studio on `github.localhost:3000/studio`, "Import DTCG tokens": **One file per mode**, upload the two files above, keep **Default** in **Fill gaps from**, import.
3. Expect no Mapping card (every name is canonical), no errors or warnings, and "The draft passes the publish gate."
4. Publish `1.0.0`, then follow phases 5 and 6.
