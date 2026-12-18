# platform-studio

The Design System Studio of the platform, ported from MVPDS. Tenants author a design system here (templates, a seed wizard, DTCG and shadcn import, mapping, contrast fixes, publish, rollback, fonts), customise their chat widget, and get the embed snippet. The same dashboard serves the embed loader and panel, the embed auth API (origin-bound, short-lived tokens) and the tenant catalogue.

Windows PowerShell, Node 22.18 or later, pnpm 10.16. `design-tokens` and `lit-components` are installed from GitHub Packages: add the `@brewflocktechnologies-ui` registry and a read token to your user-level `~/.npmrc` first (never to the repository).

```powershell
pnpm install
pnpm dashboard           # dashboard + Studio on http://localhost:3000/dashboard
pnpm test                # unit tests of every package
pnpm typecheck           # runs the builds too, including next build
pnpm dashboard:e2e       # Playwright suite (production build on :3100)
```

Tenants are chosen by host: `http://<tenant>.localhost:3000`. The header's tenant dropdown switches between the registered ones.

| Where | What |
|---|---|
| `apps/dashboard` | Next 16: tenants from the Host header, the Studio (`/dashboard`), chat widget customisation (`/dashboard/chat-widget`), embed platform, tenant catalogue |
| `packages/react` | `@ds/react`: the dashboard's UI components and Tailwind theme (also a shadcn registry) |
| `packages/embed`, `packages/embed-auth` | chat loader, launcher and panel; server-side embed auth |
| `packages/engine` | `@ds/engine`: React and Next helpers for the token runtime |
| `@brewflocktechnologies-ui/design-tokens` | tokens, Default system, compiler, converters, store, runtime (repo `platform-designtokens`) |
| `@brewflocktechnologies-ui/lit-components` | Lit chat components for the previews (repo `platform-litcomponents`) |

Not part of this repository (they stayed in MVPDS): the lab, the Storybooks, the embed fixture pages and the conformance suite. More: [CLAUDE.md](CLAUDE.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md) (a historical record), [localrunandverify.md](localrunandverify.md), [docs/](docs).
