# S-01 scorer

## Overview

Reads one S-01 run directory and scores exit items (a) to (e) for every pin. It never runs a model.

`node apps/spike-rig/src/s01/score/main.ts <runDir> [--cheapest-first <pin,pin>] [--corpus <dir>] [--sheets <dir>] [--variants <path>]`

Exit codes are a closed set: 0 the S-01 exit passes, 1 it fails (a decided verdict only), 2 it is undecided (the reason
is named), 3 the scorer refused the input, 4 error (a usage error, a crash or an I/O failure, never a verdict).
`--cheapest-first` lists the pins from cheapest to dearest, which the log cannot say. `--corpus` defaults to
`spikes/S-01/protocol/corpus` when that folder exists, `--sheets` to `<runDir>/sheets` and `--variants` to
`spikes/S-01/protocol/variants-v1.json`.

## Inputs

- `<runDir>/<pin>/<variantId>.jsonl`: the turn log (`../turn-log.ts`). The scorer refuses any line that fails the
  schema, any record under the wrong pin, Variant or run, a repeated turn, and any `specRecord` summary that the
  record's own `spec_record` tool calls do not reproduce, a log file that cannot be read, and a repeated turn or a
  repeated Rebase record (one per pin, Variant and Site). Line order never decides a verdict. A Rebase record carries a
  required `siteKey` (the scorer's own schema extends `RebaseRecord` until `../turn-log.ts` does) and nothing is
  inferred from `capturePath`.
- `<runDir>/<pin>/<variantId>/turn-<nn>/variant.napl`: the Variant Spec at the end of each turn, taken before a Discard
  restores the head. `turn-00/variant.napl` is the required starting text, and a Variant log without it is refused. The overlay paths of a
  Rebase record (`originalOverlayPath`, `regeneratedOverlayPath`) are read from `<runDir>/<pin>/<variantId>/` only.
- `<runDir>/exclusions.jsonl` (optional): one line per excluded attempt, `{pin, variantId, turnIndex, reason, error,
  startedAt, endedAt}`. Two lines for one turn mean both attempts failed (`exclusions.md`, section 3).
- `<runDir>/captures/<siteKey>/snapshot.mhtml`: the stored page. Rebase records name their capture by
  `capturePath`, and the snapshot is the file beside it.
- `<corpus>/{prompts-v1.jsonl,smoke-v1.jsonl,LOCK.json,voided.json}` and `<sheets>/{R1,R2}.csv` as the protocol defines.

## Outputs

A run first removes any earlier `<runDir>/score/` and `<runDir>/result.json`, writes into a staging directory and
renames it to `score/` only when the scoring is complete. A refused run leaves `score/refusal.json`, an undecided one
that stopped early (a variants file with no Variant, reason `vacuous`) `score/undecided.json`, an errored one
`score/error.json`. Everything is written under `<runDir>/score/`, apart from `result.json`:

- `<pin>/score.json`: one per pin, valid against `s-01.result.schema.json`. An undecided predicate has `pass:
  "UNDECIDED"` and no value.
- `report.json`: the bounds behind every value, the linkage checks, the rater agreement, the Rebase notes and the exit.
- `rebase-measurements.json`: n, u, e and r for every Site and pin, in the format `scripts/rebase-check.ts` reads. It is
  written before any verdict is read.
- `packets/<rater>/` and `analyst/key.json`: the blind rater packets and the key that stays with the analyst.
- `<runDir>/result.json`: the pin the exit was read on, only when the corpus linkage passed and the pin order is known.

## Invariants

- Thresholds are compared with integers (`bounds.ts`): 54 of 60 passes at 90 percent, 899 of 1000 does not, a mean of
  4.0 passes and 3.99 does not. Pixel ratios are compared as the ratio `rebase-check.ts` compares.
- Denominators never shrink. A twice-failed turn (`UNDECIDED: infra`) and a turn with no record are read at both
  bounds, and an item is decided only when both bounds agree. A voided prompt, and the prompts that link to it, leave
  every denominator for both pins.
- `firstCheckedAt` is the 1-based position, among all `spec_record` calls of the turn, of the first call whose output
  outcome is `checked`. The scorer recomputes it from the tool calls.
- Item (d) renders the stored snapshot at 1280 by 800 in an offline context, applies the overlay with the
  `@internal/overlay-runtime` IIFE through `page.evaluate` (a snapshot frame is sandboxed, so a script tag does not
  run), and compares with `@blazediff/core` at threshold 0.1. A failed or uncompilable regeneration is rendered as the
  empty overlay. The judgement follows `spikes/S-01/protocol/variants.md`, and a test holds it equal to
  `scripts/rebase-check.ts`.
- Item (d) renders each distinct input once. The renderer keeps one offline context and at most six
  pages, each held by one render at a time and navigated to the snapshot afresh. An idle pooled page keeps its last
  document until it is reused or closed. A render is made once per run for one snapshot URL and one overlay (its JSON),
  whichever Rebase records ask for it, so identical inputs share one render. That includes the case of an original and
  a regenerated overlay with identical JSON: the memoised render makes r exactly 0 for them, which is the faithful
  answer, and a faulty or fallback overlay has other JSON and gets its own render. A value is therefore independent of
  render order only for a deterministic page.
- The noise floor n is measured from a fresh, unshared render. Its second render (`probe`) opens a new browser context
  for every call and closes it after the screenshot. It is never pooled, never memoised and never shared with
  `render`, so a snapshot that does not render the same twice still reads as noise (two fresh browser contexts,
  `variants.md`). `test/unit/s01-score/noise-floor.unit.test.ts` holds this: it fails when `probe` reuses `render`.
- A comparison is made once per pair of PNG contents, and a pair of identical files reads zero without a decode.
- A Variant with no kept turn makes (e) `UNDECIDED: vacuous` on its pin and never passes it.
- Exit items (d) and (e) are read on a pin only when its (a) to (c) pass, and the S-01 exit is read on the cheapest pin
  that passes (a) to (c). A cheaper pin that is undecided on (a) to (c) leaves the exit undecided.
- A run is refused, not scored, when the corpus linkage fails: a turn whose `promptSha256` is not its locked prompt, a
  `doctrineVersion` that changes, a lock written at or after the first turn, a smoke prompt that is scored or sits in
  the corpus, or more than three re-run turns on a pin. Without a corpus those checks read `UNDECIDED: H-04`.
- Packets show the prompt, its pick (visible text and role), earlier-request context, the page image and the changed
  Spec lines only. The scorer scans them for every pin id and the run id and refuses the run on a hit.

## Side Effects

- Writes under `<runDir>/score/` and `<runDir>/result.json`, and starts one headless Chromium when a snapshot or Rebase
  record needs rendering. A browser that cannot start leaves (d) undecided.

## Verification

- `pnpm turbo run test --filter=@internal/spike-rig`: `test/unit/s01-score/` holds the boundary tables, the log and
  linkage refusals, the rater sheet readings, the blind packets and the render and diff run on a stored page.
