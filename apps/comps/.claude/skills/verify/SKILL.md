---
name: verify
description: Check a Zeta Comps change in the running app against the approved prototype, at laptop and phone sizes, before calling it done. Use after any change to apps/comps, and when asked whether an issue is really fixed.
---

# Verify a Comps change

Done means you watched the change work in the running app, it matches the prototype version the issue names, and the pull request shows the evidence. Passing tests alone is not enough.

Everything here runs on a throwaway local database with made-up data. Never point it at the live database, the live storage or listings.zetagroup.ph.

## 1. Start the app

```sh
bash apps/comps/.claude/skills/verify/start.sh
```

It needs PostgreSQL on this machine, port 5432. It makes its own database (`zeta_verify`), adds the test users and sample deals, builds the app and serves it on http://localhost:3913. Run it again after every code change. Photos and documents need file storage too: see `.github/actions/file-storage`, and set the `STORAGE_S3_*` variables before you start.

Sign in with the admin in `tests/e2e/users.ts`.

## 2. Get the prototype

It is the private Claude artifact "Zeta Comps with Listings". Find it with the artifact tools (`list_artifacts`), then save it with `read_file` and `paths: ["index.html"]`: that writes the page to a file instead of printing it. Copy it to `/tmp/zeta-prototype.html`. Opened on its own it shows sample data, which is what you want.

- Check its version: search the saved file for the newest entry of the **What changed** list. If it is newer than the version in the issue, say which newer entries touch your screen.
- **Never commit the prototype, or paste its code.** This repo is public.
- If you cannot open it, say so in the pull request and stop at step 4. Do not guess, and do not use an older copy without saying so.

## 3. Compare

```sh
cd apps/comps
node .claude/skills/verify/compare.mjs deals --proto /tmp/zeta-prototype.html
```

Set `PW_CHROMIUM` to an installed Chromium if Playwright cannot download its own.

Screens: `listings`, `add-listing`, `deals`, `add-deal`, `market-rates`, `cma`, `settings`. It makes one picture per size (1440 and 390 px wide) and theme, the prototype on the left and the app on the right, and warns about sideways scroll and page errors.

Most changes need a click or two first. Put the steps in a file outside the repo and pass `--steps`:

```js
// The same state on both sides. Each gets a Playwright page.
export const proto = async (page) => { await page.locator('.drow').first().click() }
export const app = async (page) => { await page.locator('.drow').first().click() }
```

The sample view hides the closed deal form behind "Saving is not available". To see it, end the prototype's steps with:

```js
await page.evaluate(() => { document.getElementById('addBlocked').hidden = true; document.getElementById('addForm').hidden = false })
```

**Open every picture and look at it.** Compare the wording, order, spacing, colours, icons, what is hidden or locked, and that no button is covered. The sample data differs between the two, so names, prices and counts will too. That is not a finding. Neither are these:

- the prototype's yellow sample data note, and its missing Add button and account menu (the sample view is read only)
- the app's plain map background, and no Satellite tile without a map key

## 4. Try to break it

Go through the issue's "Done when" line by line in the running app, then try what a user would do next:

- empty, very long and wrong values, and saving twice
- Escape, Back, reload, and leaving with unsaved typing
- keyboard only, and the phone size
- a slow or failed request
- the screens that share the component or style you changed

For a rule the server enforces, call the API directly as well. A locked box on screen proves nothing about the server.

## 5. Report

In the pull request: the prototype version you compared with, the pictures (sample data only), each "Done when" line with what you saw, every difference left and why, and what you could not check. If something failed, say so plainly.

Stop the app afterwards: `bash apps/comps/.claude/skills/verify/start.sh stop`.
