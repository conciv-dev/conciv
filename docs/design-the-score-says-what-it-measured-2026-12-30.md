# The score says what it measured

The question this lane was sent with was whether `quality.score` can be read as "how right is this
page", and if not, what number could be. Three candidates were proposed in turn: the runner-up
margin on the identity terms, a conformal prediction set from `docs/research/papers/information-theory.md`
§6, and `decided`, which the instrument already answers. **All three were measured against the 39
labelled seats and none of them separates the 28 right seats from the 5 wrong ones.** What shipped
is the smaller half of the brief: the answer now states what its score measures.

## How it was measured

No dev server was started and no live check was run. Two sources, both read-only:

- the committed corpus in `packages/plugins/design-experimental/test/fixtures/labelled-seats` — six
  labelled frames (39 seats: 28 right, 5 wrong, 6 refused), the answer each was scored against, and
  `seat-ballots.json`, the ballots behind every labelled seat at the revision it was answered at;
- the design store at `state/plugin-storage/<design-experimental>/store/mapping.db`, opened with
  `sqlite3 -readonly`, for the six revisions the frames were answered at (488, 511, 523, 550, 582, 579) — the `edges` rows of `kind = 'fom-dom'` for the frame-level means, and the `observations`
  rows for the DOM lineage.

The edge counts read back from the store match the answers the corpus recorded, frame for frame
(revision 488: 38 matched and 4 orphan against the recorded 38 and 4; 582: 20 matched, 2 tentative,
3 orphan; 579: 7 and 1), so the replay is of the same runs the labels were taken against.

## What the labels say, beside what the two figures say

`score` and `decided` are frame-level figures, so every seat of a frame shares one value of each.

| frame              | revision | right | wrong | refused | `score` | `decided` | `fit`  |
| ------------------ | -------- | ----- | ----- | ------- | ------- | --------- | ------ |
| features-2570-1747 | 488      | 4     | 2     | 0       | 0.9232  | 0.6954    | 0.9571 |
| bento-3678-5042    | 511      | 3     | 0     | 0       | 0.8266  | 0.6949    | 0.9808 |
| hero-2262-8883     | 523      | 4     | 0     | 1       | 0.9348  | 0.7280    | 0.7791 |
| login-3678-6002    | 550      | 3     | 1     | 4       | 0.7805  | 0.5770    | 0.9591 |
| navbar-2683-3451   | 582      | 10    | 1     | 1       | 0.9236  | 0.5349    | 0.9711 |
| navbar-2683-3450   | 579      | 4     | 1     | 0       | 0.7673  | 0.6792    | 0.8055 |

The frame with the most wrong seats (features, two of six) reads the second-highest `score` of the
six and the third-highest `decided`. The frame with no wrong seat at all (bento) reads the
second-lowest `score`.

## Per seat, over the 39 labelled seats

AUC is over every pair of one right and one wrong seat, counting a tie as half: 0.5 is chance, and
the direction is the one that would be useful — the figure reading lower on the wrong seat, except
for a conformal set, where a larger set on the wrong seat is the useful direction.

| figure                                                       | right (28): min / median / max | wrong (5): min / median / max | AUC                                 |
| ------------------------------------------------------------ | ------------------------------ | ----------------------------- | ----------------------------------- |
| `edge.margin`                                                | 0.265 / 0.848 / 1.000          | 0.482 / 1.000 / 1.000         | 0.468                               |
| `decided` per seat                                           | 0.081 / 0.810 / 1.000          | 0.352 / 1.000 / 1.000         | 0.468                               |
| `edge.confidence`                                            | 0.896 / 0.988 / 0.997          | 0.937 / 0.981 / 0.984         | 0.721                               |
| `fit` per seat                                               | 0.855 / 0.984 / 0.996          | 0.912 / 0.974 / 0.978         | 0.721                               |
| `quality.score` (frame)                                      | 0.767 / 0.924 / 0.935          | 0.767 / 0.923 / 0.924         | 0.639                               |
| `decided` (frame)                                            | 0.535 / 0.679 / 0.728          | 0.535 / 0.679 / 0.695         | 0.461                               |
| identity gap, chosen − best rival on `text`, `label`, `mark` | −0.484 / 0.000 / 0.000         | 0.000 / 0.000 / 0.000         | 0.407                               |
| conformal set size (APS, leave-one-page-out, α = 0.1)        | mean 2.54                      | mean 3.00                     | 0.745, 95% bootstrap [0.444, 0.963] |

`decided` reads its maximum of 1.000 on three of the five wrong seats, and on 13 of the 28 right
ones. A refused design node carries no edge, so it has no margin at all and `decided` says nothing
about the six refused seats.

## Why the margin cannot separate them, counted

`readSeparation` in `src/pairing/solver.ts` takes as its runner-up only a candidate that `differs`
from the seated element, and `readDiffers` in `src/pairing/settled.ts` calls two nodes the same
wherever one sits under the other. So an ancestor or a descendant of the seated element is never the
`second` the margin is measured against; where every rival is kin, `second` is zero and
`margin = 1 − 0/best = 1`.

Rebuilding that lineage from `observations.parent_key` at each of the six revisions and recomputing
every margin from the recorded ballots **reproduces the stored margin on 31 of 31 labelled seats
that have ballots**, to within 0.001. Of those 31, **14 have no rival outside the seated element's
own chain at all** (12 of 27 right, 2 of 4 wrong). The five labelled-wrong seats are each a sibling,
a parent or a child of the right element — which the corpus already recorded in prose — so they are
exactly the class the margin discounts by construction. `decided` is not failing to notice them; it
is built not to charge for them.

