# A family guess outranks a box that matches to 3px, and no change to the score is safe today

Date: 2026-12-22. Base: `feat/design-experimental-skeleton` at `b1bbfd8ee8`. Measured on
`fix/geometry-outranks-a-family-guess`, which measured the shortlist, measured four changes to it,
and landed none of them. The measurement is the result: the two mispairings the live audit found
are both shortlist exclusions, their cause is a single unmeasured constant, and every repair that
removes them also removes five findings the judgement left ambiguous and surfaces six the
judgement never saw. A person has to judge those before any of it can land.

## The two failures are one failure

`~/.claude/inbox/dxwrong/report.md` §1 settled that the two `paint` findings calling the arrow
button white are false from the pairing rather than the fill read, and left two possibilities open:
a true partner that never reaches the candidate list, or one that reaches it and is beaten on the
vote. Both named nodes are the first.

The numbers come from `nearestCandidates` itself, instrumented to print every candidate's `near`,
`dice` and `family` contribution for a named left node while `pnpm run grade` asks the four
playground pairs through the tools. `measurePromise` is `near + dice + family`, `near` is
`1 / (1 + centreDistance / scale)` and so can never exceed 1, `dice` is bigram overlap of the two
nodes' own text, and `family` is a flat 1 when the two placements agree.

| left node                   | its true partner                      | centre apart | `near` | `dice` | `family` | promise | rank     | kept of |
| --------------------------- | ------------------------------------- | ------------ | ------ | ------ | -------- | ------- | -------- | ------- |
| `2540:7864` 189x48 instance | `…/kftRZQ/U9Vf8Q` `<button>` 193.7x48 | 3.1px        | 0.9547 | 0      | 0        | 0.9547  | 35 of 61 | 8       |
| `2682:18698` 67x28 Badge    | `…/BmxVsQ/yvRjUw` `<span>` 70.6x30    | 1.1px        | 0.9870 | 0      | 0        | 0.9870  | 39 of 72 | 8       |

Both partners are the geometrically best candidate on the page, by centre distance and by box size
together, and both lose their seat to the single family point. What takes the seats instead:

- for `2540:7864`, eight `container` elements with centres 35.8px to 302.4px away, promise 1.1769
  to 1.6449, the pill's own `<span>` arrow among them at 74.2px — the 40x40 span the live audit
  caught the instance paired to;
- for `2682:18698`, the `<header>` at 1280x142, 57px away and 97 times the area, promise 1.5990,
  which is the pair the audit reports as the badge geometry on the badge's wrapper.

The design side cannot answer with text, either: a FOM `instance` or `frame` carries no text of its
own — the words live in a `text` child — so `dice` is 0 for every candidate of both nodes, and the
page's DOM reader calls any element with its own text `text`. The `<button>` holding
`Let's Collaborate` and the `<span>` holding `Beginner` are `text`, and nothing a container states
can agree with them.

## Where the weight came from

The scorer's six weights are measured. `readWeights` in `src/pairing/weights.ts` takes the log
ratio of each term's agreement over its candidates to its agreement on random pairs, so a term that
says nothing earns nothing. The shortlist's family point is not one of them: `FAMILY_AGREES = 1` in
`src/pairing/candidates.ts` arrived in `c568153941`, _the four pairing services, with every weight
it can measure_, and is the one weight in that commit that was never measured. It is worth more
than the whole of `near`, which is bounded by 1 and reaches 0.98 only for boxes that sit on top of
each other.

## The four changes, each measured through the tools

`pnpm run grade` asks `design_get` and `design_check` for all four pairs and scores them against
`test/fixtures/graded/playground-2026-12-22.json`. `pnpm vitest run` is the second instrument, and
the thesis suite's locality assertions are what a pairing change breaks.

|                                                                      | false | real  | wrong node | ambiguous | unaccounted | suite    |
| -------------------------------------------------------------------- | ----- | ----- | ---------- | --------- | ----------- | -------- |
| base `b1bbfd8ee8`                                                    | 8     | 83/85 | 0          | 7         | 0           | 367 pass |
| A: no family term in the shortlist                                   | **3** | 83/85 | 0          | 2         | 4           | 5 fail   |
| B: the nearest candidate always keeps a seat                         | **5** | 83/85 | 0          | 2         | 4           | 4 fail   |
| C: a FOM node holding a text child reads `text`                      | 7     | 83/85 | **2**      | 3         | 2           | not run  |
| D: either side reads `text` only when it holds text and nothing else | 8     | 83/85 | 0          | 1         | 1           | not run  |

