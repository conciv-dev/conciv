# The seventh weight is measured, and it is between 0.12 and 0.23 of a nearness point

Date: 2026-12-22. Base: `feat/design-experimental-skeleton` at `58b1414838`. Measured on
`fix/the-seventh-weight-is-measured`, which measured `FAMILY_AGREES`, landed the measurement, and
left the constant at 1.

`docs/design-pairing-shortlist-2026-12-22.md` established that `FAMILY_AGREES = 1` in
`src/pairing/candidates.ts` is the only weight in the scorer that was never measured, and that it
costs two true pairings a seat on the ballot. This document answers the one question that document
left: what the term is worth when it is measured the way its six siblings are.

The answer is **0.124 of a nearness point on the fitting corpus, 0.226 on the playground pairs**,
against the 1 the shortlist pays — four to eight times too much. The measured number pairs both
excluded nodes to their true partners and takes false findings from 8 to 4, the best any change to
the shortlist has reached. It still does not land, for two reasons that are not about the number:
the grade's four unjudged escapes, which the shortlist document already puts in front of a person,
and the `align` channel at node 7 of `figma3-tagged-nodes`, which goes blind.

## How the six are measured, and how that applies to the seventh

`fitTermsWith` in `src/pairing/weights.ts` runs at every settle. For each term it reads

- `agreement`: the term's value on a left node's **best candidate**, averaged over the left nodes
  that have one;
- `chance`: the term's value over 4000 random left-right pairs from the same page;

and the weight is `max(0, log(agreement / chance))`, in nats. Nothing in that is supervised: it
needs no gold, which is why it can run live.

The shortlist is the stage before that fit, and it sums `near + dice + family` with every
coefficient an implicit 1. `near` is bounded by 1, so **a family point of 1 is worth the entire
nearness range**. To put the family term in the shortlist's own units the measured weights are
divided by the measured geometry weight: `near` then enters at 1 by construction, and the family
point is `weights.family / weights.geometry`.

Measuring the family term over the candidates the shortlist itself chose would measure the
shortlist's own preference, so the fit was run a second time over a **family-blind shortlist** —
`near + dice`, same `keep: 8` — and a third time with the agreement taken over the corpus's **gold
links** rather than over best candidates, which is the supervised version of the same quantity. The
three framings agree to within 0.03.

## The nine corpus pages