One sentence carries the whole of it: `readSeparation` takes as runner-up only a candidate
`readDiffers` calls different, which excludes every ancestor and descendant of the seated element, so
14 of 31 seats have no rival outside the chain and read `margin = 1 − 0/best = 1`, and the 5 wrong
seats are each a sibling, a parent or a child of the right element. That is why `decided` saturates,
why `score` cannot help, why conformal over this scorer cannot discriminate, and why `outscored`
works where all of them fail: it reads the ballots rather than the margin.

**The margin itself is not fixed here, deliberately.** The exclusion is not an oversight —
`readDiffers` calls a lineage rival not-different on purpose, and a cover join of a parent to its
child is a pair the assignment is meant to make rather than a contest it is meant to lose. Whether a
lineage rival should count towards the runner-up is a change to what a contest means, and it would
move seating on every page, so it needs its own lane with the absence journeys as a gate, not a patch
beside a wording change. That is the next step this record hands on.

This also explains the one direction the figures do move in: `confidence` and `fit` read AUC 0.721,
which looks useful until you see that the wrong seats sit in the _middle_ of the right seats' range
rather than below it. With 5 wrong seats, that is one or two rows of ordering.

## The identity-term margin

Measured first, because `outscored` (#1923) had already proved that identity terms separate at the
population level. On this corpus they do not fire at all: **the chosen ballot of every one of the 39
labelled seats scores 0 on `text` and on `label`.** The only non-zero identity gaps are negative — a
rival carrying identity the winner did not — and all six of those seats are labelled right. The
boolean `readOutscored` gate agrees: it doubts 0 of 28 right, 0 of 5 wrong and 0 of 6 refused, which
the corpus test already asserted before this lane.

## The conformal sets

Built as §6 of `docs/research/papers/information-theory.md` prescribes and as the corpus's own traps
require: **cross-conformal, leave-one-page-out** over the six frames (calibrate on the right seats of
the other five, emit sets for this one), never a pair-level split. Four nonconformity scores over the
recorded ballots, at α of 0.05, 0.1 and 0.2:

| score      | what it is                                    | result at α = 0.1                                                    |
| ---------- | --------------------------------------------- | -------------------------------------------------------------------- |
| `gap`      | best total − candidate total                  | every set size 1; coverage 26/28; AUC 0.500                          |
| `ratio`    | 1 − candidate/best                            | identical to `gap`; AUC 0.500                                        |
| `absolute` | −candidate total                              | AUC 0.343, i.e. _smaller_ sets on wrong seats                        |
| `aps`      | cumulative softmax mass (Romano–Sesia–Candès) | right mean 2.54, wrong 3.00, refused 5.50; coverage 25/28; AUC 0.745 |

`gap` and `ratio` degenerate: the chosen candidate is the argmax on nearly every calibration seat, so
the calibrated quantile is ~0 and the 90 %-coverage set is exactly `{argmax}`. A set of size 1 that
always contains the scorer's own first choice is the scorer restated, and on a wrong seat the argmax
is the wrong element with a nonconformity of 0, so the set is size 1 there too.

`aps` is the only figure measured above chance in the useful direction, and it is the one number here
worth remembering. But it rests on 4 wrong seats with ballots: the 95 % bootstrap interval of its AUC
is **[0.444, 0.963]**, which contains chance. Shipping a correctness field on that evidence would
repeat the mistake this lane was sent to fix. What `aps` does separate cleanly is _refused_ from
seated (mean 5.50 against 2.54), which is a restatement of something the answer already says.

**A finding about the ground truth, not about conformal: the corpus cannot test a prediction set at
all.** Coverage is reported over the right seats only, where the truth candidate is known to be the
chosen one; the corpus labels a source line, not a rival candidate key, so for a wrong seat there is
no way to check whether the emitted set contained the truth. Any future conformal attempt needs
labelled _rivals_ — the candidate key of the element the design states, for every labelled seat —
and not labelled truth alone. Labelling that is a prerequisite of the method, not a step inside it. And the empirical coverage at α = 0.1 is 25–26 of 28 (0.89–0.93) against a 0.90 target, which
is the guarantee holding, not evidence that the set says anything about correctness.

## What shipped

1. `quality.measures`, a sentence beside `quality.comparison`, stating that the field is coverage and
   confidence, that score, `fit` and `decided` alike are read off the same ballots that chose the
   seats, that `decided` reads 1 on a seat whose only rivals were kin, and what to read instead
   (`outscored`, `tentative`, the departures, the readings). A caller who reads `score: 0.9391` now
   reads that in the same object.
2. The `design_check` description no longer calls `quality` "one number for how good this pairing
   is", and the skill reference no longer says `fit` and `decided` answer "whether it found the right
   one". Both now say what they measure, with the measured counter-example.
3. The corpus test records what `decided` reads on every labelled seat, through `readQuality`, so the
   next change to the margin or to `decided` is measured against the labels rather than argued about.

**What did not ship: any new number.** No signal measured here separates right from wrong on this
corpus, and the one that came closest cannot be told from chance at this sample size.

## Controls

Reasoned, not measured: this change touches no seating input, no scoring term, no floor and no
solver, so the negative control (0 of 54) and the positive control (54 of 54) are unchanged by
construction. Every edit is to a string the answer carries, to prose in the skill, and to a test.
