# Golden flow: onboarding a tenant

How a new tenant goes from "we received their design tokens" to "their host renders their design language, in light and dark, and their chat widget works". It is the canonical, repeatable path; GitHub (Primer) is the worked example in [`github/`](github/README.md).

**Nothing in this flow changes platform code.** A tenant is data: a registry record, a draft, immutable published versions and embed settings. No deploy, no rebuild, no new component. (`apps/dashboard/src/tenants.ts`: "Onboarding a tenant needs no deploy.")

Progress is logged by every agent or person who works a phase, in [`progress/registry.jsonl`](progress/README.md), and watched in `progress/index.html`.

## Who does what

| Role | Does |
|---|---|
| **Tenant** | Provides the inputs in phase 0 and signs off inferred values |
| **Operator** (person or agent) | Runs phases 1 to 6 in the Studio and logs each step |
| **Platform** | Accepts only what it can express, and gates publish on errors and contrast |
| **Reviewer** | Checks the evidence in phase 6 and records the hand-over |

## Phases at a glance

| # | Phase | Tenant provides | Platform accepts / enforces | Done when (evidence) |
|---|---|---|---|---|
| 0 | Intake | id, display name, host, token export, allowed origins, font licence (optional), brand contact | See "What is accepted" below | Inputs in hand; format recognised |
| 1 | Triage and convert | sign-off on inferred values | Canonical names, opaque colours, px lengths | Canonical `light` and `dark` files; coverage and gap report |
| 2 | Register tenant | n/a | Valid id and host, unique, admin host only | Tenant row in the Studio list (`tenants.json`) |
| 3 | Studio import | n/a | Sanitizer, limits, contrast gate | Draft saved; `gate-status` passes; zero errors |
| 4 | Publish | n/a | Gated `publish()`; immutable version | `1.0.0` current; `systemId` = tenant id |
| 5 | Embed | origins, a place for the secret | Origin allow-list, hashed secrets | Panel header allows only those origins; token mints |
| 6 | Verify and hand over | final sign-off | n/a | Checklist below green; hand-over record filled |
| 7 | Later | n/a | Variants ("Adding a theme variant"), see "Known limits" | Out of scope for a first onboarding |

## What is accepted

Everything enters through the Studio's start forms (`apps/dashboard/src/server/studio/validation.ts`) and the token compiler's importers (`@brewflocktechnologies-ui/design-tokens/compile`, importers).

| Input | Accepted | Notes |
|---|---|---|
| **DTCG per mode** | One JSON file for `light` and/or `dark` | Missing mode is generated from the other. Preferred for a design-system export. |
| **DTCG Resolver** | A Resolver document and up to 20 referenced files | `sets` and `modifiers`; exactly one modifier with `light`/`dark` contexts |
| **Material Theme Builder export** | A zip of per-scheme `m3.json` folders plus `shared/` and a font theme (Token Press / Figma variables, DTCG) | **Upload the zip in the Studio** (*Import a design tool export*): pick the light and dark scheme folders, and it is converted on the server into the two canonical documents and imported like a DTCG pair. Or convert it yourself with `scripts/onboard/m3-to-canonical.mjs` to commit the files (see phase 1 and [`google/README.md`](google/README.md)) |
| **Fluent 2 export (Token Press)** | A zip of DTCG files: primitives, semantic brand and layout, and `semantic-mode-light.json` (light only) | **Upload the zip in the Studio** (same form; there is no scheme to pick), or convert it with `scripts/onboard/fluent2-to-canonical.mjs` (see phase 1 and [`microsoft/README.md`](microsoft/README.md)) |

