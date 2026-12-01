# S-09: Chrome Web Store pre-review

## Question

Will the store let through an extension that works on any site and forwards page content the user approved to a cloud
agent?

## Method

Submit an unlisted Chrome build: a side panel, host permissions that are only optional (no `<all_urls>` when
installing), a disclosure page, a limited-use statement and a working demo wired to a staging endpoint. Rounds and days are counted from the first
build that has the working demo. A rejection is recorded with its reasons verbatim, permissions or disclosure are
adjusted, and the resubmission counts as the next round.

## Pass thresholds

Approval within <= 3 review rounds, each <= 21 calendar days, with 0 broad host permissions at install. A slow approval
passes. A rejection after round 3 fails and takes the unlisted-plus-managed-install fallback.

## Runner command

None. This is a calendar wait on a store account. Record the dates and reviewer messages in the run's `notes`; every
predicate is `UNDECIDED` until the store answers. A run uses the generic result envelope.

Run output: `$RUN/evidence/spikes/S-09/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.
