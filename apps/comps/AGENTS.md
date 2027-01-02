<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Zeta Comps: how to work here

- Read `docs/change-log.md` before starting an issue. It is the process Jong and Julius agreed for bugs and changes.
- The approved prototype is the source of truth for how the app looks and behaves, because Jong tries and approves each change there first. It is the Claude artifact "Zeta Comps with Listings", and each issue names the version to match. If you cannot open it, say so in the pull request instead of guessing.
- The PRD is kept out of git while the repo is public. If an issue points to a PRD section you cannot read, ask for that section.
- `docs/PRODUCT.md`, `docs/DESIGN.md` and `docs/SECURITY.md` in this folder say what must stay true and why. Read the one that fits the change.
- Every bug fix adds or updates a test that fails without the fix, so the bug cannot quietly return. If an existing test looks wrong, say so instead of changing it to pass.
- Keep to what the issue asks. List anything else you notice in the pull request.
- Migrations live in `packages/cms-config/src/migrations`. Add a new one instead of editing one that is already on `main`, because a database that has run it will not run it again.
- Migrations reach the shared database before the merge, because merging to `main` deploys within minutes. Say in the pull request when there is a migration, and wait for Julius to confirm it has been applied.

## Before you call it done

1. From the repo root, run `pnpm comps typecheck`, `pnpm comps lint`, `pnpm comps test`, `pnpm comps test:db` and `pnpm comps test:e2e` (build first, see `playwright.config.ts`). The database and browser tests reset their data, so check that `DATABASE_URI` points to a local throwaway database first. `test:db` also needs S3-compatible file storage: run a local store such as SeaweedFS (`.github/actions/file-storage` shows how), set the `STORAGE_S3_*` variables listed in `src/lib/storage.ts` to it, then run `pnpm comps storage:setup` once to make the buckets. Never point these at the live database or storage. Paste the results in the pull request. Do not assume GitHub ran them: count a GitHub check only if you can see it passed on this pull request.
2. If a screen changed, run the app and compare it with the prototype version named in the issue, at 1440 and 390 px wide, in light and dark. Check the wording, the layout, the empty and error states, and that no button is covered.
3. Put the screenshots of both in the pull request (test data only), and list every difference you left and why.
4. Say what you could not check.
