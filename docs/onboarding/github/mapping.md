<!-- Generated from primer.zip by a one-off script. Keep this table in step with inputs/*.json. -->
# Primer to canonical token mapping

Every authored canonical token, its value in each mode, and where it came from. **Origin**: `zip` = taken (alias-resolved, alpha composited) from the export; `inferred` = not in the export, see [README.md](README.md) for the sign-off list; `gate-adjusted` = a zip value changed to pass the contrast gate.

| Canonical token | Value | Origin | Source in primer.zip |
|---|---|---|---|
| `color.brand.background` | light `#1F883D`, dark `#248636` | zip / inferred | light: zip: semantic.light.button.primary.bgColor.rest<br>dark: inferred: dark button.primary.bgColor.rest is missing; extrapolated from hover and active |
| `color.brand.background-hover` | light `#1C8139`, dark `#1C8633` | zip / gate-adjusted | light: zip: semantic.light.button.primary.bgColor.hover<br>dark: gate-adjusted: zip: semantic.dark.button.primary.bgColor.hover is #29903B (white text 4.08:1, needs 4.5); compiler fix plan value |
| `color.brand.background-pressed` | light `#197935`, dark `#178932` | zip / gate-adjusted | light: zip: semantic.light.button.primary.bgColor.active<br>dark: gate-adjusted: zip: semantic.dark.button.primary.bgColor.active is #2E9A40 (white text 3.61:1, needs 4.5); compiler fix plan value |
| `color.brand.foreground` | light `#0969DA`, dark `#4493F8` | zip / zip | light: zip: semantic.light.button.outline.fgColor.disabled (accent base colour, alpha dropped)<br>dark: zip: semantic.dark.fgColor.accent |
| `color.brand.stroke` | light `#0969DA`, dark `#4493F8` | zip / zip | light: zip: semantic.light.button.outline.fgColor.disabled (accent base colour, alpha dropped)<br>dark: zip: semantic.dark.fgColor.accent |
| `color.foreground.1` | light `#1F2328`, dark `#F0F5FC` | zip / zip | light: zip: semantic.light.button.primary.borderColor.rest (text base colour, alpha dropped)<br>dark: zip: semantic-tokens.json constant semantic-F0F5FC |
| `color.foreground.2` | light `#59636E`, dark `#9198A1` | inferred / inferred | light: inferred: muted text chosen to pass AA on white (not in zip)<br>dark: inferred: muted text chosen to pass AA on dark surfaces (not in zip) |
| `color.foreground.3` | light `#636C76`, dark `#848D97` | inferred / inferred | light: inferred: hint text chosen to pass AA on white and tinted fills (not in zip)<br>dark: inferred: hint text chosen to pass AA on dark surfaces (not in zip) |
| `color.foreground.disabled` | light `#818B98`, dark `#454C55` | zip / zip | light: zip: semantic.light.button.invisible.bgColor.hover (neutral base colour, alpha dropped)<br>dark: zip: semantic.dark.control.fgColor.disabled (alpha as authored composited over #151B23) |
| `color.foreground.on-brand` | light `#FFFFFF`, dark `#FFFFFF` | zip / zip | light: zip: semantic.light.button.primary.fgColor.disabled (base colour, alpha dropped)<br>dark: zip: semantic.dark.button.primary.fgColor.disabled (base colour, alpha dropped) |
| `color.background.1` | light `#FFFFFF`, dark `#151B23` | zip / zip | light: zip: semantic.light.button.default.bgColor.disabled<br>dark: zip: semantic.dark.header.bgColor (base colour, alpha dropped) |
| `color.background.1-hover` | light `#F2F3F5`, dark `#252B34` | zip / zip | light: zip: semantic.light.button.invisible.bgColor.hover (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.control.transparent.bgColor.hover (alpha as authored composited over #151B23) |
| `color.background.1-pressed` | light `#ECEEF0`, dark `#292F38` | zip / zip | light: zip: semantic.light.button.invisible.bgColor.active (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.control.transparent.bgColor.active (alpha as authored composited over #151B23) |
| `color.background.2` | light `#F0F1F3`, dark `#252B34` | zip / zip | light: zip: semantic.light.counter.bgColor.muted (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.bgColor.neutral-muted (alpha as authored composited over #151B23) |
| `color.background.3` | light `#E6E8EA`, dark `#2D333C` | inferred / inferred | light: inferred: neutral base at alpha 0.2 over white (one step above background.2)<br>dark: inferred: neutral base at alpha 0.3 over the card (one step above background.2) |
| `color.background.disabled` | light `#F2F3F5`, dark `#1D232B` | zip / zip | light: zip: semantic.light.control.borderColor.disabled (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.control.borderColor.disabled (alpha as authored composited over #151B23) |
| `color.background.subtle-hover` | light `#F2F3F5`, dark `#252B34` | zip / zip | light: zip: semantic.light.button.invisible.bgColor.hover (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.control.transparent.bgColor.hover (alpha as authored composited over #151B23) |
| `color.surface.canvas` | light `#FFFFFF`, dark `#0D1117` | inferred / zip | light: inferred: white anchor (button.default.bgColor.disabled)<br>dark: zip: semantic.dark.avatar.shadow.color (page canvas) |
| `color.surface.card` | light `#FFFFFF`, dark `#151B23` | inferred / zip | light: inferred: white anchor (button.default.bgColor.disabled)<br>dark: zip: semantic.dark.header.bgColor (base colour, alpha dropped) |
| `color.surface.raised` | light `#FFFFFF`, dark `#151B23` | inferred / zip | light: inferred: white anchor (button.default.bgColor.disabled)<br>dark: zip: semantic.dark.header.bgColor (base colour, alpha dropped) |
| `color.status.danger.foreground` | light `#D1242F`, dark `#FA5E55` | zip / zip | light: zip: semantic.light.fgColor.danger<br>dark: zip: semantic.dark.button.danger.fgColor.rest |
| `color.status.danger.background` | light `#FFEBE9`, dark `#2C2027` | zip / zip | light: zip: semantic.light.control.danger.bgColor.active (base colour, alpha dropped)<br>dark: zip: semantic.dark.bgColor.danger-muted (alpha as authored composited over #151B23) |
| `color.status.danger.border` | light `#FFCDCD`, dark `#703132` | zip / zip | light: zip: semantic.light.borderColor.danger-muted (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.borderColor.danger-muted (alpha as authored composited over #151B23) |
| `color.status.success.foreground` | light `#116329`, dark `#3FB950` | inferred / zip | light: inferred: success text chosen to pass AA on the success tint (not in zip)<br>dark: zip: semantic.dark.diffBlob.addition.bgColor.num (base colour, alpha dropped) |
| `color.status.success.background` | light `#D1F8D9`, dark `#192F28` | zip / zip | light: zip: semantic.light.diffBlob.addition.bgColor.num<br>dark: zip: semantic.dark.bgColor.success-muted (alpha as authored composited over #151B23) |
| `color.status.warning.foreground` | light `#7D4E00`, dark `#D29922` | inferred / zip | light: inferred: warning text chosen to pass AA on the warning tint (not in zip)<br>dark: zip: semantic.dark.highlight.neutral.bgColor (base colour, alpha dropped) |
| `color.status.warning.background` | light `#F9F2DF`, dark `#2E2A1F` | inferred / zip | light: inferred: zip: semantic.light.borderColor.attention-muted base at alpha 0.15 over white (mirrors the dark mode tint)<br>dark: zip: semantic.dark.bgColor.attention-muted (alpha as authored composited over #151B23) |
| `color.status.success.border` | light `#B7E7C4`, dark `#1F5030` | zip / zip | light: zip: semantic.light.borderColor.success-muted (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.borderColor.success-muted (alpha as authored composited over #151B23) |
| `color.status.warning.border` | light `#EEDCAB`, dark `#574319` | zip / zip | light: zip: semantic.light.borderColor.attention-muted (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.borderColor.attention-muted (alpha as authored composited over #151B23) |
| `color.stroke.1` | light `#D1D9E0`, dark `#3D444D` | zip / zip | light: zip: semantic.light.borderColor.muted (base colour, alpha dropped)<br>dark: zip: semantic.dark.borderColor.muted (base colour, alpha dropped) |
| `color.stroke.2` | light `#DFE4E9`, dark `#313840` | zip / zip | light: zip: semantic.light.borderColor.muted (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.borderColor.muted (alpha as authored composited over #151B23) |
| `color.stroke.accessible` | light `#818B98`, dark `#656C76` | zip / zip | light: zip: semantic.light.button.invisible.bgColor.hover (neutral base colour, alpha dropped)<br>dark: zip: semantic.dark.control.fgColor.disabled (neutral base colour, alpha dropped) |
| `color.stroke.disabled` | light `#F2F3F5`, dark `#1D232B` | zip / zip | light: zip: semantic.light.borderColor.disabled (alpha as authored composited over #FFFFFF)<br>dark: zip: semantic.dark.borderColor.disabled (alpha as authored composited over #151B23) |
| `color.focus.stroke-outer` | light `#0969DA`, dark `#4493F8` | zip / zip | light: zip: semantic.light.button.outline.fgColor.disabled (accent base colour, alpha dropped)<br>dark: zip: semantic.dark.fgColor.accent |
| `color.focus.stroke-inner` | light `#FFFFFF`, dark `#0D1117` | inferred / zip | light: inferred: page canvas white<br>dark: zip: semantic.dark.avatar.shadow.color (page canvas) |
| `font.family.base` | `Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Helvetica, Arial, sans-serif` (both) | zip | zip: semantic.*.fontStack.sansSerif = Inter; system fallback stack added (no web font ships with the import) |
| `font.size.200` | `12px` (both) | zip | zip: semantic.*.text.caption.size (number, converted to px where needed) |
| `font.size.300` | `14px` (both) | zip | zip: semantic.*.text.body.size.medium (number, converted to px where needed) |
| `font.size.400` | `16px` (both) | zip | zip: semantic.*.text.body.size.large (number, converted to px where needed) |
| `font.size.500` | `20px` (both) | zip | zip: semantic.*.text.subtitle.size (number, converted to px where needed) |
| `font.size.600` | `32px` (both) | zip | zip: semantic.*.text.title.size.large (number, converted to px where needed) |
| `font.size.700` | `40px` (both) | zip | zip: semantic.*.text.display.size (number, converted to px where needed) |
| `font.weight.regular` | `400` (both) | zip | zip: base-typography.json base.text.weight.normal |
| `font.weight.medium` | `500` (both) | zip | zip: base-typography.json base.text.weight.medium |
| `font.weight.semibold` | `600` (both) | zip | zip: base-typography.json base.text.weight.semibold |
| `line-height.200` | `16px` (both) | zip | zip: semantic.*.text.caption.lineHeight (number, converted to px) |
| `line-height.300` | `20px` (both) | zip | zip: semantic.*.text.body.lineHeight.medium (number, converted to px) |
| `line-height.400` | `24px` (both) | zip | zip: semantic.*.text.body.lineHeight.large (number, converted to px) |
| `line-height.600` | `48px` (both) | zip | zip: semantic.*.text.title.lineHeight.large (number, converted to px) |
| `spacing.xxs` | `2px` (both) | zip | zip: semantic.*.space.xxsmall (number, converted to px) |
| `spacing.xs` | `4px` (both) | zip | zip: semantic.*.space.xsmall |
| `spacing.s` | `8px` (both) | zip | zip: base-size.json base.size.8 |
| `spacing.m` | `12px` (both) | zip | zip: base-size.json base.size.12 |
| `spacing.l` | `16px` (both) | zip | zip: base-size.json base.size.16 |
| `spacing.xl` | `20px` (both) | zip | zip: base-size.json base.size.20 |
| `spacing.xxl` | `24px` (both) | zip | zip: base-size.json base.size.24 |
| `spacing.xxxl` | `32px` (both) | zip | zip: base-size.json base.size.32 |
| `size.control-height` | `32px` (both) | zip | zip: semantic.*.control.medium.size |
| `size.input-height` | `32px` (both) | zip | zip: semantic.*.control.medium.size |
| `spacing.control-padding-x` | `12px` (both) | zip | zip: semantic.*.control.medium.paddingInline.normal |
| `size.unit` | `4px` (both) | zip | zip: base-size.json base.size.4 |
| `radius.small` | `3px` (both) | zip | zip: semantic.*.borderRadius.small |
| `radius.medium` | `6px` (both) | zip | zip: semantic.*.borderRadius.medium |
| `radius.large` | `12px` (both) | zip | zip: semantic.*.borderRadius.large |
| `radius.xlarge` | `16px` (both) | zip | zip: semantic-tokens.json radius.16 |
| `radius.circular` | `9999px` (both) | zip | zip: semantic.*.borderRadius.full |
| `radius.control` | `6px` (both) | zip | zip: semantic.*.borderRadius.default |
| `radius.input` | `6px` (both) | zip | zip: semantic.*.borderRadius.default |
| `radius.surface` | `6px` (both) | zip | zip: semantic.*.borderRadius.default |
| `shadow.2` | `0 1px 0 0 rgba(31, 35, 40, 0.1)` (both) | zip | zip: shadows.json shadow.resting.xsmall (same in both modes: the export has one shadow set) |
| `shadow.4` | `0 1px 3px 0 rgba(31, 35, 40, 0.08), 0 1px 0 0 rgba(31, 35, 40, 0.06)` (both) | zip | zip: shadows.json shadow.resting.small (same in both modes: the export has one shadow set) |
| `shadow.8` | `0 3px 6px 0 rgba(37, 41, 46, 0.12)` (both) | zip | zip: shadows.json shadow.resting.medium (same in both modes: the export has one shadow set) |
| `shadow.16` | `0 6px 18px 0 rgba(37, 41, 46, 0.12), 0 6px 12px -3px rgba(37, 41, 46, 0.04), 0 0 0 1px rgba(209, 217, 224, 0.5)` (both) | zip | zip: shadows.json shadow.floating.small (same in both modes: the export has one shadow set) |
| `shadow.card` | `0 1px 3px 0 rgba(31, 35, 40, 0.08), 0 1px 0 0 rgba(31, 35, 40, 0.06)` (both) | zip | zip: shadows.json shadow.resting.small (same in both modes: the export has one shadow set) |
