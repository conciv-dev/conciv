# S-07: sync transport, direct files versus bundle verbs

## Question

Can a TypeScript client move napl store objects and advance HEAD safely through napl's lock protocol, so that napl
bundle verbs are not needed for the first release? Is hydrating a variant fast enough?

## Method

A client that copies object files directly and updates HEAD while holding the lock. It runs 200 randomized push/pull
cycles, two writers at once per variant, killing the process with signal 9 in the middle of a push and of an apply, against a local stub backed by a
database and an object store. Run `napl fsck` and `napl status` after each cycle. Time hydrating a 100-object variant.
Run the erasure plan: deleting a variant leaves 0 readable objects after gc.

## Pass thresholds

0 fsck failures and 0 lost kept transitions. A compare-and-set conflict must come back as a 409 that napl's decision
table then settles. Hydrate time p50 is at most 500 ms. If any fails, the bundle verbs are needed before release.

## Runner command

None yet; no runner is scaffolded. A run uses the generic result envelope.

Run output: `$RUN/evidence/spikes/S-07/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.
