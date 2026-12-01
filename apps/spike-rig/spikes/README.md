# Spikes

Each folder here describes one feasibility spike: the question, the method, the pass thresholds as numbers, the runner
command and where run output goes. Runners live in `src/<spike>/`, never in these folders. Pass thresholds are numbers
in `_schema`, so a result file that quotes a different number does not validate.

| Folder | Spike                                            | Result schema                     |
| ------ | ------------------------------------------------ | --------------------------------- |
| `S-01` | In-turn reconciliation quality                   | `_schema/s-01.result.schema.json` |
| `S-02` | Overlay apply cost and flicker                   | `_schema/s-02.result.schema.json` |
| `S-03` | Overlay expressiveness and anchor robustness     | `_schema/s-03.result.schema.json` |
| `S-04` | napl accepts the typed overlay                   | `_schema/s-04.result.schema.json` |
| `S-05` | Cloud sandbox turn: cost, latency, isolation     | generic envelope                  |
| `S-06` | Side panel with a content-script bridge          | generic envelope                  |
| `S-07` | Sync transport: direct files versus bundle verbs | generic envelope                  |
| `S-08` | Capture sanitiser (credential and personal data) | generic envelope                  |
| `S-09` | Chrome Web Store pre-review                      | generic envelope                  |
| `X-03` | Reconciler fold quality                          | `_schema/x-03.result.schema.json` |

## Run output convention

Run output is evidence and is never committed. `$RUN` below is whatever directory the operator keeps evidence in. A run directory is named by its `runId` and holds two files:

- `manifest.json`: `{v: 1, spike, sliceId, startedAt, endedAt, repoSha, naplBinSha256?, node, machine: {cpuModel, cores, memGb}, command, quietLease?}`.
- `result.json`: `{v: 1, spike, runId, exit: 'pass' | 'fail' | 'UNDECIDED', predicates: [{id, value, threshold, pass}], notes?}`, plus the extra fields of that spike's schema (`limits`, `pin`, `stage`).

A predicate that needs an input nobody has supplied (a rater sheet, a credential, a calendar wait) gets `value: null` and
`pass: 'UNDECIDED'`, and then `exit` is `UNDECIDED`, unless some decided predicate is false, which makes `exit` `fail`. Precedence is fail, then UNDECIDED, then pass. A run never reports pass over an undecided predicate.

## Checking a run

```sh
node apps/spike-rig/src/validate-run.ts <runDir>
```

Exit 0 means both files validate, `result.json` names the manifest's spike and the directory's `runId`, and `exit`
follows from the predicates. Exit 1 prints each problem. Exit 2 is a usage error. The JSON Schema files in `_schema` are
generated from the zod schemas in `src/validate-run.ts` and a unit test fails when they drift.

## Size

One spike's run evidence stays at or under 5 GiB (5368709120 bytes). S-02 keeps raw video only for sampled loads, at most
2 per site per condition.
