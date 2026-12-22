# Bugs and change requests

All bugs and change requests for the client apps are logged as GitHub issues in this repo, so the issue, the fix and the release stay linked.

## The rule

The prototype is the source of truth (agreed by Jong and Julius, 16 Dec 2026). Every change is made in the prototype first, approved by Jong and given a version number (2.1, 2.2…), then filed here as an issue and written into the PRD. If production does not match the prototype, production has the bug. If the PRD and the prototype disagree, follow the prototype and say so in the issue. Things a prototype cannot show (database, login, security, speed, uploads, map imagery) are marked "PRD only" in the issue.

Each issue names the prototype version to match. When it is live, the release notes list the issue numbers, so it is clear which prototype version production has reached.

## How it works

Every issue labelled `app: comps`, `app: commission` or `app: cms` lands on the **Zeta Platform changes** board (org project, https://github.com/orgs/twr-engineering/projects/4) in **Todo** on its own.

1. **Log it.** Open a new issue with the **Comps bug** or **Comps change request** form. The issue number is its ID. Add a `screen:` label and a severity label (`blocker`, `major`, `minor`).
2. **Pick it up.** The developer assigns the issue to themselves and moves the card to **In Progress** (linking a pull request does this too).
3. **Fix it.** The pull request names the issue with `Refs #N` in its description, not `Fixes #N`, so merging does not close the issue before it has been checked.
4. **Ship it.** When the fix is live on staging or production, the developer compares the live screen with the prototype version named in the issue, on laptop and phone sizes. If it matches, they move the card to **Ready to check** and comment with where to see it and any difference left. For a "PRD only" issue, they check it against the issue text instead.
5. **Check it.** Jong checks it. If it works he moves it to **Done** (which closes the issue) or closes it. If not, he comments what is still wrong and moves it back to **In Progress**. Reopening an issue also moves it back.

A closed issue, or a card in Done, means checked and done. Use the existing `duplicate` and `wontfix` labels when closing an issue for those reasons. The board columns replace the `in progress` and `ready to check` labels.

## Finding things

- Open Comps work: issues with `app: comps`, state open
- Waiting for Jong: the board's Ready to check column
- Everything changed on one screen: label `screen: …`, state all

## While the repo is public

Use test data only in issue text and screenshots: no real seller or buyer names, phone numbers, emails, addresses or prices. Don't paste PRD text; give the part and section instead (for example "07 §5, MAP-015").

## Who raised it

From 16 Dec 2026, issues Jong raises through Claude are filed from his own GitHub account, so they show his name. The first two (#67 and #69) were filed through a login Jong and Julius share, so they show as opened by Illamapalooza; they start with "Raised by Jong, filed through Claude." Treat that line as the reporter.

## For coding agents

When working on an issue, read the whole issue and its comments first. Put `Refs #N` in the pull request description. If the issue changes a PRD requirement, the issue text is the newer rule. For Comps, also follow `apps/comps/AGENTS.md`. Reviewers follow `REVIEW.md`.
