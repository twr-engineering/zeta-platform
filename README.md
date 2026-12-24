# zeta-platform

Monorepo for Zeta Group / TWR client apps. Payload CMS is the shared backend; client apps sit beside it.

| Path | What | Origin |
|---|---|---|
| `apps/cms` | Payload CMS 3 + Next.js 16. Admin, REST/GraphQL, jobs, and (for now) the zetagroup.ph site | `twr-engineering/zeta-payload` (history kept) |
| `apps/commission` | ZETA GCI + Collections. Next.js 15 + Supabase | `Illamapalooza/nurture-your-commission` (history kept) |
| `apps/comps` | Zeta Comps: listings, closed deals, market rates and CMA, live at listings.zetagroup.ph. Next.js 16 on the Payload backend | Started in this repo |
| `packages/*` | Shared packages, extracted in Phase 3 | — |

The client-app PRD template is in [`docs/platform/client-apps/`](docs/platform/client-apps/). The platform Architecture and PRD, and the portal PRD (`apps/cms/docs/PRD.md`), are kept out of git on purpose; ask Julius for copies.

## Commands

```sh
pnpm install            # all apps, one shared lockfile at the root
pnpm cms dev            # runs `dev` in apps/cms
pnpm commission dev     # runs `dev` in apps/commission
pnpm comps dev          # runs `dev` in apps/comps, on http://localhost:3002
pnpm comps typecheck    # Comps checks that need no database: also `lint` and `test`
```

Comps also has database and browser tests (`pnpm comps test:db`, `pnpm comps test:e2e`). They reset their data, so never point them at the live database or storage. Read the setup in [`apps/comps/AGENTS.md`](apps/comps/AGENTS.md) first.

The Comps database migrations are not in `apps/comps`. They live in `packages/cms-config/src/migrations` and run from `apps/cms`.

Each app's own README / CLAUDE.md still governs that app. The Parity Doctrine (`apps/cms`) and the money-engine rules (`apps/commission`) apply unchanged. Comps follows [`apps/comps/AGENTS.md`](apps/comps/AGENTS.md) and the change process in [`docs/change-log.md`](docs/change-log.md): the approved prototype comes first, then the PRD, then the live app.
