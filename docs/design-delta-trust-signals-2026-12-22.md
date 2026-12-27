# What the edge's confidence buys, and the seven findings no rule can split

Date: 2026-12-22. Base: `feat/design-experimental-skeleton`. Measured on
`fix/a-delta-reads-the-edge-it-stands-on`, which built the rule the playground document proposed,
found it wrong, measured the alternatives, and landed the one the ratchet accepts. A reading is
now stated as a verdict only where the pair it was taken against carries a confidence of at least
`MEASURED_BAND.scored`, which is **0.77**; below it the departure says `unconfident`, keeps its
reading and reaches no verdict beyond advisory.

## What landed, against the ratchet

`test/fixtures/graded/ratchet.json` states the bar: real may never fall, false may never rise,
unaccounted may never exceed zero. Wrong node is recorded and not gated, because a wrong-node
finding that stops being reported may have been fixed or lost and only a person can say which.

|        | findings | real   | wrong node | false  | unaccounted |
| ------ | -------- | ------ | ---------- | ------ | ----------- |
| before | 111      | 83     | 3          | 18     | 0           |
| after  | 104      | **83** | **2**      | **12** | 0           |

Real holds, false falls by six, unaccounted stays at zero. All forty corpus channel-target pairs,
all twelve repeated-cards departures and the six predictions are unchanged.

**The cost, stated plainly.** One of the three wrong-node findings is no longer reported:
`2682:18698` `pad` at `/pricing-02@1440`, which stands on a carried level-1 edge at confidence
0.5162 and margin 0.0420. It is a loss rather than a fix — the departure it names is real and the
page node it named was the wrong one, and the floor silences it along with the mispairing it rode
in on. It was traded for six false findings. Prediction 6, badge and card geometry, still reads
`wrong-node` on its other evidence. This is exactly the case the ratchet declines to judge, so it
is recorded here rather than counted as a win.

## The question this answers

`docs/design-playground-false-findings-2026-12-22.md` established that 23 of the 27 false findings
of the graded playground run rest on a pair the tool had already marked weak, and proposed
`matched && (equivalent || margin >= 0.5)`, fitted to the playground's own margins. That rule was
built and it failed: it silenced five channels of the thesis suite and cost three real findings.
What follows is the measurement that replaced it.

## What the proposed rule did

Built and measured, it silenced five channels of the thesis suite, each asserting `violated` at a
node it deviated and reading `advisory` instead — **retext, gap, font size, fill, paint** — and cut
the repeated-cards departures from 12 to 2. It was reverted.

## The measurement

Two populations, each read from the store its run wrote, for the `fom-dom` edge the delta stands
on.

**The graded playground**: all 115 findings of the four pairs, each carrying the label a person
wrote in `test/fixtures/graded/playground-2026-12-22.json`.

| label      | n   | margin           | confidence           | state                    | relation                  | cover level             |
| ---------- | --- | ---------------- | -------------------- | ------------------------ | ------------------------- | ----------------------- |
| real       | 83  | 0.1247 .. 0.7926 | **0.9933 .. 1.0000** | 80 matched, 3 tentative  | 76 equivalent, 7 contains | 76 none, 7 at 0         |
| false      | 22  | 0.0000 .. 0.3691 | **0.4825 .. 0.9927** | 11 matched, 11 tentative | 8 equivalent, 14 part-of  | 8 none, 3 at 0, 11 at 1 |
| wrong-node | 3   | 0.0420 .. 0.2922 | 0.5162 .. 0.7821     | 2 matched, 1 tentative   | 3 part-of                 | 3 at 1                  |
| ambiguous  | 7   | 0.0061 .. 0.3366 | 0.7759 .. 0.8711     | 1 matched, 6 tentative   | 2 equivalent, 5 part-of   | 2 none, 2 at 0, 3 at 1  |

**The thesis corpus**: the 40 channel-target pairs the suite asserts a verdict at, across
`/chal1-figma3`, `/chal1-figma`, `/chal1-figma4`, `/tag2-figma4-3-div` and the recorded live pair,
plus the 12 repeated-cards departures.

|             | the 40 asserted channel pairs                   |
| ----------- | ----------------------------------------------- |
| margin      | **0.0000 .. 0.8380**                            |
| confidence  | **0.9627 .. 1.0000**                            |
| state       | `matched` and `tentative` — 12 of 40 tentative  |
| relation    | `equivalent`, `contains` and `part-of`          |
| cover level | 28 none, 8 at level 0, **4 carried at level 1** |

The five channels the rule broke, and the lowest-margin pairs anywhere:

| channel                              | target               | state     | relation   | confidence | margin     | level         |
| ------------------------------------ | -------------------- | --------- | ---------- | ---------- | ---------- | ------------- |
| fill                                 | `/tag2-figma4-3-div` | tentative | contains   | 0.9994     | **0.0000** | 0             |
| padding, gap, fill, flow, painted-by | `/pricing` live      | tentative | equivalent | 0.9943     | **0.0007** | none          |
| fill                                 | `/chal1-figma3`      | tentative | contains   | 0.9961     | **0.0032** | 0             |
| effect                               | `/chal1-figma4`      | tentative | equivalent | 0.9959     | **0.0909** | none          |
| retext, font size, paint             | `/chal1-figma3`      | tentative | contains   | 0.9698     | **0.0912** | 0             |
| align                                | `/chal1-figma3`      | tentative | equivalent | 0.9954     | 0.0935     | none          |
| media                                | `/tag2-figma4-3-div` | matched   | part-of    | 0.9985     | 0.2300     | **1 carried** |
| stroke                               | `/chal1-figma4`      | matched   | part-of    | 0.9627     | 0.5725     | **1 carried** |

