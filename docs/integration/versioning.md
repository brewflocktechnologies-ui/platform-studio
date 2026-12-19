# Versioning policy

Proposal 001 §3.5 and §2.1, plus the canonical-versioning ADR in `DECISIONS.md`. Five things carry versions, and each follows its own contract.

| What | Version lives in | Contract it follows |
|---|---|---|
| `@ds/react`, `@brewflocktechnologies-ui/lit-components` (npm) and the shadcn registry items | `package.json` `version` | Component contract: props, attributes, events, slots, parts |
| Embed (`/embed/v1/loader.js`, `<ds-chat-widget-v1>`) | URL path and tag name (`v1`) | Snippet, `data-*` config, host API (`window.dsChat`), postMessage protocol |
| Loader ⇄ panel protocol | `version` in every message (`PROTOCOL_VERSION`, now 1) | Message schemas in `packages/embed/src/protocol.ts` |
| Canonical token contract | `canonicalVersion` in `canonical.ts` of the @brewflocktechnologies-ui/design-tokens package (now 1.3.0) | Token names, types and derive rules |
| A tenant's design system | `/ds/<id>/<version>/` and `current.json` | Its compiled `tokens.css` / `tokens.json` / `manifest.json` |

## Component libraries: semver tied to the component contract

`@ds/react` and `@brewflocktechnologies-ui/lit-components` are meant to follow one component contract (held by the conformance suite, which is not in this repository), so release them together.

**Major** (breaking for a consumer):
- removing or renaming a component, prop, attribute, event, slot or CSS part, or changing its type or default in a way existing code notices;
- changing an event's `detail` shape;
- raising a peer dependency's major (React 20, Lit 4, Tailwind 5);
- requiring a new canonical **major**;
- removing a browser from the support floor (§10.1).

**Minor** (additive):
- a new component, or a new optional prop / attribute / variant / slot / event;
- consuming a token added in a canonical **minor**. Canonical minors are derivable and every published tenant is recompiled, so the release notes name the minimum `canonicalVersion`, and the release ships after the platform has recompiled.

**Patch:** bug, accessibility and visual fixes inside the contract (the computed values AT-13 compares may change only to match the contract).

Before 1.0.0 (now `0.1.0`), semver's 0.x rule applies: a breaking change bumps the minor. The first published version is 1.0.0.

**Tag names are not versioned in the libraries.** `@brewflocktechnologies-ui/lit-components` registers `ds-button`, `ds-card` and so on (`@brewflocktechnologies-ui/lit-components/define`), and two versions of it on one page are an app's dependency problem, as with any npm package. Composite components keep their internals in scoped registries, so internal tags are never public API.

## Embed: major in the URL and the tag

Embeds run on pages we don't control, next to other versions of themselves, so the major is part of every public name:
- the loader URL: `/embed/v1/loader.js` (short TTL; minors and patches roll out by replacing it);
- the one global tag: `ds-chat-widget-v1` (internals are scoped);
- the hashed chunks: `/embed/v1/assets/*-<hash>.js` (immutable).

**Snippets already out there keep working:**
- An unknown `data-*` attribute is ignored.
- A missing attribute is its default.
- The loader reads an invalid value as its default, with one `console.warn` naming it (`readEmbedConfigLeniently`). One bad attribute never takes a site's chat offline.
- Only an invalid `data-system` stops it.
- The Studio stays strict: it refuses an invalid value on save (`readWidget`). A stored value a newer release refuses is dropped alone, at its default, and named on the Customisation page (`readStoredWidget`).
- **Within v1 a reader is never narrowed:** no value it accepted becomes invalid. Two of its v1 readings follow from that and stay:
  - an empty flag attribute is on (`data-expandable=""`, as an HTML boolean attribute); only `false` turns a flag off;
  - a whole number is read with `Number`, so `data-max-length="0x10"` is 16.
- A reader may be widened. The custom welcome colours (`data-welcome-top` and the like) are checked only while `data-welcome-colors="custom"`: otherwise an invalid one is unused and ignored.
- The Studio may be stricter than the loader, on save only: an image or link address there is https (http on localhost only where local origins are allowed, in development) and at most 2048 characters. The loader still reads `http://localhost` and any length, so snippets out there keep working.

A breaking change to the snippet, the `data-*` attributes, `window.dsChat`, or the protocol ships as `v2`: `/embed/v2/loader.js` and `<ds-chat-widget-v2>`. **v1 stays served** until its hosts have moved; both can run on one page. The panel only accepts messages whose `protocol` is `ds-chat` and whose `version` is its own, so a v1 panel ignores a v2 loader. New optional fields keep the same `PROTOCOL_VERSION`; anything a v1 peer would misread needs a new protocol version.

## `canonicalVersion`

- **Minor versions only add tokens**, and every token added after 1.0.0 must be derivable (`deriveRules` in `derive.ts` of the @brewflocktechnologies-ui/design-tokens package); root tokens fall back to the `extends` base. A test enforces this.
- A canonical minor **recompiles every published tenant into a new patch version** of its design system, then moves `current.json`. No tenant breaks, and no tenant has to act.
- **Deprecations are aliases**, kept for one major.
- A **major** (a removal or rename past its alias window) is opt-in per tenant: their design system is recompiled against it only when they choose.
- Each design system's `manifest.json` records the `canonicalVersion` it was compiled against.

## Design-system versions

- Strict semver ids, **immutable** once published: `/ds/<id>/<version>/*` is served `max-age=31536000, immutable`.
- `/ds/<id>/current.json` points at the published version (60 s, `stale-while-revalidate`). **Publishing and rollback move the pointer**; nothing is overwritten.
- Automatic recompiles (canonical minors) publish **patch** versions. A tenant's own edits in the Studio publish whatever bump the Studio applies (Phase 4).

## Releasing the npm packages

Both packages are publish-ready but private:
- `"private": true` blocks `npm publish`. **Deleting that line is the one-line flip** (choose the licence at the same time; it is `UNLICENSED` now).
- `pnpm publish` / `pnpm pack` apply `publishConfig.exports`, which point at `dist/` (`types` + `import`). In the workspace, `exports` keep pointing at TypeScript source, so dev, tests and Storybook need no build.
- `pnpm pack:check` builds and packs both packages, checks the tarballs (only `package.json` + `dist/`, exports on `dist/`, no `workspace:` ranges), installs them into a scratch app outside the repo, imports them in Node and type-checks a consumer under `nodenext` and `bundler` resolution.
- `@brewflocktechnologies-ui/lit-components` ships `dist/custom-elements.json` (`customElements` field) for IDEs and Storybook. `lit` is a peer dependency and the build is unbundled (one module per source file), so apps dedupe Lit. Only `define` has side effects (`sideEffects`).
