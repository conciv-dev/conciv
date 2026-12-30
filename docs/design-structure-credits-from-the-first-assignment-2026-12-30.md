# `structure` credits a paired parent, from the first assignment, and says so

The fifteenth acceptance run's I1 states that `terms.structure` "reads **0 on every leaf ballot of
the page**", and names the term as a documented field that is not true of itself. **That claim is
true of the blog page and false of the corpus.** Counted over the stored corpus at a pinned cutoff,
**18,770 leaf ballots carry `terms.structure > 0`, across 452 revisions** — 18,636 of them at exactly
`0.5`, which for a design leaf is full credit for a paired parent and nothing else. The term is not
dead on leaves, and the general claim in that record is wrong.

Neither horn of the brief this lane was given holds. The brief said: "either it never gives that
credit, or the documentation describes something the term does not do. Both are defects, and they
need different fixes." Measured, it is neither. **The term gives the credit, and the documentation
says exactly when it gives it.** No code and no documentation changed on this branch; this record is
what the measurement found, so the next lane does not rebuild it.

## The corpus and the cutoff

The store is a SQLite database at
`~/Library/Application Support/conciv/state/plugin-storage/<design-experimental>/store/mapping.db`.
It was copied before being read and the copy alone was queried and indexed; the real store was never
written. **The cutoff is `revision <= 1006`**, the highest ballot revision present when the copy was
taken on 2026-12-30, named here because other lanes write the store while this one reads it.

Within it: 456,051 ballot rows over 803 revisions. 374,841 are `fom-dom`, the kind the `structure`
term is computed for; the other 81,210 are `fom-src` and carry no `structure` key at all.

A design-side **leaf** is a `fom` object whose key is no other `fom` object's `parent_key` at the
same revision, read from `observations`.

## 1. The term is live on leaves

| ballots (`fom-dom`, `revision <= 1006`) | rows    | `structure > 0` | highest |
| --------------------------------------- | ------- | --------------- | ------- |
| the design node is a leaf               | 165,103 | **18,770**      | 0.5     |
| the design node is a parent             | 209,738 | 82,779          | 1       |

783 revisions carry `fom-dom` leaf ballots; **452 of them carry at least one credited leaf ballot**.

The positive leaf values are only three:

| `terms.structure` on a leaf | rows   | what it is                                         |
| --------------------------- | ------ | -------------------------------------------------- |
| `0.5`                       | 18,636 | `settledAbove = 1`, full credit, no wrapper charge |
| `0.458333…`                 | 87     | full credit less one wrapper over six children     |
| `0.25`                      | 47     | full credit less one wrapper over one child        |

That set is what the formula predicts and is itself the proof. For a design leaf `below.shared` is
`0` and `reachable` is `max(1, min(0, right)) = 1`, so
`structure = (0 + settledAbove) / (1 + 1) = settledAbove / 2` and nothing else can move it. A leaf
reading `0.5` read `settledAbove = 1`, which is `parentCredit` returning `SETTLED` — the credit for a
paired parent, on a leaf, 18,636 times.

The direct-child case is also already pinned by a test that predates this lane:
`packages/plugins/design-experimental/test/unit/wrappers.unit.test.ts:87`, which asserts
`credit({nesting: direct, from: 'k1'})` is `1`.

## 2. What the zeros actually are

Grouping leaf ballots whose page candidate is a **direct child of the design parent's own seat**, by
how that parent edge came to be seated:

| the parent edge's `reason` | child-of-seat leaf ballots | credited |
| -------------------------- | -------------------------- | -------- |
| `vote`                     | 21,922                     | 18,246   |
| `carried`                  | 2,363                      | 440      |
| **`residue`**              | **3,295**                  | **0**    |

Not one leaf ballot under a `residue`-seated parent is credited, anywhere in the corpus. That is the
whole of the blog page's zero, and it is mechanical:

- `readAbove` (`packages/plugins/design-experimental/src/pairing/measured.ts:305`) is built from
  `blind.value.edges` — the bare first assignment.
- `coverResidue` (`packages/plugins/design-experimental/src/pairing/cover.ts:365`) runs **after both
  solves**, on what the second one refused.
- So a parent seated only by residue is absent from `above`, `context.parent` is `null`, the scorer
  takes `settledAbove = NOT_SETTLED`, and a leaf's `structure` can only be `0`.

