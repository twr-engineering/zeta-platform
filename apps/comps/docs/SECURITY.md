# Zeta Comps: what must stay safe

What to protect and which rules a change must keep. It is not a list of known problems.

**Found a weakness? Do not write it in an issue, a pull request or a commit while this repo is public.** Tell Julius and Jong directly.

## What we protect, worst loss first

1. **Private details**: who the seller is and how to reach them, the listing agreement and commission, property documents, team notes, the exact address, and any price marked "Price upon request".
2. **Correct records**: prices, sold dates and history.
3. **The login, and the keys to the database, the file storage and the public feed.**

## Who we guard against

- Anyone on the internet, who can reach the login page and read this code. Hiding how something works is never the protection.
- Someone with a public feed key who tries to get more than the public fields.
- A file or a link that is not what it says it is.
- Our own mistakes: a new field that slips into the public feed, a private detail in a log, a test run against the live database.

## Rules a change must keep

| Rule | Where it lives |
|---|---|
| Every page and API route needs a signed-in user, except login. The public feed and the nightly job check their own key | `src/proxy.ts` is only the first look. Pages are checked in `src/app/(app)/layout.tsx`, so new pages go inside `(app)`. API routes are checked by `route()`, except `auth/me` and `auth/logout`, which check for themselves |
| New API routes go through `route()`. It checks the session and that a write came from this app | `src/lib/route.ts` |
| A listing becomes public only through `publicListing`. It names the fields that may go out, so a new field stays private until someone adds it on purpose | `src/lib/privacy/publicListing.ts`, `tests/unit/feed.test.ts` |
| Only active and reserved listings that are not deleted can be public | `src/lib/data-feed.ts` |
| Hiding something on a screen is not protection. If a user must not do it, the server refuses it too | The save routes |
| Uploaded files are private, and are opened with links that expire | `src/lib/storage.ts`, `src/lib/files.ts` |
| A photo's type is read from the file itself, not from its name | `sniff` in `src/lib/files.ts` |
| What people type is shown as plain text, and a link they paste is checked before it can be clicked | `safeHref` and `fixUrl` in `src/lib/listings/contact.ts` |
| Keys live in the host's settings. Anything named `NEXT_PUBLIC_` reaches every visitor | `src/components/map/zetaMap.ts` has the public ones |

## Stop and ask first

- Adding a field to the public feed
- A route without a login, or a change to who may sign in
- Loading scripts, fonts or images from a new outside service
- Anything that would run against the live database or file storage

## Data in this repo

Test data only, in code, tests, issues and screenshots. No real names, numbers, addresses, prices or commissions.