**A, deleting the term, is the smallest diff and the worst answer.** It buys five false findings and
breaks the thesis where it matters: `figma4-tagged-nodes` departs in five places on an undeviated
page, so four channels lose their baseline, and the `align` channel goes blind at node 7. A
shortlist that ranks on centre distance alone keeps the wrong eight elsewhere.

**C and D answer the brief's second question and the answer is no.** Teaching the family comparison
that a container may hold only text — on the design side alone (C), or symmetrically so that a
node reads `text` only when it holds text and no element children (D) — either regresses wrong node
from 0 to 2 or buys nothing. The two sides' conventions can be made to agree; it does not help.

**B is the only change that improves the answer without breaking locality, and it still cannot
land.** Keeping the geometrically nearest candidate on every ballot, whatever its family, adds one
candidate for 33 left nodes out of several hundred, pairs `2540:7864` to the `<button>` and
`2682:18698` to the `<span>`, and takes false from 8 to 5. It costs four things:

1. **Five of the seven ambiguous findings stop being reported**, and the grade reads that as real
   falling from 85 to 80. Per label the arithmetic is the opposite: `/pricing-01@1440`'s ambiguous
   label holds three members and counts two false, and B removes exactly `2540:7864` and
   `2540:7871`, the two arrow-button paints the label's own prose names as _the dark-circle paints
   at pricing-01.tsx:61_, keeping `2547:17601`; `/pricing-01@375`'s label holds four and counts
   three false, and B removes three, keeping `2547:17647`. In both labels B removes exactly as many
   as the document counts false and keeps exactly the member its prose points at as real. The grade
   cannot see that, because `real + ambiguous - ambiguousFalse` subtracts the judgement's whole
   false count from the ambiguous findings that survive, so every ambiguous finding a fix removes
   reads as a real one lost. That formula is a reporting defect of the instrument, not evidence
   about this change, and it is why the trade is recorded here rather than argued through.
2. **Six findings nobody has judged are reported**, four causes over the four pairs: `escape`
   `violated` at `src/components/ui/badge.tsx:35` and `src/components/ui/button.tsx:51`, observed
   `oklch(0.205 0 0)`. These are the cause-D findings of `~/.claude/inbox/dxfalse/report.md`
   arriving at the badge and the button instead of at `src/components/ui/separator.tsx:12` — the
   same statements, correctly placed. A finding nobody has judged is not a pass, so the ratchet
   refuses them until a person labels them.
3. **A knob stops being falsifiable.** `design-print.it.test.ts` asserts that swapping the nearness
   strategy to `intersection-over-union` moves the printed score. Under B both strategies read
   `0.9144144144144144` on `/chal1-figma`: forcing the nearest box onto every ballot decides the
   pairing before the nearness slot gets to. A change that makes a channel unable to fail is worse
   than the finding it buys.
4. `live-pair.it.test.ts` records `tentative 57` for the recorded live pair and reads 47.

## What a person has to decide, in order

1. Relabel the two ambiguous groups by root cause. `~/.claude/inbox/dxwrong/report.md` §1 already
   establishes that the arrow-button members are false from the pairing; writing that into the
   judgement is what lets a pairing fix be scored.
2. Judge the six escape findings at `badge.tsx:35` and `button.tsx:51`. They are the colour claims
   the tool already makes, at the node that renders them.
3. Decide whether the shortlist may let geometry veto a family disagreement at all, knowing it costs
   the nearness slot its one measured channel. If it may, the recall rule belongs where the
   nearness strategy is chosen, not in front of it.

Until 1 and 2 are done, the shortlist stays as it is and the two mispairings the audit found stay
in the answer. That is the state this document records.

## Reproducing the candidate tables

`measurePromise` is twenty lines from the tables above: map every placed node of the page side over
`near`, `dice` and `family` for one named design node, sort by promise, and print the first rows
beside `CANDIDATES_KEPT`, which is 8. Instrumenting `keepBest` and running `pnpm run grade` prints
them against the trees the tools actually settle, which is the only version worth reading — the
boxes depend on the width the page was measured at.