## Every candidate rule, and what it costs

Over the 83 labelled-real playground findings, the 40 channel pairs and the 12 repeated-cards
departures:

| rule                                                                  | real kept | channel pairs | repeated cards | false kept |
| --------------------------------------------------------------------- | --------- | ------------- | -------------- | ---------- |
| **the rule that was built** (`equivalent >= 0.2`, else join `>= 0.5`) | **80/83** | **24/40**     | **2/12**       | 3/22       |
| `state === 'matched'`                                                 | **80/83** | **28/40**     | **5/12**       | 11/22      |
| drop carried edges (cover level 1)                                    | 83/83     | **36/40**     | **5/12**       | 11/22      |
| drop every cover row (level 0 or 1)                                   | **76/83** | **28/40**     | **2/12**       | 8/22       |
| `margin >= 0.0001`                                                    | 83/83     | **39/40**     | 12/12          | 19/22      |
| `margin >= 0.13`                                                      | **82/83** | **28/40**     | **9/12**       | 14/22      |
| `margin >= 0.2`                                                       | **80/83** | **28/40**     | **5/12**       | 11/22      |
| `confidence >= 0.9933` (the perfect playground cut)                   | 83/83     | **33/40**     | **11/12**      | **0/22**   |

- **Margin does not separate it.** A true finding sits at margin 0.0000 and the widest false one at
  0.3691. The orderings are inverted, not merely overlapping, and the gentlest non-trivial floor,
  `0.0001`, already costs a channel.
- **State does not separate it.** Twelve of the forty channel pairs are `tentative`, including all
  five the rule broke. With `mint` at 1, `state === 'matched'` _is_ `margin >= 0.2`.
- **Cover level is the one field no real finding crosses — and the corpus still refuses it.** Not
  one of the 83 real playground findings sits on a carried level-1 edge, and 11 of the 22 false ones
  do. But four channels —
  `stroke`, `painted-by`, `control`, `media` — are asserted at a carried level-1 edge, at margins
  0.2300 to 0.7684, and seven of the twelve repeated-cards departures sit on carried edges. A
  carried edge whose anchor is elsewhere does carry a true verdict here.
- **A per-relation threshold does not exist.** A true `contains` reaches down to 0.0000 and a true
  carried `part-of` to 0.0797, while a false `part-of` reaches 0.3691.
- **Confidence separates the playground perfectly and the corpus refutes it.** Real starts at
  0.9933 and false stops at 0.9927 — a gap 0.0006 wide. But four corpus channel pairs sit at
  0.9627 to 0.9698, so any floor that keeps them must sit below 0.9627, where six false findings
  survive. This is exactly the objection the playground document raised on principle:
  `readConfidence(total) = 1 - e^(-total)` is a function of absolute score, so "the confidence of a
  true finding" is not a stable quantity across pages — 0.9933 on the playground, 0.9627 on the
  corpus.

## The frontier, measured with `pnpm run grade`

Both points keep every one of the 40 channel pairs and all 12 repeated-cards departures, and leave
the six predictions unchanged. Measured before the colour-notation floor landed upstream, so the
false counts are against 27 rather than against the 18 the ratchet then recorded:

|                                                      | findings | real      | wrong node | false |
| ---------------------------------------------------- | -------- | --------- | ---------- | ----- |
| base at the time                                     | 115      | 85/85     | 3/3        | 27/27 |
| **A — `confidence >= 0.77`, which landed**           | 108      | **85/85** | 2/3        | 21/27 |
| B — `confidence >= 0.99`, or `>= 0.9` on a cover row | 87       | 83/85     | 0/3        | 4/27  |

**A is the one the ratchet accepts.** B buys 17 more false findings by giving up two real ones and
every wrong-node one, which is the trade the ratchet exists to refuse, and it does it on a floor of
0.99 against a corpus whose lowest true channel pair sits at 0.9627 — 0.0027 of headroom on a
quantity that is a function of node size. A sits at 0.77, which is 0.19 clear of that same pair,
and that headroom is the reason to prefer it quite apart from the counts.

## What is still open

The seven ambiguous findings remain the blocker and no rule can split them, which is why false
stops at 12 rather than falling further. In order:

1. **Fix the pairing rather than filter the check.** `MEASURED_TOLERANCES.asymmetry.missingCost`
   at 3 makes refusing a pair cheap to avoid; the playground document names it as the knob that
   would let a design node with no counterpart orphan instead of taking an ancestor. A node that
   orphans emits no delta, so no threshold is needed and no true finding is at risk.
2. **Split the seven ambiguous findings.** They are the whole of the gap between the two bars. A
   person naming which 2 of the 7 are real would tell us whether any rule can reach `real 85,
   false < 10`, which no amount of tuning can establish from here.
3. **Geometric agreement, which the edge does not carry.** Every false finding in the playground
   table has design and page boxes that disagree grossly — 67x28 against 1280x142 — while the true
   ones agree to a few pixels. That is a containment term in the scorer or a box comparison the
   check makes for itself. It was not measured here, and it is not free: the `retext`, `font size`
   and `paint` channels of `/chal1-figma3` are asserted at a page node that is a marked-up fragment
   of the text run the design states, so their boxes disagree too.

What should not ship is a threshold on margin, state, relation or cover level. On the numbers
above, every one of them costs either real findings on the playground or channels on the corpus,
and the cheapest of them still silences four channel pairs and seven of the twelve repeated-cards
departures. Confidence is the only field of the five that buys anything at all, and what it buys
is bounded by the seven findings above, not by where its floor is set.
