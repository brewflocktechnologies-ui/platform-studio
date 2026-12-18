# Multi-Tenant Design System Platform MVP

Master execution prompt for AI agent.

> **Amended by [proposal 001](docs/proposals/001-lit-and-shadcn-component-libraries.md)** (accepted 2026-11-20). The original MVP intent below still stands; amended lines are marked. Rationale: [DECISIONS.md](DECISIONS.md).

Goal: Build a runnable MVP proving a canonical semantic layer can render the same SaaS application using Default, Material 3 and Fluent 2 themes.

> **Update (2026-11-21):** the Material 3 and Fluent 2 themes named in this goal were later removed. The platform now builds one built-in system, Default; tenants are Studio data that extend it and may add variants (`<tenant>--<variant>`). The text below is kept as the original history; see [DECISIONS.md](DECISIONS.md).

Follow phased execution, validation, stop gates, and human verification.

Use React, TypeScript, Vite, Turbo, pnpm, DTCG, Style Dictionary, Vitest, Playwright, Storybook.

*Amended stack:*
- React 19 and Style Dictionary 5 (Phase 0a).
- Vite for the internal lab (`apps/lab`) and the embed bundles.
- Next.js 16 for the product dashboard (`apps/dashboard`).
- Tailwind v4 + shadcn/ui on Base UI for React components (`@ds/react`).
- Lit 3 web components for the chat widget and embeds (`@ds/lit`, `@ds/embed`).
- Storybook lives in `apps/storybook`.

MVP Components:
- Button
- Input
- Card

Requirements:
- ~~One component implementation~~ *Amended:* one implementation per component **per runtime** (one React, one Lit), held to one contract by parity tests
- Runtime theme switching (*amended:* a theme × tenant choice selects one compiled design system via `data-ds-system`)
- Runtime tenant switching
- Token inspector
- Dashboard and Settings pages
- No hardcoded colors
