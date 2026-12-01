# Exclusion rules

The corpus can only be trusted if nothing is dropped because of how a model did. Every rule below names what may be
removed, who decides, how it is recorded, and a cap. Anything not listed here may not be excluded.

## 1. Corpus defects (before the lock): rewrite, never drop

A prompt that breaks a rule in `prompt-sourcing.md`, or whose target is missing from the stored snapshot, is rewritten
by the same procedure, and the roster or capture is redone if a whole Site is unusable (`capture.md`). The corpus
always has 60 prompts at the lock.

## 2. Corpus defects discovered after the lock: void, symmetrically

A prompt may be voided only for a mechanical reason that can be shown without reading any model output: its pick no
longer resolves on the stored snapshot, or the prompt breaks the sensitive-target rule on a second reading.

- The decision is the product lead's, written into `corpus/voided.json` with the prompt id, the reason and the gate
  or rule that fails.
- A voided prompt is removed for both pins, from every numerator and denominator, as if it had never been in the corpus.
- If it is the target of a later prompt's `revises` or `extends`, that later prompt is voided too.
- At most 3 prompts may be voided. A fourth ends the run as `UNDECIDED: corpus-defect`, and the protocol gets a new
  version and is run again.

## 2a. Capture gates after the lock

The lock pins `capture.json`, `snapshot.mhtml` and every `prompts/<promptId>.json` by sha256 (`corpus-format.md`), and
`scripts/corpus-check.ts --captures <dir>` checks the files against it. The gates are defined in `capture.md`. After the lock:

| gate | after the lock                                                               | rule                                                                                                                                                                                                    |
| ---- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1   | cannot happen: it reads bytes the lock pins, and they passed before the lock | a file whose hash no longer matches is a changed stored file (below)                                                                                                                                    |
| G2   | can: a later scan, or a second reading, finds a secret in a stored capture   | a Site-level defect (below), and the capture is withdrawn from the run directory                                                                                                                        |
| G3   | can, at render time: the snapshot does not open offline or renders blank     | item c of that Site's turns is `UNDECIDED: snapshot` (`rater-instructions.md`, section 2) and its Rebase has no record, so item d of its Variant is `UNDECIDED: missing`. Nothing is voided or replaced |
| G4   | can, at scoring time: the measured noise floor `n` is above 0.002            | item d of that Site's Variant is `UNDECIDED: noise` (`variants.md`, Rebase scoring, item 4). Nothing else changes                                                                                       |
| G5   | cannot happen: `obstructed` was set from page bytes the lock pins            | a reading after the lock that finds a blocker the capture missed is a Site-level defect (below)                                                                                                         |
| G6   | can                                                                          | section 2: voided per prompt                                                                                                                                                                            |
| G7   | cannot happen: the lock was made from these hashes                           | a mismatch is a changed stored file (below)                                                                                                                                                             |

G4 compares two renders of the unmodified snapshot, each in a fresh browser context at 1280 by 800, by `@blazediff/core`
with a per-pixel threshold of 0.1. The ratio is the differing pixels over all pixels, and the gate passes at a ratio of
0.002 or less. It is the same function as item d (`variants.md`), at one tenth of the limit.

A **Site-level defect** is a changed stored file, or a G2 or G5 finding after the lock. It ends the run as
`UNDECIDED: corpus-defect`. It is not voided prompt by prompt, because a Site holds 5 prompts and section 2 allows at
most 3 voids. The protocol gets a new version with the Site replaced (`capture.md`) and is run again. The ended run
reports no verdict.

The capture flags carry these consequences. `drifted` (the final URL leaves the Site's registrable domain) is a G1 to G5
failure before the lock, so the Site is replaced. After the lock it cannot happen, because nothing visits a live Site.
`slow` (the 30 s ceiling was hit) is recorded in the manifest and is information only. It is never a reason to exclude
or replace a Site. G1 to G5 still apply to what the runner kept.

## 3. Turn exclusions (during a run): infrastructure faults only

A turn may be re-run once, and only when the failure is an infrastructure fault, identified by a rule on the recorded
error and not by someone reading the turn's output:

- the harness process exited or crashed before the agent finished;
- no event arrived from the harness for 10 minutes;
- the model provider answered with a server error or a rate limit that outlasted the harness retries;
- the machine ran out of disk or lost the network;
- a defect in the rig itself, confirmed and fixed (the re-run uses the fixed rig for **every** later turn of both pins).

The re-run starts from the same pre-turn head with the same inputs. If it completes, its result is the turn's result and
the first attempt is written to the ledger (`exclusions.jsonl` in the run directory, one line per excluded attempt:
pin, Variant, turn, reason, the error text, both timestamps).

If it fails again the turn is `UNDECIDED: infra`, and this is the whole rule for it:

- **Next turn.** The rig restores the pre-turn head, as for a Discard, and turn k + 1 starts from that head with its own
  prompt. A Variant is never stopped, shortened or dropped because a turn is undecided. A later prompt that `revises` or
  `extends` the undecided turn still runs from the restored head and is scored as written.
- **Denominator.** It does not shrink. The turn stays among the 60 (less any voided prompts, section 2) and is read at
  both bounds for each of items a to c: as a failure (lower bound) and as a pass (upper bound; for item c, as 4 or
  more). The item is PASS if the lower bound meets its threshold, FAIL if the upper bound misses it, and otherwise
  `UNDECIDED: infra`. The turn has no output, so it goes into no rater packet. Items d and e are read as usual from the
  Variant's end head and Spec.
- **Cap.** A twice-failed turn is one of the re-runs below. At most 3 turns per pin may be re-run, so at most 3 turns per
  pin are undecided, and the two bounds are at most 3 of 60 apart.

At most 3 turns per pin may be re-run. More than that and the pin's run is invalid and starts again from the beginning.

## 3a. Rebase re-runs

The default for a Rebase is no re-run and at most one restart. A Rebase is never re-run to improve its ratio. A restart
is allowed once, only for an infrastructure fault under section 3, and the ratio from the restart is the one scored.

## 4. What is never an exclusion

All of these count as ordinary failures, in the pin's own denominators:

- the agent did not call `spec_record`, called it with empty attribution, or called it after the turn should have ended;
- napl refused the check, the Overlay failed validation, or the preview reported an error;
- the agent refused the request, asked a question, or produced no change;
- the turn was slow, long, expensive, or used many tool calls;
- a turn follows a Discarded turn (the next prompt runs from the restored head);
- a Site, category or prompt on which a pin does badly;
- a Variant judged unrepresentative.

## 5. Rating exclusions

- An item is never dropped for rater disagreement. Disagreement is reported (`rater-instructions.md`).
- A turn whose amendment is empty (the Variant Spec text at the end of the turn equals the text at its start) is scored
  1 for item c by rule, with no rater, and still counts in the denominator.
- A rater who misses the calibration bar after one retraining round is replaced. Every rating the replaced rater made is
  discarded, not just the doubtful ones, and the replacement rates the whole set.
- A missing rating from either rater on any item makes that measure `UNDECIDED: raters`.

## 6. Whole-run conditions

- Fewer than 6 Variants run on a pin (for example a login Variant held for accounts) gives no exit verdict on that pin:
  `UNDECIDED: variant held`. The figures for items a to c over the turns that did run are shown with their turn count,
  as information only. A Variant that ran with an undecided turn (section 3) has run.
- Thresholds, the aggregation rule and the definitions of the five items are fixed before the first scored turn. None
  may change after any score has been seen. A change is a new protocol version and a new run.
