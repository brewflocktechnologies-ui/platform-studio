# platform-studio

The Design System Studio of the platform, ported from MVPDS (`apps/dashboard` and the packages it uses). Tenants author a design system here (templates, a seed wizard, DTCG and shadcn import, mapping, contrast fixes, publish, rollback, fonts), customise their chat widget, and get the embed snippet; the dashboard also serves the embed loader, the embed auth API (origin-bound, short-lived tokens) and the tenant catalogue.

Windows PowerShell, Node 22 or later, pnpm 10.16:

```powershell
pnpm install
pnpm test                # unit and browser-mode tests of every package
pnpm typecheck           # runs the builds too, including next build
pnpm platform            # tokens, embed, dashboard prep, then dashboard :3000 and the Lit Storybook :6007
pnpm smoke               # HTTP checks against a running pnpm platform
pnpm dashboard           # dashboard + Studio only, http://localhost:3000/studio
pnpm dashboard:e2e       # Playwright suite (production build on :3100)
pnpm clean:slate         # stop every server started from this repository
```

| Where | What |
|---|---|
| `apps/dashboard` | Next 16: tenants from the Host header, the Studio (`/studio`), embed platform, tenant catalogue |
| `packages/tokens`, `token-compiler`, `engine` | canonical tokens, bring-your-own design system compiler, theming engine |
| `packages/lit`, `react` | the two component runtimes |
| `packages/embed`, `embed-auth`, `platform-client` | chat embed, its auth API, the catalogue client |

Not ported from MVPDS: `apps/lab`, `apps/storybook` (React), `apps/embed-fixture` and `packages/conformance`. Details and rules: [CLAUDE.md](CLAUDE.md), [ARCHITECTURE.md](ARCHITECTURE.md). The spec documents (`BUILD-MVP.md`, `ACCEPTANCE-TESTS.md`, `DECISIONS.md`, `ROADMAP.md`) are historical and still mention the apps above.
