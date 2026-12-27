# The shortlist ranks family first and geometry second, so a box that matches to 3px is never seated

Date: 2026-12-22. Base: `feat/design-experimental-skeleton` at `63564e1e5f`. Measured on
`fix/the-shortlist-proposes-the-right-answer`, which measured the shortlist's construction, measured
the change that repairs it, and landed the measurement.

Two documents before this one established that the two mispairings the live audit found are
shortlist exclusions rather than lost votes, that `FAMILY_AGREES = 1` is four to eight times its
measured worth, and that correcting the constant is inert because the containers taking those seats
score 0.18 on their own. Neither explained the thing a reader of `measurePromise` asks first: `near`
is `1 / (1 + centreDistance / scale)` and cannot exceed 1, so how does a candidate 3.1px away rank
35th of 61?

The answer is that **`near` never competes with `family` at all**. The sum
`near + dice + family` with `family` a flat 1 and `near` bounded by 1 is, on every page measured, a
**lexicographic order**: all family-agreeing candidates first, geometry only inside each class. The
eight seats are consumed by the agreeing class before geometry is read, because every left node on
every page measured has far more than eight family-agreeing candidates to spend them on.

## The invariant, over 2948 left nodes

Measured by instrumenting `keepBest` in `src/pairing/candidates.ts` to print, per left node, every
candidate's `near`, `dice`, family agreement and centre distance, run once under `pnpm run grade`
over the four graded pairs and once over `loadCorpus()`.

|                       | left nodes | seats | seats across a family | seated although eight agreeing candidates existed | no cross-family seat although fewer than eight agreeing existed |
| --------------------- | ---------- | ----- | --------------------- | ------------------------------------------------- | --------------------------------------------------------------- |
| the four graded pairs | 325        | 2600  | **0**                 | **0**                                             | **0**                                                           |
| the nine corpus pages | 2623       | 20984 | 3772                  | **0**                                             | **0**                                                           |

The two right-hand columns are the claim. A family-disagreeing candidate takes a seat **if and only
if** fewer than eight family-agreeing candidates exist on the page for that left node — never once
otherwise, in 2948 ballots. On the graded pairs the agreeing class is never that small: the fewest
family-agreeing candidates any of the 325 left nodes has is 26, so no graded ballot has ever seated
a candidate of another family, and geometry across families has never been consulted on the pages
the grade scores.

This is measured rather than structural. `near + dice` can reach 2, so a disagreeing candidate
_could_ outrank an agreeing one; it never does, because `dice` is 0 on 76% of corpus gold pairs and
on every candidate of both failing nodes — the text term the shortlist would need to break the tie
is the one the two sides' conventions have already silenced.

## What that costs, on gold rather than on judgement

The shortlist's recall is the fraction of a corpus page's gold links whose right node the shortlist
actually seats. It needs no playground judgement, and it is the instrument this question should have
been asked with from the start.

| page              | gold     | shipped shortlist | best of each family |
| ----------------- | -------- | ----------------- | ------------------- |
| chal1-figma       | 133      | 0.9549            | 1.0000              |
| chal1-figma-div   | 130      | **0.8769**        | 1.0000              |
| chal1-figma2      | 98       | 1.0000            | 1.0000              |
| chal1-figma3      | 37       | 0.9730            | 1.0000              |
| chal1-figma4      | 396      | 0.9975            | 1.0000              |
| tag2-figma4-3     | 530      | 1.0000            | 1.0000              |
| tag2-figma4-3-div | 471      | 0.9809            | 0.9915              |
| tag2-figma5-2     | 296      | 1.0000            | 1.0000              |
| tag2-figma5-2-div | 280      | 0.9786            | 0.9964              |
| **total**         | **2371** | **0.9836**        | **0.9979**          |

Thirty-nine gold partners are dropped today. **Thirty-five of them disagree about family**, three
name a right node with no area, and exactly one is dropped inside its own family — so the keep-8 cut
itself is almost innocent, and the family point accounts for nine tenths of the loss. 437 of the
2371 gold pairs, 18%, disagree about family, which is the population the flat point excludes
outright; on `chal1-figma-div` it is 40 of 130, and sixteen of those forty lose their seat.

On `chal1-figma3` the single dropped gold partner is `0:49`, the `LOGO` text layer, whose page
partner is the `<a>` the logo sits in — a `container`. That is the whole thesis of this document in
one link, and it is the link the new assertion in `test/it/corpus-bench.it.test.ts` holds.

## The brief's five candidate causes, adjudicated

- **"the keep-8 cut happens on an order that is not the final score"** — true, and not the cause.
  The cut is on `near + dice + family` with every coefficient an implicit 1, while the scorer that
  follows reads six fitted weights in which geometry earns 3.16 to 5.33 nats and family 0.38 to 0.98.
  But correcting the coefficient to its measured value is inert (`docs/design-family-weight-measured-2026-12-22.md`)
  because the exclusion is categorical, not marginal.
- **"`scale` makes 3.1px and 300px closer together than they look"** — refuted. `measureSpread` is
  the square root of the median box area, 65.0px on `/pricing-01@1440` and 85.1px on
  `/pricing-02@375`, so `near` is sharply discriminating over exactly the range in question: 0.9547
  at 3.1px against 0.1769 at 302px. Geometry separates these candidates perfectly well. It is simply
  never asked.