The Studio's zip form (`apps/dashboard/src/app/studio/start-forms.tsx`, `ExportZipForm`) asks the server what is in the file as soon as it is chosen (vendor, scheme folders with their primary colours, and a warning when the light and dark primaries are clearly different hues, which is what a custom-colour export with a stock dark folder looks like, with the closest dark schemes of the same export offered as one-click alternatives). Which scheme is light and which is dark is decided by each scheme's own surface colour, not its folder name: the defaults are the scheme called `light` / `dark` (or `<colour>-lt` / `<colour>-dt`) whose surface really is of that mode, each dropdown lists the schemes of its mode, and a scheme chosen as light that is dark (or the reverse) is flagged. The upload is limited to 2 MB and 500 entries, 1 MB per unpacked entry, and is read in memory only. What the draft stores is the converted pair (every value's origin in its `$description`), so a draft made from a zip behaves exactly like one made from two DTCG files. For a tenant you will onboard repeatably, still commit the converted files and the mapping table (phase 1).

Both converters, and any vendor added later, run through one command that detects the vendor from the export's files: `node scripts/onboard/convert.mjs --zip <file> --out <dir> [--vendor m3|fluent2] [--light <scheme>] [--dark <scheme>] [--label Name] [--mapping <file>] [--check]`. The rules are data (the `compile/converters` module of the design-tokens package, one row per canonical token), run by one engine (`rules.ts`); the zip is read by a dependency-free reader with size, entry-count and per-entry limits (`archive.ts`). **Adding a vendor** = a new rule table that exports `detect` and `convert`, an entry in the registry (`converters/index.ts`), a trimmed fixture folder and a byte-for-byte test; `test/converters.test.ts` already checks that every row names a real canonical token. A light and dark scheme whose primaries are clearly different hues produce a warning (the dark folder of a custom-colour Material export is often still the stock purple scheme): look before importing.
| **shadcn theme CSS** | The `:root` and `.dark` blocks | `rem` radius becomes px; bare HSL channels accepted; translucent colours are composited |
| **Brand basics (seed)** | Primary colour, optional secondary and neutral, font stack, corner, density | The generator makes every role in both modes |
| **Template** | Default (the only built-in system), optional brand colour | |

Rules every value passes (`values/sanitize.ts`, `limits.ts`):

- **Names**: a source path equal to a canonical token name maps automatically (`color.brand.background`). Any other path is *unmapped* until you map it in the Studio. One source path per canonical slot. The platform has **95 canonical tokens**; a tenant need not author all of them, Default, which every tenant extends, fills the rest.
- **Colours**: hex, `rgb()`, `hsl()`, `oklch()`, `oklab()` or named, and **opaque**. Translucent colours are rejected (the shadcn importer is the only one that composites).
- **Lengths**: `px` (or `0`). `rem`, `em` and `%` are rejected.
- **Types**: `color`, `dimension`, `duration`, `fontFamily`, `fontWeight`, `number`, `shadow`, `cubicBezier`. A source `$type` must match the canonical type (a `number` is not a `dimension`).
- **Not supported**: `$extends`, JSON-pointer `$ref` aliases, composite `typography`, `border`, `transition`, `gradient`, `strokeStyle`.
- **Limits**: 512K characters, 2,000 tokens, depth 32, alias chain 32, 512 characters per resolved value, 512 KB per uploaded file.
- **Always rejected**: `url()`, `@import` and other @-rules, `expression()`, leftover `var()`, escapes, comments, control characters.
- **Contrast gate**: every pair in `contrastPairs` in @brewflocktechnologies-ui/design-tokens (`contrast.ts`) must pass (WCAG AA) in both modes. The Studio offers per-pair suggestions and a joint fix plan.

## Phase 0: Intake

**Tenant provides**

- Tenant **id**: lowercase letters, digits, single dashes; not `default`; no `--`; not `fonts`.
- **Display name** (1 to 80 characters), and the **host** the tenant will be served on (`<id>.localhost` in development).
- The **token export** (any accepted input above), and a note of what it contains.
- The **origins** of the websites that will embed the chat (exact `scheme://host:port`).
- A **font** only if they have a WOFF2 file they are licensed to embed.

**Operator**: confirm the format is on the accepted list; if the export is something else (Tokens Studio legacy JSON, Figma variables via API), stop and agree a conversion. Log phase 0.

## Phase 1: Triage and convert

1. Resolve the export against the canonical contract: which of the 95 tokens exist, which do not, which values are translucent, `rem`, or the wrong `$type`.
2. Write a **coverage and gap report** and decide each gap: author it from the source, infer it from a documented anchor, or let Default fill it. **Every inferred value goes on a sign-off list for the tenant.**
3. Produce two files with canonical names: `light.tokens.json` and `dark.tokens.json`. Put the mode-independent tokens (radius, spacing, type scale) in **both** files. Record the provenance of each token in `$description` and keep a mapping table.
4. Commit the files. `.data/` is gitignored, so the committed inputs are what make the onboarding repeatable.

Examples: GitHub's export needed alias resolution, alpha compositing, number to px conversion and inferred neutrals (one-off conversion; see [`github/README.md`](github/README.md)). Google's Material 3 export needed no inferred values and is converted by a committed, reusable script (`node scripts/onboard/m3-to-canonical.mjs --zip <file> --light <scheme> --dark <scheme> --label <Name> --out <dir> --mapping <file>`, `--check` to verify committed files); see [`google/README.md`](google/README.md). Microsoft's Fluent 2 export (`fluent2.zip`) has a **light mode only**: `scripts/onboard/fluent2-to-canonical.mjs --zip <file> --out <dir> --mapping <file>` takes the light colours from its semantic tokens and builds dark from its primitives, using the steps of Fluent 2's published dark theme. Those dark rows, and any dark value that fails the contrast gate, are marked in the provenance and listed for sign-off; see [`microsoft/README.md`](microsoft/README.md). A source with a single mode is a case to flag to the tenant, not to hide: the platform can also generate the missing mode from the other, but then it is the platform's colour maths, not the tenant's dark. Prefer a committed converter when the export format is one a second tenant could send too.

## Phase 2: Register the tenant

On the **admin host's** Studio (`STUDIO_ADMIN_HOST`, for example `localhost:3000`), use **Add a tenant**: Name, Id, Host. The Studio must be enabled (`STUDIO_ENABLED=1`); see `apps/dashboard/src/server/config.ts`.

Gate: the new row appears in the tenant list. Until the first publish the host renders the Platform default.

## Phase 3: Studio import

Open **the tenant's own host**, `http://<id>.localhost:3000/tenant-ds`, or, on the admin host, choose **Manage tenant** for the tenant in the tenant list (Platform's own opens on the admin host, any other tenant on its own host). A tenant's host always edits that tenant. Embed settings (phase 5) are only on the tenant's own host.

