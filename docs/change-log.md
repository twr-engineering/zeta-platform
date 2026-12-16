# Bugs and change requests

All bugs and change requests for the client apps are logged as GitHub issues in this repo, so the issue, the fix and the release stay linked.

## How it works

1. **Log it.** Open a new issue with the **Comps bug** or **Comps change request** form. The issue number is its ID (#67 and so on). Add a `screen:` label and a severity label (`blocker`, `major`, `minor`).
2. **Pick it up.** The developer assigns the issue to themselves and adds `in progress`.
3. **Fix it.** The pull request names the issue with `Refs #N` in its description, not `Fixes #N`, so merging does not close the issue before it has been checked.
4. **Ship it.** When the fix is live on staging or production, the developer swaps `in progress` for `ready to check` and comments with where to see it.
5. **Check it.** Jong checks it. If it works he closes the issue. If not, he comments what is still wrong, and the developer removes `ready to check` and adds `in progress` again.

A closed issue means checked and done. Use the existing `duplicate` and `wontfix` labels when closing an issue for those reasons.

## Finding things

- Open Comps work: issues with `app: comps`, state open
- Waiting for Jong: label `ready to check`
- Everything changed on one screen: label `screen: …`, state all

## While the repo is public

Use test data only in issue text and screenshots: no real seller or buyer names, phone numbers, emails, addresses or prices. Don't paste PRD text; give the part and section instead (for example "07 §5, MAP-015").

## Who raised it

Claude is connected to GitHub through a login Jong and Julius share for now, so anything filed through Claude shows as opened by Illamapalooza. Those issues start with "Raised by Jong, filed through Claude." Treat that line as the reporter.

## For coding agents

When working on an issue, read the whole issue and its comments first. Put `Refs #N` in the pull request description. If the issue changes a PRD requirement, the issue text is the newer rule.
