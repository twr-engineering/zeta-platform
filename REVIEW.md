# Review instructions

The worst failures here are private seller, owner or commission details reaching the public, a wrong price or total, and lost or overwritten records. Always mark these Important.

- Back every finding with a file and a line.
- For a Comps screen change, check that the pull request shows a comparison with the prototype version named in the issue. If it is missing, say so.
- For a bug fix, check that a test fails without the fix.
- If a bug is part of a pattern, list every place it occurs.
- Treat a test that was loosened or removed to make a change pass as Important.
- While the repo is public, flag any real name, phone number, address, price or commission, and any pasted PRD text.
- If no test results are shown, from GitHub or pasted in, say so and mark it Important.
- Skip lockfiles, generated files and anything a passed check already covers.
- Report five style notes at most. On a second review, look only at what changed since the first.
