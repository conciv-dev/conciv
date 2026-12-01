# S-01: in-turn reconciliation quality

## Question

Given nothing but the doctrine in its session context and the four agent tools, does the agent change the variant
prompt file and the overlay file in the same turn, with attribution napl takes? And can an overlay be regenerated from
the variant specs that come out, because they stay true to the request and consistent?

## Method

- 12 sites (4 news, 4 SaaS, 4 commerce) from `_roster/sites-v1.json` give 60 prompts, grouped into 6 variants of
  `TURN_INDEX_MAX` = 10 sequential prompts. The protocol is in `protocol/`.
- Every model pin goes through the 6 variants in full: 60 turns for each pin. Every turn is one `TurnRecord` line in the turn log
  (`src/s01/turn-log.ts`); a rebase check adds a `RebaseRecord`.
- Rig policy: a turn is kept when the last overlay preview was ok and a spec record was accepted by napl; otherwise the
  head is restored and the turn is discarded.
- Scores: (a) attribution present; (b) napl accepted the record by its 2nd attempt (`firstCheckedAt` <= 2); (c)
  fidelity 1 to 5 from two raters; (d) regenerated overlay rendered at 1280x800 and compared with `@blazediff/core`
  at threshold 0.1, a variant passing at a differing-pixel ratio <= 0.02; (e) contradictory sentence pairs per variant,
  counted by raters.

## Pass thresholds

Per pin: (a) >= 0.9 of turns, (b) >= 0.9, mean (c) >= 4 with >= 0.8 of turns at 4 or more. On the cheapest pin that
passes those, (d) >= 0.75 of variants and (e) at most 1 contradiction on 5 of 6 variants. Without rater sheets, (c) and
(e) are `UNDECIDED`.

## Runner command

Scorer: `node apps/spike-rig/src/s01/score/main.ts` over a run directory (see `src/s01/score/README.md`). It writes
`score.json` and, once lock linkage passes, `result.json` validated by `_schema/s-01.result.schema.json` (one result
per pin). It exits 0 on PASS, 1 on FAIL, 2 on UNDECIDED, 3 when it refuses its input and 4 on any usage, I/O or
internal error. A refused, undecided, failed or errored run first clears verdict files an earlier run left behind;
`score/<pin>/score.json` covers one pin, and the run's verdict is `result.json`. Every Rebase record names its `siteKey` and every Variant
starts from a `turn-00` Spec. The driver (0.27) is not in the tree yet; runners go under `src/s01/`.

Run output: `$RUN/evidence/spikes/S-01/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.

Check: `node apps/spike-rig/src/validate-run.ts <runDir>`.
