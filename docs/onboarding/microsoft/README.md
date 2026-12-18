# Microsoft tenant (Fluent 2): inputs, decisions and sign-off

The third worked example of the [golden flow](../GOLDEN-FLOW.md), after [GitHub](../github/README.md) and [Google](../google/README.md). Microsoft sent `fluent2.zip`, a Figma-variable export of Fluent 2 in DTCG form (Token Press). This folder holds what was derived from it and the decisions behind it.

| Item | Value |
|---|---|
| Tenant id / default system id | `microsoft` (the system id is `microsoft` after the first publish; `microsoft--<variant>` for any further theme) |
| Dev host | `microsoft.localhost` |
| Extends | `default` (supplies what the export does not; the only built-in system) |
| Modes | `light` and `dark`, both authored (see "The export has a light mode only") |
| Inputs to upload | [`inputs/light.tokens.json`](inputs/light.tokens.json), [`inputs/dark.tokens.json`](inputs/dark.tokens.json) |
| Token-by-token mapping | [`mapping.md`](mapping.md) (generated) |
| Converter | [`scripts/onboard/fluent2-to-canonical.mjs`](../../../scripts/onboard/fluent2-to-canonical.mjs) |
| Trimmed export for tests | [`fixture/`](fixture) (the 127 export tokens the converter reads, alias chains included) |

## What the zip is

Thirty-one files; the nine the converter reads hold 1,317 tokens, all `$type`d DTCG with Figma extensions.

| Part | Content |
|---|---|
| `primitive-primitive.json` | The raw palette: 49 neutral greys (`Grey-2` to `Grey-98`) with black and white, 49 colour families with 12 steps each (`Cranberry.Tint-30`, `Green.Shade-40`, ...), white and black alpha ramps, plus sizes, radii, stroke widths, line heights, weights and the font family (`Inter`) |
| `semantic-brand.json` | The brand ramp, `Brand-10` to `Brand-160` (`Brand-80` is `#0F6CBD`) |
| `semantic-mode-light.json` | Fluent 2's semantic colours, **light mode only**: `semantic.Neutral`, `Brand`, `Status`, `Palette`, `Material`. Almost every value is an alias into the primitives |
| `semantic-layout.json` | Corner radius, spacing (horizontal and vertical), stroke width and font-size aliases |
| `semantic-shape.json`, `component-s-*.json`, `semantic-s-*.json` | Component shape and variant sets (avatar, card, toast, ...) |
| `typography.json`, `shadows.json` | Type composites and `Shadow-02` to `Shadow-64` |

## The export has a light mode only

There is no dark mode file. The platform needs both, so dark is built from the export's own primitives, in the order of preference below. Every dark value says which of the three it is in its `$description`, and the three are different things for Microsoft to confirm.

| Origin | What it means | Count |
|---|---|---|
| `zip` | The export already has the dark value: its "Inverted" family (`Neutral.Background.Inverted` is `Grey-16`, `Brand.Foreground.Inverted` is `Brand-100`, ...) | 7 colours, plus the 35 mode-independent tokens |
| `dark-theme` | A primitive of the export, chosen by Fluent 2's published dark theme (for example neutral background 1 hover is `Grey-24`, brand background is `Brand-70`). The step is Fluent's choice, not the export's | 30 values: 25 colours and the 5 shadows (the export's light set with every alpha doubled, 0.12 to 0.24 and 0.14 to 0.28) |
| `gate-adjusted` | The export's own value fails the platform's contrast gate, so the next step of its palette is used | 1 colour |
| `inferred` | In neither the export nor Fluent 2's dark theme; chosen by analogy | 4 in dark (two borders, two control heights); the control heights are also inferred in light |

Every dark colour the converter writes is a colour the export contains. The light and dark values generated here equal the earlier built-in Fluent 2 preset (removed in the Default-only change) for all 74 tokens that preset defined, in both modes, except the font family.

## Findings and how they were handled