1. **Import DTCG tokens**: choose **One file per mode**, upload the light and dark files, keep **Default** in **Fill gaps from** (the only choice: a tenant fills what it does not define from Default), and import.
2. Read the draft: **Errors** (any error blocks publish), **Warnings**, the **unmapped** count, **Contrast** and **Preview** (the real React and Lit components in the draft's tokens).
3. If a **Mapping** card appears, map each source path to a canonical slot and save.
4. If contrast fails, **apply the suggested fix** per pair or **apply all fixes**. Fixes are saved as pins and recorded.
5. Optionally upload the tenant's font (WOFF2, licence attestation required).

Gate: `The draft passes the publish gate.` with no errors.

## Phase 4: Publish

Use the **Publish** card; the first publish is `1.0.0`. Publish order is version, font, record, then `current`, and then the tenant's `systemId` is switched to its own id once. Published versions are immutable; a mistake is a new version or a rollback from the **Versions** table.

## Phase 5: Embed (chat widget)

In the tenant Studio's **Embed** card:

1. **Allow origin** for each origin from phase 0.
2. **Issue a secret**. It is shown **once**; store it only in the tenant's backend. Never put it in this repository, a log, the registry, or a browser page.
3. Give the tenant the snippet shown in the card:
   ```html
   <script src="<PLATFORM_ORIGIN>/embed/v1/loader.js" data-system="<id>" data-mode="system" async></script>
   ```
   Optional: a launcher hint, `data-hint="Chat with us"` (at most 120 characters) with `data-hint-trigger` (`hover` / `always`), `data-hint-placement` (`start` / `end` / `top` / `bottom`), `data-hint-arrow="false"`, `data-hint-tone` (`inverse` / `surface` / `brand`), `data-hint-shape` (`rounded` / `bubble` / `pill`), `data-hint-size` (`sm` / `md`), `data-hint-outline` and `data-hint-elevation` (`none` / `low` / `medium` / `high`): the `hint-*` attributes of `ds-chat-launcher`. Invalid values stop the widget with a console error, like an invalid `data-mode`. The hint retires when the visitor first opens the chat.

   Optional: the trigger, `data-trigger` (`launcher`, the default; `chatbar`, a bar at the bottom of the page; or `chatcard`, a card with a heading and a call to action that becomes the bar once the chat has been opened and closed, and never shows the greeting), configured with `data-chatbar-text` (the bar text and card heading), `data-chatbar-card-text`, `data-chatbar-cta`, `data-chatbar-icon` (a registry icon name), `data-chatbar-size` (`md` / `sm` / `lg`), `data-chatbar-shape` (`tab` / `pill`), `data-chatbar-tone` (`surface` / `brand`), `data-chatbar-align` (`start` / `center`), `data-chatbar-fill` (`solid` / `gradient`), `data-chatbar-flat`, `data-chatbar-hide-on-open`, `data-chatbar-truncate` and `data-chatbar-hover-zoom`; and the corner, `data-corner` (`end`, the default, / `start` / `top-end` / `top-start`; end and start follow the text direction).

   Optional: the launcher's look and behaviour, `data-launcher-icon` (a registry icon name; empty: the built-in chat bubble), `data-launcher-open-icon` (`close` / `chevron-down`), `data-launcher-size` (`md` / `sm` / `lg`), `data-launcher-shape` (`circle` / `rounded` / `square`), `data-launcher-ring` (`none` / `always` / `hover`, an outline in `color.brand.ring`), `data-launcher-hide-on-open` (hidden while the chat is open; the panel's close button and Escape close it), `data-launcher-hover-dots`, `data-launcher-flat` (no shadow) and `data-launcher-attention` (`none` / `pulse` / `bounce` / `float` / `wiggle`, three times after load, never under reduced motion). Its colours, shadow and timing are the design system's tokens.

   Optional: a greeting above the launcher, `data-greet="We are online and happy to help."` (at most 200 characters) and/or `data-greet-heading` (at most 120), with `data-greet-delay` (seconds after load, 0 to 60, default 2), `data-greet-icon` (a registry icon name), `data-greet-image` (an absolute https URL, shown instead of the icon), `data-greet-media-size` (`md` / `sm` / `lg`), `data-greet-media-align` and `data-greet-text-align` (`start` / `center` / `end`), `data-greet-media-motion` (`none` / `pulse` / `bounce` / `float` / `wiggle`), `data-greet-dismiss-placement` (`inside` / `outside`), and a first-message field: `data-greet-input`, `data-greet-input-layout` (`joined` / `separated`), `data-greet-input-placement` (`inside` / `below`), `data-greet-input-delay` (seconds) and `data-greet-placeholder` (at most 80 characters): the attributes of `ds-greet-window`. Invalid values stop the widget with a console error, like the hint's; an unknown icon name only logs one and shows `sparkles`. The greeting retires when the visitor opens the chat, dismisses it or sends a message; a message typed in it opens the chat and is sent once the visitor's session is authenticated.

   Optional: the chat window's copy and features (absent or empty: the built-in defaults). Names: `data-brand` (the header and the panel; the launcher becomes "Chat with …") and `data-agent-name` (at most 60 characters each), `data-presence` (`none` / `online` / `away` / `busy` / `offline`). Features, each `true` or `false` (default `true`): `data-expandable`, `data-transcript`, `data-end-chat`, `data-welcome` (`false`: opening goes straight to the conversation), `data-attachments`, `data-emoji`. End chat copy: `data-end-chat-message` (200), `data-end-chat-confirm-label` and `data-end-chat-cancel-label` (40). Welcome card: `data-welcome-heading` (120; default "Hi <first name> 👋"), `data-welcome-description` (200), `data-welcome-start-heading`, `data-welcome-reply-time` (80), `data-welcome-start-label` (60), `data-welcome-layout` (`card` / `plain` / `boxed`), `data-welcome-fill` (`gradient` / `solid`), `data-welcome-colors` (`system` / `custom`) with `data-welcome-top`, `-bottom`, `-top-dark`, `-bottom-dark` (`#rrggbb`, checked for contrast when saved), `data-welcome-align` (`start` / `center`), `data-welcome-heading-size` (`md` / `sm` / `lg`), `data-welcome-icon` and `data-welcome-start-icon` (registry icon names). Conversation: `data-consent` (a dismissible note, 200), `data-placeholder` (80), `data-send-icon` (`send` / `arrow-up`), `data-max-length` (the composer's limit, 0 to 2000, 0: none), `data-welcome-clamp` (the welcome heading at most three lines, the description two), `data-window-flat` (no shadow on the chat window's frame and the welcome card), `data-powered-by` (a "Powered by" footer, 60) and `data-powered-by-link` (an absolute https URL). The loader passes them to the panel in its URL, where they are checked again; invalid values stop the widget with a console error.

   The **Customisation** page ("Chat widget Customisation", `/studio/customisation`, beside the Studio in the dashboard's navigation) sets all of these without writing attributes by hand: the old customisation form's layout (Appearance, Layout, Messages, Features, Forms, Code Snippet, Quick Share, Notifications), with every old control in its old place, and a live preview of the widget docked on a sample page in the tenant's brand, which can be used as a visitor would (open it, start a conversation, send a message, try the greeting's field), checked by the loader's own rules. Only settings are on the page: looks the design system's tokens control are edited in the Studio, and what needs the chat backend or is not carried over is left out. Saving puts the attributes in the snippet, on that tab and in the Embed card; give the tenant the updated snippet after every change (the settings reach the widget only through it). **Reset to defaults** clears them and keeps the origins and secrets.

   And the contract for their page: define `window.dsChat.getToken()` calling **their own backend**, which sends `Authorization: Bearer <secret>` to `POST /api/embed/token` and returns the short-lived token. Tokens are single use.

Gate: the panel's `frame-ancestors` lists exactly the allowed origins (checks below).

## Phase 6: Verify and hand over

Run the checks; checks 1 to 5 are automated for the GitHub inputs by `apps/dashboard/test/github-onboarding.test.ts` and `apps/dashboard/e2e/github-onboarding.spec.ts`. Checks 6 to 8 are manual (the catalogue, the lab and the gallery have their own tests: see platform-catalog.md).

| # | Check | How |
|---|---|---|
| 1 | Inputs compile with zero errors and warnings, nothing unmapped, every contrast pair passes | Studio `gate-status`, or the unit test |
| 2 | The published tokens are the intended ones | `curl -s http://127.0.0.1:3000/ds/<id>/current.json`, then `.../ds/<id>/<version>/tokens.css` contains `[data-ds-system="<id>"]` |
| 3 | The host renders the tenant | `curl -s -H "Host: <id>.localhost:3000" http://127.0.0.1:3000/` contains `data-ds-system="<id>"` and `/ds/<id>/<version>/tokens.css` |
| 4 | Dark renders the dark tokens | the same request with `Cookie: ds-mode=dark` contains `data-ds-mode="dark"` |
| 5 | The panel is framed only by allowed origins | `curl.exe -s -D - -o NUL "http://127.0.0.1:3000/embed/v1/panel.html?system=<id>"` shows `frame-ancestors <origin>` and `Cache-Control: private, no-store` |
| 6 | The widget works on the tenant's page | Launcher visible, panel opens, signed-in state shown |
| 7 | The tenant is visible across the platform | Run `pnpm dashboard`. `http://localhost:3000/tenant-ds/themes` lists the tenant in light and dark; after a browser refresh it is in the lab's **Tenant** picker (`:5173`) and in the **Tenant** menu of both Storybooks (`:6006`, `:6007`). Details: [platform-catalog.md](../integration/platform-catalog.md) |
| 8 | No regression | `pnpm test` and `pnpm dashboard:e2e` |

**Hand-over record** (put it in the tenant's folder under `docs/onboarding/<tenant>/`): version published, date, who ran it, the sign-off list and its status, allowed origins, key id (never the secret), and the commit of the inputs.

## Adding a theme variant (optional, after phase 4)

On the tenant's own Studio (`http://<id>.localhost:3000/studio`):

1. Use **New design system**: a lowercase name (letters, digits, single dashes, for example `high-contrast`) and a label. The Studio creates a draft `<id>--high-contrast` from the Default template and switches to it; the **system selector** (`system-option-<id>`) now shows because the tenant has more than one system. Nothing is published yet.
2. Build the variant like phase 3 (brand basics, DTCG or shadcn import, mapping, contrast fixes). Each system has its own draft, versions and pins; the default system is untouched. For a Material Theme Builder export, run the converter on another scheme pair of the same zip (for example `--light light-high-contrast --dark dark-high-contrast` for `google--high-contrast`) and import those two files; see [`google/README.md`](google/README.md).
3. Publish it (`1.0.0` of that system). Then the tenant's pages offer a system picker in Settings (`system-option-<id>`, a `ds-system` cookie limited to the tenant's own systems); the lab header and Settings show a **Theme** selector (`theme-option-<id>`) and the Storybook toolbar a **Theme** menu, after a browser refresh; the catalogue and the admin gallery list the variant.
4. For the embed, `data-system="<id>--high-contrast"` works with the same origins and keys as the default system.

Gate: the variant's own Studio page shows `The draft passes the publish gate.`, and `/ds/<id>--high-contrast/current.json` answers after publish.

## Known limits (be honest with the tenant)

- **Production**: the Studio has no admin authentication yet and **refuses to start in production** (`STUDIO_ENABLED=1` is rejected). In production, tenant data must be prepared in a trusted environment.
- **Single instance**: embed sessions, the replay guard and rate limits are in process memory.
- **Variants are supported.** A tenant's default design system has the tenant's id (the embed's `data-system` default). Extra themes (for example high contrast or dimmed) are separate design systems `<tenant>--<variant>`, added after the first publish; see "Adding a theme variant" below. Light and dark are modes of each system, not variants. The platform caps a tenant at 20 systems.
- **The lab and both Storybooks** show Studio tenants (see [platform-catalog.md](../integration/platform-catalog.md)) when a catalogue token is configured, after a browser refresh. The **embed fixture** only knows its own fixture tenants.
- **Importers that do not exist**: Tokens Studio legacy JSON, Figma variables via the Figma API.
- **Recompiles**: after a canonical minor, run `pnpm studio:recompile` to rebuild every tenant.

## Checklist for a new tenant

- [ ] Phase 0 inputs complete, format accepted
- [ ] Canonical files committed; sign-off list sent
- [ ] Tenant registered on the admin host
- [ ] Draft imported on the tenant host; no errors; gate passes
- [ ] Published `1.0.0`; `systemId` = tenant id
- [ ] Origins allowed; secret issued and stored only by the tenant
- [ ] Phase 6 checks green; hand-over record written
- [ ] Every phase logged in `progress/registry.jsonl`
- [ ] Variants, if any: each published and checked (phase 6 checks 2 to 4 with the variant's id)
