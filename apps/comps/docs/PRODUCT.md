# Zeta Comps: what it is for

A short note for anyone, person or AI, who changes this app. It explains why things are the way they are. The rules themselves live in the code and its tests, and this note points to them.

This repo is public for now, so this is a summary. The PRD stays out of git, and no real data belongs here.

## The two jobs

1. **Listings.** The resale and rental properties the team is marketing, from draft to sold, leased or off the market.
2. **Comps.** Closed deals, and what they say about prices: what sold, the going rate for a place, and what a property is worth (the CMA).

They are joined: marking a resale listing sold also makes its closed deal, if a sold price is given and its city is used for comps.

## Who uses it

A small real estate team, most of them not technical. When someone gets lost, fix the screen instead of explaining it.

- Use the words already on the screens. Say "middle price", not "median".
- Missing details are reminders. They do not stop someone from saving a draft.
- When something is refused, say what to do next.

## Promises the app keeps

If a change would break one of these, stop and ask in the issue.

| Promise | Why | Where it lives |
|---|---|---|
| With under 5 closed deals, the app says there is not enough to go on and shows no figure | A number from two sales looks as sure as one from fifty | `MIN_DEALS` in `src/lib/stats.ts`. Once a row has 5, a point on its trend may rest on fewer |
| Prices are compared per sqm: by lot area for lots, by floor area for houses and condos | Otherwise a big cheap lot looks expensive | `pp` in `src/lib/data.ts` |
| Two people cannot quietly overwrite each other | An edit sends the version it started from, and an old one is refused unless the user chooses to replace it. Status actions skip the check on purpose, because they only change the status | `lockVersion` in `src/lib/data.ts`, the note at the top of `src/lib/data-actions.ts` |
| A deleted listing or deal can come back for 30 days | People delete the wrong thing | `src/lib/purge.ts` |
| A listing code is never used twice | It is printed on posts and sent to buyers | The listings migration |
| A listing's history is only added to | It is the record of who did what | `CompsListingHistory` in `packages/cms-config` |
| A sold listing and its closed deal agree | They describe one sale. Place, type, area and pin are changed on the listing, not the deal | `comps_check_deal_matches` in the listings migration, #77 |
| "Today" is the date in Manila | A device in another time zone must not stamp the wrong day | `manilaISO` in `src/lib/format.ts` |

## Not in this version

One shared account, so no roles or invitations. No pre-selling projects, no native mobile app. If an issue seems to need one of these, ask first.

## When sources disagree

The approved prototype wins, then the PRD, then what is live. An issue's text is newer than the PRD. What a prototype cannot show (database, login, security, speed, uploads) follows the issue and the PRD. See `docs/change-log.md` at the repo root. If you cannot open the prototype or the PRD, say so in the pull request instead of guessing.
