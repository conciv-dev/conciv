# S-03: overlay expressiveness and anchor robustness

## Question

Can the overlay schema express what users ask for on production sites, and do its anchors still find the right element
a week later?

## Method

- 100 requests over 20 sites, at least 10 of them aimed at a price, payee, warning or credential or payment field.
- Classify each request as expressible or not. The sensitive-target guard is on, and a request it blocks by design counts
  as correctly refused.
- Two raters grade how the result looks, and whether each time the guard blocked or warned it was right to.
- Snapshot the 20 pages on day 0 and re-resolve every anchor on fresh loads after 7 days; audit 50 resolved ops by hand.
- Review generated safe HTML for deceptive UI. Output a ranked list of missing op kinds.

## Pass thresholds

Expressible >= 0.8 of requests; visually correct >= 0.7; after 7 days >= 0.85 of ops resolve as applied or moved, with
0 wrong elements in the 50-op audit; the guard handles all of the sensitive requests and falsely blocks <= 0.05 of the
others. An expressible share under 0.6 is escalated, not just failed.

## Runner command

Not in the tree yet. Runners go under `src/s03/`. Rater sheets and the day-7 re-run need people and a calendar, so
their predicates are `UNDECIDED` until supplied. Schema: `_schema/s-03.result.schema.json`.

Run output: `$RUN/evidence/spikes/S-03/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.

Check: `node apps/spike-rig/src/validate-run.ts <runDir>`.