`agreement`/`chance` are the family term's two readings; `point` is `weights.family /
weights.geometry` under that framing.

| page              | gold pairs | shipped shortlist | family-blind shortlist | gold links | family on gold | family by chance |
| ----------------- | ---------- | ----------------- | ---------------------- | ---------- | -------------- | ---------------- |
| chal1-figma       | 133        | 0.224             | 0.159                  | 0.143      | 0.707          | 0.377            |
| chal1-figma-div   | 130        | 0.221             | 0.155                  | 0.136      | 0.692          | 0.386            |
| chal1-figma2      | 98         | 0.160             | 0.160                  | 0.160      | 0.786          | 0.430            |
| chal1-figma3      | 37         | 0.193             | 0.193                  | 0.184      | 0.973          | 0.542            |
| chal1-figma4      | 396        | 0.083             | 0.083                  | 0.108      | 0.896          | 0.519            |
| tag2-figma4-3     | 530        | 0.079             | 0.079                  | 0.079      | 0.787          | 0.536            |
| tag2-figma4-3-div | 468        | 0.074             | 0.074                  | 0.080      | 0.812          | 0.530            |
| tag2-figma5-2     | 296        | 0.106             | 0.106                  | 0.106      | 0.831          | 0.487            |
| tag2-figma5-2-div | 280        | 0.115             | 0.115                  | 0.118      | 0.843          | 0.472            |
| **mean**          |            | **0.139**         | **0.125**              | **0.124**  | **0.814**      | **0.476**        |

Two readings of that table matter beyond the point itself. **Family agreement is real but weak**:
true partners agree on family 0.81 of the time against 0.48 by chance, so the term earns 0.38 to
0.98 nats where geometry earns 3.16 to 5.33. And **a true partner disagrees about family often
enough to matter**: on `chal1-figma` 29% of gold pairs disagree, which is the population the
shortlist's flat point excludes outright.

## The four playground pairs

Taken from the same recordings the grade settles, with the design side read through
`readPlaygroundDesign` and the page side through `wholeIntervals` at the pair's own width.

| pair             | nodes   | shipped shortlist | family-blind shortlist | family weight | geometry weight |
| ---------------- | ------- | ----------------- | ---------------------- | ------------- | --------------- |
| /pricing-02@1440 | 88 x 72 | 0.226             | 0.218                  | 0.65          | 2.87            |
| /pricing-02@375  | 88 x 72 | 0.230             | 0.223                  | 0.66          | 2.87            |
| /pricing-01@1440 | 74 x 61 | 0.234             | 0.226                  | 0.64          | 2.75            |
| /pricing-01@375  | 75 x 63 | 0.255             | 0.236                  | 0.64          | 2.52            |

The question of whether `readWeights` can run over the playground corpus at all is answered: **it
can, and it already does** — `chosenScorer` calls `fitTermsWith` on every pairing, so these four
pages have been measuring their own six weights since the grade was first run. What they cannot
measure is a discrimination: `agreement.family` is 1.000 on all four, because 8 candidates out of
61 to 72 always include one that agrees on family, so the weight these pages report is exactly
`log(1 / chance)` — the term's prior information content, 0.65 nats, and nothing about how well it
separates a true partner from a near one. The corpus pages, with gold, are where the discriminating
version of the number comes from, and it is the smaller of the two.

## The disagreement about what a family is, measured on both sides

The shortlist document records that `dice` is 0 for every candidate of both failing nodes, because
a FOM `instance`/`frame` carries no text of its own while the DOM reader calls any element with its
own text `text`. The question was whether the corpus `readWeights` runs over carries the same skew,
and it does:

- **corpus**: 1804 of 2368 gold pairs, 76%, read `dice` 0 — the true partners themselves;
- **playground**: 85% to 90% of the candidate pairs a family-blind shortlist generates read `dice` 0.

So the measurement is taken over the same disagreement the failures sit in, on both corpora, and the
number it reports is a measurement of a weak signal rather than an artefact of one page. The skew
does not make the number meaningless; it makes the text term unable to rescue the shortlist on
either corpus, which `C` and `D` of the shortlist document had already found from the other side.

## What the measured number does to the two instruments

`FAMILY_AGREES` was set to 0.125 (the corpus number) and to 0.23 (the playground number) and both
instruments were run. **The two values are indistinguishable**: identical grade, identical suite,
down to the finding. Anything in that range puts the two excluded partners first on their ballots,
because the containers that take their seats score `near` 0.18 and the partners score 0.95.

|                                              | false | real  | wrong node | ambiguous | unaccounted | suite    |
| -------------------------------------------- | ----- | ----- | ---------- | --------- | ----------- | -------- |
| base, `FAMILY_AGREES = 1`                    | 8     | 83/85 | 0          | 7         | 0           | 367 pass |
| A: no family term at all                     | 3     | 83/85 | 0          | 2         | 4           | 5 fail   |
| B: the nearest candidate always keeps a seat | 5     | 83/85 | 0          | 2         | 4           | 4 fail   |
| **the measured point, 0.125 or 0.23**        | **4** | 83/85 | 0          | 2         | 4           | 4 fail   |

The measured point is the best of the four changes on the grade: false 8 to 4, real held at 83,
wrong node 0. Its four red tests are

1. the grade ratchet, on **4 findings nobody has judged** — `escape` `violated`, observed
   `oklch(0.205 0 0)`, at `src/components/ui/badge.tsx:35` and `src/components/ui/button.tsx:51`.
   These are the same findings B surfaces, correctly placed, and they are item 2 of the shortlist
   document's list for a person;
2. `graded-playground`, reading real 80 against 85, which is the instrument's
   `real + ambiguous - ambiguousFalse` defect the shortlist document records: five ambiguous
   findings stop being reported and the whole judged false count is subtracted from the two that
   survive;
3. `live-pair`, recording `tentative 57` and reading 46;
4. **`align` is blind at node 7 of `figma3-tagged-nodes`** — the deviation is made and no finding
   moves. This is the same channel `A` loses. Unlike `A`, nothing else moves: the undeviated
   baselines hold, `figma4-tagged-nodes` departs nowhere, the locality assertions pass and the
   `design-print` nearness knob still separates `intersection-over-union`, which `B` costs.

Red 4 is the one that decides it. A channel that cannot fail is worse than the finding it buys, so
the measured number does not land on this measurement's word either — it lands behind the same two
person-decisions, plus a third: why an `align` deviation at that node stops being reported when the
shortlist stops paying a whole nearness point for a family guess.

## What this changes

The constant stays at 1, and it is no longer a guess: it is a number 4 to 8 times its measured
value, with the measurement recorded here and a live assertion in
`test/it/corpus-bench.it.test.ts` holding the measured point under 0.3 on `chal1-figma3`, where it
reads 0.193. If a future reading of `family` makes the term worth a nearness point, that assertion
fails and this document is wrong.

## Reproducing the tables

For the corpus: call `fitTermsWith` over `loadCorpus()`, once with `nearestCandidates` and once
with the same `keepBest` minus its family term, and divide `weights.family` by `weights.geometry`.
For the gold column, call `readRaw` over the page's gold links and over `drawPairs(left, right)`
and take `max(0, log(agreement / chance))` of each mean, the way `readLogRatio` does. For the
playground: `readPlaygroundDesign` for the left tree, `wholeIntervals(measurement.measured)` for the
right, then the same two fits. Both are about sixty lines together and neither needs the grade.