At revision 955, the one the run's I1 reads from, **20 of the 25 `fom-dom` edges are `reason:
residue`**, the three dates' parents `2682:18089`, `2682:18095` and `2821:4396` among them. The same
mechanism explains the parent numbers that record quotes: `2682:18089` reads `0.6667`, which is
`(shared 2 + 0) / (reachable 2 + 1)` — it has no parent credit either, because its own parent
`2682:18086` is also `residue`.

The split is visible per revision rather than smeared across the corpus. Revisions where every
child-of-seat leaf ballot is credited sit next to revisions where none is:

```
revision  child-of-seat leaf ballots  credited
945        31                          31
946        31                          31
959        31                          31
947        24                           0
955        19                           0
973        24                           0
```

## 3. The documentation is exact

`packages/plugins/design-experimental/skills/design/references/rows.md:60`:

> `terms.structure` uses **the first assignment** to count paired descendants and give credit for a
> paired parent.

The run's I1 quotes this as "give credit for a paired parent" and drops the qualifier that decides
the case. The first assignment is `blind`. A parent seated by residue was never in it. The sentence
and the measurement agree.

The cover stage's own parent credit is documented separately and is just as precise.
`rows.md:52` and `cover.ts:508` both say a newly paired parent can count "toward the design refusal
**price**" — price, not margin. `seatWithParentSupport` only ever sees `pending` mutuals, and a
`crowded` refusal never becomes one: `readMutual` applies the same `band.margin` that refused it, and
`offered.refused` drops `crowdedAt` before the cover stage runs at all. So neither mechanism was ever
going to reach these three nodes, and neither claims it would.

## 4. What closing it would require, and why this lane did not

Closing it means **feeding `above`, `claimed` and `settled` from a completed first assignment —
`blind` plus its own residue cover — rather than from the bare solver output.** That is the cause,
stated at the level it lives at. It is not a change to `structure`, to `parentCredit`, or to any
documented sentence.

**This lane did not make that change.** It is a scoring widening of precisely the shape that has now
refuted three lanes in this package, and the measure that refuted them is net seats, which this lane
did not measure for it. Read
[`docs/design-a-graphic-as-one-unit-is-refuted-2026-12-29.md`](design-a-graphic-as-one-unit-is-refuted-2026-12-29.md)
before building it: that proposal was reasoned the same way, was built, and **lost 26 design-node
seats across 24 frames of 12 sections while gaining none on the section that motivated it.** Whoever
takes this on owes a before-and-after seat count over the corpus, not a mechanism.

What can be said about the three dates is bounded and is stated as such. Rebuilding `readMargin` from
revision 955's stored ballots for `2682:18090` gives best `8.47206638417761`, runner-up
`7.0952101829532` and a margin of `0.16251716391125315` — **identical to the `refused_margin` the
store holds for that orphan**, which is what makes the reconstruction trustworthy. Adding `0.5` to
the two candidates that are children of the parent's seat moves the margin to `0.2091888446717557`
against `band.margin` of `0.2`. It clears, by `0.0092`. That is one node's arithmetic on stored
ballots and **nothing more: a parent present in the first assignment changes every node's score, so
whether the three dates seat in a real solve is reasoned, not measured.**

## What the fifteenth run's record should have said

`docs/design-the-blog-section-is-built-from-its-design-2026-12-29.md` is a record of what that run
measured and is not edited by this one. Read next to it, its I1 should be read as follows.

The heading claim, "`terms.structure` … reads **0 on every leaf ballot of the page**", is correct as
written and was wrongly generalised. The page is not the corpus: the term reads non-zero on 18,770
leaf ballots across 452 revisions, and the finding's framing of a documented field that is not true
of itself does not hold. The check that record could not rule out — "`terms.structure` is simply not
defined for a leaf, so 0 is correct" — is answered: it is defined for a leaf, it is `settledAbove / 2`,
and it is routinely `0.5`.

What survives of I1 is the consequence, and it survives intact. Six accounting units are left
unseated, the word `crowded` is the right word, the geometry does point at the right element, and the
three parents are seated in the final mapping. The cause is that they are seated by `residue`, after
both solves, so the score that refused the dates could not see them. That is a defect of when the
structural facts are gathered, not of the term that reads them.
