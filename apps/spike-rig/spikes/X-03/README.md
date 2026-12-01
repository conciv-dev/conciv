# X-03: reconciler fold quality

## Question

When a model reads a prompt together with what it produced, does it write a spec amendment that people accept and that
replays to the same spec every time? Stage A measures the separate post-hoc call on recorded history. Stage B measures in-turn amendments on live use.

## Method

- At least 200 recorded prompt events, exported with owner consent. A model call proposes an amendment, its attribution
  and a keep-or-supersede call for each one; diffs are rebuilt from file-edit tool calls and git history.
- 2 blind raters score each amendment 1 to 5 on correct, minimal and attributable.
- Each session is replayed twice and the two specs compared semantically; 0.2 of sessions are checked by hand.
- Cohen's kappa between the raters.

## Pass thresholds

> = 0.8 of amendments rated 4 or more by both raters; >= 0.9 of sessions replay-equal; kappa >= 0.6. The same numbers
> apply to stage A and stage B. Without consent, raters or spend approval the predicates are `UNDECIDED`.

## Runner command

`node apps/spike-rig/src/x03/main.ts <export|replay|packet|score>`. `export` refuses to read any store without a consent
grant; `replay` writes `replays.json` and `score` writes the run dir. The schema is `_schema/x-03.result.schema.json`,
with a `stage` of `A` or `B`.

Run output: `$RUN/evidence/spikes/X-03/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.

Check: `node apps/spike-rig/src/validate-run.ts <runDir>`.