| Finding in the export | Effect | How it was handled |
|---|---|---|
| Light mode only (no `semantic-mode-dark`) | No dark source | Dark from the export's primitives, as above |
| `semantic.Corner-radius.24` aliases `{primitive.treeleaf-padding-left}`, which does not exist | A dangling alias | Not used. The converter only follows the tokens its mapping names |
| `Palette.*`, `Material.*`, the "Severe", "Away", "Available" and "Oof" statuses, swatches, the component sets | No canonical slot | Not imported |
| `typography.json` composites | Composite types have no canonical slot | Not imported; sizes, line heights and weights come from the primitives |
| `Font-family.Base` is `Inter`, the font Figma uses for Fluent's Segoe UI | The export names a font that ships no web font | `Inter` plus a system fallback stack (`Segoe UI` among them). Microsoft may prefer `Segoe UI` first: sign-off item 3 |
| No control height (button, input) | `size.control-height` and `size.input-height` have no source | `32px`, the primitive `Size.320`, which is Fluent 2's medium control (inferred) |
| No monospace family, no medium weight | Nothing to map | Left to Default |
| Export's dark red text (`Cranberry.Tint-30`, `#DC626D`) is 4.16:1 on the dark card | Fails the 4.5:1 gate | `Cranberry.Tint-40` (`#EEACB2`, 7.7:1); `gate-adjusted` in the mapping |

The result authors **77 of the 79 canonical tokens** in each mode. The other two come from Default: `font.family.monospace` and `font.weight.medium`.

## Compile result

Checked with the token compiler before any Studio step (`apps/dashboard/test/microsoft-onboarding.test.ts` keeps this true): **0 errors, 0 warnings, 0 unmapped, every contrast pair passes in both modes**, provenance 77 authored / 2 base per mode. `apps/dashboard/e2e/microsoft-onboarding.spec.ts` runs the whole golden flow: the draft preview in React and in Lit, light and dark; the tenant host in both modes with no axe violations; the admin gallery; the embed panel.

## Needs Microsoft sign-off

1. **Dark mode.** The export has none. Send Microsoft the 30 `dark-theme` rows of [`mapping.md`](mapping.md) and the `gate-adjusted` one; they are Fluent 2's published dark steps, which Microsoft may want to confirm against their own dark tokens (a real dark mode file replaces them: change each dark row in the converter to point at it and regenerate).
2. **Inferred values** (six rows: two borders in dark, and the control height and input height in both modes):

   | Mode | Token | Value | Why |
   |---|---|---|---|
   | dark | `color.status.success.border` | `#54B054` | Not in the export or Fluent 2's dark theme; it takes the success text colour (`Green.Tint-30`), as the platform's derive rule does |
   | dark | `color.status.warning.border` | `#FAA06B` | Same, with `Orange.Tint-30` |
   | both | `size.control-height`, `size.input-height` | `32px` | No control size token in the export; Fluent 2's medium control |

3. **Font.** `Inter` is what the export names; Fluent 2 itself uses `Segoe UI`. No web font ships with the import. To serve one, upload a licensed WOFF2 through the Studio Font card, or ask for `Segoe UI` first in the stack and regenerate.

## Decisions taken

1. **Light is taken from the export, dark from its primitives.** The export is the source of truth for every value; only the choice of dark steps is Fluent 2's, and it is flagged.
2. **Controls**: 4 px radius for controls and inputs (the export's `component.Button.Container`), 6 px for cards (`Corner-radius.Large`), 32 px control height.
3. **Type**: `font.size.200` to `700` are 12, 14, 16, 20, 24 and 28 px, with line heights 16, 20, 22 and 32 px.
4. **Elevation**: `shadow.2`, `4`, `8`, `16` are `Shadow-02` to `Shadow-16`; `shadow.card` is `Shadow-04`.
5. **Reusable converter** instead of a one-off, with a trimmed fixture and a byte-for-byte test, as for Google.

## How to re-run

1. Regenerate the inputs and mapping table from the zip (`--check` verifies the committed files; without the zip, use `--from docs/onboarding/microsoft/fixture`):
   ```powershell
   node scripts/onboard/fluent2-to-canonical.mjs --zip fluent2.zip --out docs/onboarding/microsoft/inputs --mapping docs/onboarding/microsoft/mapping.md
   node scripts/onboard/fluent2-to-canonical.mjs --zip fluent2.zip --out docs/onboarding/microsoft/inputs --mapping docs/onboarding/microsoft/mapping.md --check
   ```
2. `pnpm --filter dashboard onboard:samples` onboards the tenant for you (`apps/dashboard/scripts/onboard-samples.ts`): it registers `microsoft` on `microsoft.localhost`, imports the two files, gates and publishes `1.0.0`. By hand: register the tenant (golden flow phase 2), then on `microsoft.localhost:3000/studio` use "Import DTCG tokens", **One file per mode**, upload the two files, keep **Default** in **Fill gaps from**, import.
3. Expect no Mapping card, no errors or warnings, and "The draft passes the publish gate."
4. Publish `1.0.0`, then follow phases 5 and 6. The tenant then shows in the lab's **Tenant** picker and in both Storybooks after a browser refresh (`pnpm platform` shares the catalogue token).
