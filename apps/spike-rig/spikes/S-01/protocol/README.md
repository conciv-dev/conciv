# S-01 corpus protocol

Status: DRAFT 1. Not locked. Locking needs a product-lead decision on prompt authorship and an approved corpus (see
"Locking" below). Nothing in this folder is a prompt: the 60 prompts are written under `prompt-sourcing.md` and land
in `corpus/prompts-v1.jsonl`, which does not exist yet.

## What this protocol fixes

S-01 asks whether the in-turn Reconciler works: with only the Variant doctrine and the agent tools, does the agent
edit the Variant Spec and the Overlay together, with attribution napl accepts, and are the Specs faithful and stable
enough to Rebase from. The score is only as good as the corpus and the raters. This folder fixes both, before any model
sees a prompt.

| file                               | fixes                                                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prompt-sourcing.md`               | who writes prompts, per-Site quotas, the writing procedure, provenance, and the smoke set that keeps the doctrine from being tuned on scored prompts          |
| `variants.md`                      | how 12 Sites and 60 prompts become 6 Variants of 10 sequential turns, and what that means for Rebase scoring                                                  |
| `variants-v1.json`                 | the machine-readable pairing of Sites into Variants, enforced by `scripts/corpus-check.ts`                                                                    |
| `capture.md`                       | how each Site is captured, stored and sanity-gated, for the capture runner                                                                                    |
| `exclusions.md`                    | what may be removed from the corpus, a run, or the ratings, and what may never be                                                                             |
| `rater-instructions.md`            | rater qualifications, blinding, the 1 to 5 fidelity rubric with anchored examples, the contradiction count, the CSV format, and the aggregation rules         |
| `corpus-format.md`                 | the line format of `corpus/prompts-v1.jsonl` and the lock file                                                                                                |
| `../../../scripts/corpus-check.ts` | `node apps/spike-rig/scripts/corpus-check.ts [--json] [--captures <dir>] [corpus-path or -]`, which checks a corpus against this protocol mechanically        |
| `../../../scripts/rebase-check.ts` | `node apps/spike-rig/scripts/rebase-check.ts [--variants <path>] <measurements.json>`, which reads exit item d from the Rebase ratios, with the vacuity guard |

## Fixed numbers

| quantity                           | value                                                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| roster Sites in S-01               | 12: 4 news, 4 saas, 4 commerce (`spikes/_roster/sites-v1.json`, predicate Q1)                             |
| prompts per Site                   | 5                                                                                                         |
| Variants                           | 6, each pairing two Sites of one category                                                                 |
| turns per Variant                  | 10: turns 1 to 5 on the first Site, turns 6 to 10 on the second                                           |
| prompts in the corpus              | 60                                                                                                        |
| model pins                         | 2, each running all 6 Variants: 60 turns per pin, 120 in all; each pin is a full model id, never an alias |
| raters                             | 2, independent, blind to pin                                                                              |
| fidelity rubric                    | integer 1 to 5                                                                                            |
| render viewport for the pixel diff | 1280 by 800                                                                                               |
| pixel diff threshold per Variant   | at most 0.02, on both Sites of the Variant                                                                |

The exit thresholds themselves (a, b, c, d, e) live in the S-01 spike README and in the scorer. This protocol does not
restate or change them. Where it has to read a threshold on a paired Variant, `variants.md` says how.

Counts that follow from the thresholds when all 60 turns of a pin and all 6 Variants are scored, for boundary tests:

| threshold                                    | reads as                                           |
| -------------------------------------------- | -------------------------------------------------- |
| at least 90 % of turns (items a and b)       | at least 54 of 60 turns                            |
| at least 80 % of turns at 4 or more (item c) | at least 48 of 60 turns                            |
| at least 75 % of Variants (item d)           | at least 5 of 6 Variants, because 4 of 6 is 66.7 % |
| 5 of 6 Variants (item e)                     | at least 5 Variants with a count of at most 1.0    |

No turn or Variant is dropped from a denominator for how it went. A voided prompt leaves it for both pins
(`exclusions.md`, section 2), a twice-failed turn stays in it and is read at both bounds (section 3), and fewer than 6
Variants run means no verdict (section 6).

## Locking

1. A human authors or approves all 60 prompts under `prompt-sourcing.md`, and the corpus passes
   `node apps/spike-rig/scripts/corpus-check.ts` with every predicate PASS except the lock.
2. The product lead reads this folder and either signs it as is or edits it. Edits made after the first model call on
   a corpus prompt are forbidden.
3. The lock is `corpus/LOCK.json` (format in `corpus-format.md`). It pins the stored captures, so they are made first
   (`capture.md`). Writing it is a human act. Agents never write it.
4. After the lock, any change to a prompt, a pairing, a rubric sentence or an exclusion rule is a new protocol version.
   Runs made under the old version stay valid for the old version only.

Until step 3, every S-01 result that depends on this protocol reads `UNDECIDED: H-04`.

## Open decisions for the product lead

| id  | decision                                                                                                               | default if unanswered                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| D-A | Who authors the prompts: the product lead, interviewees from the request catalogue, or agent drafts with human edits   | the mixed procedure in `prompt-sourcing.md`, with per-source results reported |
| D-B | Accept the paired-Site Variant design (`variants.md`), or move to 12 Variants of 5 turns                               | paired Sites                                                                  |
| D-C | Aggregation of two raters by mean, with min and max as sensitivity checks (`rater-instructions.md`)                    | mean                                                                          |
| D-D | Who the two raters are (nobody who wrote a prompt or worked on the rig)                                                | open: a human act                                                             |
| D-E | Whether the two login Sites get test accounts, or are replaced by the public substitutes in `spikes/_roster/README.md` | accounts requested                                                            |
