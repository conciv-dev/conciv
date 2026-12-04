# Spike protocol decisions: the target is gone

Decision plan for PR #1308 (`docs/spike-protocol-decisions`, opened by the-machine-whisperer from a claude.ai/code cloud session). Recommendation: **close #1308. Nothing to rebuild.**

## What it does

It edits three docs under `apps/spike-rig/`:

- `spikes/S-01/protocol/README.md`: model pins are full model ids, never aliases.
- `spikes/S-01/protocol/exclusions.md`: new section 3a, "Rebase re-runs": no re-run, at most one restart, and only for an infrastructure fault.
- `src/s02/README.md`: a "Ratified decisions" section covering:
  - flicker scope: 18 of 20 Sites must pass;
  - the main-thread predicate: p95 extension script time ≤ 16 ms, and median paired whole-load difference ≤ 16 ms;
  - the 60 fps DOM-state frame witness, where low cadence reads `UNDECIDED`.

## Why there is nothing to rebuild

- `apps/spike-rig` no longer exists on main. #1309 reverted all 15 spike-rig PRs the-machine-whisperer merged on 2026-11-30 and 2026-12-01, and `git cat-file -e origin/main:apps/spike-rig/src/s02/README.md` fails. #1308's branch is based before that revert, so merging it would bring back three orphan files of a reverted app.
- The PR body says the decisions were "ratified". The user has not ratified anything in this conversation, so the decisions carry no authority here.

## If the spikes come back

The spike rig is only rebuilt on the user's call, from a spec the orchestrator writes. Then:

- The five decisions in this PR are candidate entries for that spec's "decisions" section, each needing the user's yes:
  - model pins are full model ids, never aliases;
  - a Rebase gets no re-run and at most one restart;
  - the flicker scope: 18 of 20 Sites pass, with CSS-only overlays counted;
  - the main-thread predicate: both 16 ms limits;
  - the 60 fps DOM-state frame witness, with low cadence reading `UNDECIDED`.
- They go into the rebuilt rig's own docs, not into this branch.

## Open questions for the user

- Close #1308 (recommended)?
- Should the-machine-whisperer keep any access to the repo (it has `read` now)?