- **"`dice` being 0 for both sides flattens the ranking so ties break arbitrarily"** — refuted as
  stated. `dice` is 0 for all 61 and all 72 candidates of the two failing nodes, so it is a constant
  and flattens nothing; the order inside each family class is a strict geometric order with no ties
  at all. What the silenced text term does is narrower and worth stating in its own words: it is the
  only term that could have let a disagreeing candidate outrank an agreeing one, and it cannot.
- **"candidates are generated from a traversal that never proposes this pair"** — refuted. Both
  pairs are proposed, scored and ranked — 35th of 61 and 39th of 72, reproduced here to the digit —
  and then cut. The construction does have a one-sided shape worth knowing (`forwards` is best-eight
  per design node; `backwards` is only the inverse of that map, so no page node ever runs a ballot of
  its own), but symmetry would not help: a reverse ballot would be filled by the same lexicographic
  rule.
- **something else** — this document. The family point is not merely too large; it is at least as
  large as the entire range of every other term the shortlist reads, which turns a sum into a
  precedence.

## The change this diagnosis points at, measured on both instruments

If the defect is that one categorical term consumes the whole ballot, the repair is that it may not:
run the existing `keepBest` once per family-agreement class and union the two. It invents no number —
it reuses `keep` — and it is a strict superset of today's candidate set, so nothing a ballot holds
today is displaced.

```ts
const agreesOnFamily = (left: Sided, right: Sided) => left.placement.family === right.placement.family

const keepBestOfEachFamily = (input: {
  readonly from: Sided
  readonly against: readonly Sided[]
  readonly keep: number
  readonly scale: number
}) => [
  ...keepBest({...input, against: input.against.filter((other) => agreesOnFamily(input.from, other))}),
  ...keepBest({...input, against: input.against.filter((other) => !agreesOnFamily(input.from, other))}),
]
```

|                                                   | false | real  | wrong node | ambiguous | unaccounted | suite      |
| ------------------------------------------------- | ----- | ----- | ---------- | --------- | ----------- | ---------- |
| base `63564e1e5f`                                 | 8     | 83/85 | 0          | 7         | 0           | 367 pass   |
| A: no family term in the shortlist                | 3     | 83/85 | 0          | 2         | 4           | 5 fail     |
| B: the nearest candidate always keeps a seat      | 5     | 83/85 | 0          | 2         | 4           | 4 fail     |
| the measured point, `FAMILY_AGREES` 0.125 or 0.23 | 4     | 83/85 | 0          | 2         | 4           | 4 fail     |
| **best of each family**                           | **4** | 83/85 | 0          | 2         | 4           | **3 fail** |

It reaches the best grade any shortlist change has reached, and it is **the first one that costs no
falsifiable channel**. The thesis suite is fully green: all twelve channels of
`figma3-tagged-nodes` still move at the node that moved — `align` at node 7 included, which `A` and
the measured point both blind — `figma4-tagged-nodes` departs nowhere on an undeviated page, every
locality assertion holds, and `design-print`'s nearness knob still separates
`intersection-over-union`, which `B` costs. Candidates per left node rise from 8 to 14.3–16.0, so
the scorer does about 1.8 times the work.

Its three reds are the three a person already owns:

1. the grade ratchet, on the **four escape findings nobody has judged** — `violated`, observed
   `oklch(0.205 0 0)`, at `src/components/ui/badge.tsx:35` and `src/components/ui/button.tsx:51`.
   These are item 2 of `docs/design-pairing-shortlist-2026-12-22.md`'s list, unchanged: the same
   statements the tool makes today, arriving at the node that renders them;
2. `graded-playground`, reading real 80 against 85. This is the instrument's
   `real + ambiguous - ambiguousFalse` defect: five ambiguous findings stop being reported and the
   judgement's whole false count is subtracted from the two that survive, which this run states out
   loud by reconciling "the remaining **-3** inside its real total". Per label the arithmetic is the
   opposite, and `docs/design-pairing-shortlist-2026-12-22.md` §B.1 already works it through;
3. `live-pair`, which records `tentative 57` for the recorded live pair and reads 47 — with `edges`
   held at 156, so ten pairs moved from tentative to matched and none was lost.

So the answer to the brief's second half is: a change exists, it is three lines, it is measured on
gold as well as on judgement, and it is still blocked behind the same two person-decisions. It no
longer waits on a third. The `align` blindness that
`docs/design-family-weight-measured-2026-12-22.md` left unexplained is now accounted for: it is not
a property of admitting a geometrically-nearest partner, as that document suspected, but of
_displacing_ a family-agreeing one to do it. A shortlist that adds a stratum instead of reweighting
one keeps the channel.

## What this changes

`src/pairing/candidates.ts` is unchanged. The measurement lands as this document and as three
assertions in `test/it/corpus-bench.it.test.ts`, which hold, on `chal1-figma3`, that no seat crosses
a family, that the shortlist therefore does not reach every gold partner, and that no gold partner
it drops is one the two sides agree about. All three fail under the change above — the first reads
328 where it asks for 0 — so the day this construction changes, this document is contradicted by the
suite rather than left to rot beside it.

## Reproducing

For the invariant: in `keepBest`, before the slice, count the candidates whose family agrees with
the left node's, print it beside the seats taken and the number of agreeing candidates available,
and run `pnpm run grade` and a loop over `loadCorpus()`. For the recall table: the four lines
`measurePage` already runs — `nearestCandidates` at `CANDIDATES_KEPT`, the reachable set of
`left|right` keys, and the share of `page.gold` inside it — once per page of `loadCorpus()`, under
each construction. Both are about forty lines together and neither needs the grade.
