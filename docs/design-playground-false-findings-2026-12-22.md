# Why each of the 27 false findings is false

Date: 2026-12-22. Base: `feat/design-experimental-skeleton` at `8e31da642b`, judged on
`test/why-each-false-finding-is-false`. No product code was changed. The judgement of record for which findings
are false is `docs/design-playground-measured-2026-12-22.md`; this document establishes the cause of each.

## The verdict

**All 27 are tuning and wiring. None is modelling.** Twenty-three rest on a pair the tool itself already marked as
weak — `state: tentative`, or a cover join whose `relation` is `part-of`/`contains` rather than `equivalent` — and
the delta machine reads every `fom-dom` edge as an equivalence regardless. Four rest on one tolerance:
`MEASURED_TOLERANCES.color.flatAreaDeltaE2000` is 1 ΔE, and the Figma kit's Tailwind v3 hex for `blue-500` sits
1.65 ΔE from the app's Tailwind v4 `oklch` for the same token, `teal-400` 2.20 ΔE, so the tool declares that the
project "names no color token" for a colour the project names. Both causes are local, named below, and neither
needs a reader to be narrowed or deleted.

The modelling bucket is empty **of these 27**. That is not the same as saying there is no modelling work: the three
_missed_ departures in the measured document — typeface, radius, fixed columns on mobile — are vocabulary, and the
hypotheses about what a design cannot state are tested against the 27 in the last section and all six come back
unsupported for the false positives. The remaining work on precision is an afternoon of knobs. The remaining work
on recall is not, and it is a different question.

## How this was established

The deltas of a run are not persisted, and the design document for file `OeGlUQ32uOTCQS1uxqMzTL` was never cached
(`designs` holds rows only for the earlier `YEMLsU38sLNpNXfJbUQmmj`, which is also why `served.read` was `fresh`
with `age: 0` on all eight calls). So each finding was traced through what the store does hold for revisions 8, 9,
10 and 11 — the four runs of the measured document — namely `edges` (the pair, its `state`, `relation`,
`confidence`, `margin` and `reason`), `ballots` (every candidate that was scored and which won), `observations`
(each side's name, parent and box per revision) and `runs`/`readings` (probes and what went unserved). The live
store was copied and queried read-only; nothing was written to it.

Two facts fall straight out of that and carry most of the explanation.

**A box comparison separates the true findings from the false ones cleanly.** For a pair the tool got right, the
design node's box and the page node's box agree to a few pixels. For every false finding, they do not:

| design node  | design name     | design box | page box | state     | margin | relation   | carries        |
| ------------ | --------------- | ---------- | -------- | --------- | ------ | ---------- | -------------- |
| `2756:9453`  | Pick the plan…  | 368x96     | 368x96   | matched   | 0.744  | contains   | a TRUE finding |
| `2364:378`   | Frame 198       | 279x192    | 273x184  | matched   | 0.338  | equivalent | a TRUE finding |
| `2547:17696` | SEO optimizat…  | text       | text     | matched   | 0.776  | equivalent | a TRUE finding |
| `2259:14370` | Frame 199       | 1152x592   | 1440x949 | tentative | 0.000  | equivalent | false          |
| `2277:14560` | Frame 342       | 1152x320   | 1440x670 | tentative | 0.000  | equivalent | false          |
| `2359:90`    | Frame 20873281… | 343x1144   | 375x1376 | tentative | 0.000  | equivalent | false          |
| `2682:18580` | Badge           | 67x28      | 1280x142 | tentative | 0.003  | part-of    | false          |
| `2682:18660` | Badge           | 67x28      | 40x40    | tentative | 0.006  | part-of    | false          |
| `2547:18030` | Buttons         | 304x48     | 298x184  | tentative | 0.054  | part-of    | false          |
| `2540:7864`  | Advance Round…  | 189x48     | 40x40    | tentative | 0.126  | part-of    | false          |
| `2547:17620` | Badge           | 46x28      | 228x82   | tentative | 0.187  | part-of    | false          |
| `2547:18051` | Buttons         | 304x48     | 302x1    | matched   | 0.320  | part-of    | false          |
| `2682:18697` | Frame 7         | 1152x28    | 1280x142 | matched   | 0.349  | part-of    | false          |
| `2547:18323` | Buttons         | 279x48     | 277x1    | matched   | 0.217  | part-of    | false          |
| `2682:18734` | Badge           | 67x28      | 277x1    | matched   | 0.369  | part-of    | false          |

A design Badge 67 by 28 is being read against a 40 by 40 dark circle and against a 1px separator. A design wrapper
1152 wide is being read against the 1440-wide page root. The page observations in the measured document are right
because they are observations of the page; it is the design side of each row that belongs to a different element.

**The tool already knows.** Every one of those rows is either `tentative` — the stabiliser's own word for "this
pair did not separate from its runner-up" — or carries a `relation` of `part-of` or `contains`, which is the edge
cover's own word for "this is not an equivalence, one of these covers the other". The information needed to
suppress all 23 is already on the edge and the departure never consults it.

## The table of 27

The measured document counts 7 false on `/pricing-02` @1440, 5 on `/pricing-02` @375, 7 on `/pricing-01` @1440 and
8 on `/pricing-01` @375. Within a run it names the mechanism and some of the carriers but not every individual
instance, and because the deltas are not persisted and this lane may not run the suite, the exact per-run
attribution of each individual `flow` and `paint` instance could not be re-derived. What is established per
finding is the mechanism and its cause; what is inferred is marked as such in the last column.

| #     | finding as reported                                              | route / width            | design node                                                              | page address                         | bucket             | why it is false                                                                                               | identification                                                                                                                      |
| ----- | ---------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------ | ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `flow` states row, observed column                               | `/pricing-02` @1440      | `2682:18697` Frame 7 1152x28                                             | `pricing-02.tsx:103` `<header>`      | 1 cover-join       | the design node is a 28px-tall row of one badge; it was cover-joined `part-of` a 1280x142 header wrapper      | from the store                                                                                                                      |
| 2     | `flow` states row, observed column                               | `/pricing-02` @1440      | `2259:14370` Frame 199 1152x592                                          | `pricing-02.tsx:101` `<section>`     | 1 near-tie pair    | the design node is the three-card row (children at x=144/536/928, same y); it was paired to the page root     | from the store                                                                                                                      |
| 3     | `flow` states row, observed column                               | `/pricing-02` @1440      | `2547:18030` Buttons 304x48                                              | `pricing-02.tsx:84` `<ul>`           | 1 cover-join       | a 48px button row cover-joined `part-of` a 184px-tall feature list                                            | from the store                                                                                                                      |
| 4     | `flow` states row, observed column                               | `/pricing-01` @1440      | `2682:18580` Badge 67x28                                                 | `pricing-01.tsx:89` `<header>`       | 1 cover-join       | a badge cover-joined `part-of` a 1280x142 wrapper, confidence 0.48, margin 0.003                              | from the store                                                                                                                      |
| 5     | `flow` states row, observed column                               | `/pricing-01` @1440      | `2277:14560` Frame 342 1152x320                                          | `pricing-01.tsx:87` `<section>`      | 1 near-tie pair    | the design node is the two-card row (children at x=144/732, same y); it was paired to the page root           | from the store                                                                                                                      |
| 6     | `flow` states row, observed column, `component: Badge`           | `/pricing-01` @1440      | `2547:17620` Badge 46x28                                                 | `pricing-01.tsx:45` `<div>`          | 1 cover-join       | a 46x28 badge cover-joined `part-of` a 228x82 block                                                           | from the store                                                                                                                      |
| 7-12  | `flow` states row, observed column (six more, mobile variants)   | both routes @375         | `2359:86`, `2359:90`, `2547:18347`, `2364:344`, `2364:389`, `2547:18354` | the route's root `<section>`/`<div>` | 1 near-tie pair    | the same signature at 375: the mobile banner and variant frames paired to the page root at margin 0.000-0.004 | inferred: these are the carriers with that signature in revisions 10 and 11; which of them emitted a `flow` hint is not recoverable |
| 13    | `paint` states `var(--color-white)`, observed `oklch(0.922 0 0)` | `/pricing-02` @1440      | `2547:18051` Buttons 304x48                                              | `components/ui/separator.tsx:12`     | 1 cover-join       | a button row cover-joined `part-of` a 302x1 separator; the white it states is the button frame's own fill     | from the store                                                                                                                      |
| 14    | `paint` states `var(--color-white)`, observed `oklch(0.922 0 0)` | `/pricing-02` @375       | `2547:18323` Buttons 279x48                                              | `components/ui/separator.tsx:12`     | 1 cover-join       | same, at 375: 279x48 joined to a 277x1 separator                                                              | from the store                                                                                                                      |
| 15    | `paint` states `var(--color-white)`, observed `oklch(0.922 0 0)` | `/pricing-02` @375       | `2682:18734` Badge 67x28                                                 | `components/ui/separator.tsx:12`     | 1 cover-join       | a badge joined to the same 277x1 separator                                                                    | from the store                                                                                                                      |
| 16    | `paint` states `var(--color-white)`, observed `oklch(0.145 0 0)` | `/pricing-01` @1440      | `2540:7864` Advance Round Buttons                                        | `pricing-01.tsx:61` `<span>`         | 1 cover-join       | a 189x48 button frame joined `part-of` the 40x40 `bg-foreground` circle behind the arrow icon                 | from the store                                                                                                                      |
| 17    | `paint` states `var(--color-white)`, observed `oklch(0.145 0 0)` | `/pricing-01` @375       | `2682:18660` Badge 67x28                                                 | `pricing-01.tsx:61` `<span>`         | 1 cover-join       | a badge joined to the same dark circle, margin 0.006                                                          | from the store                                                                                                                      |
| 18    | `paint` states `var(--color-white)`, observed `oklch(0.145 0 0)` | `/pricing-01` @375       | `2547:17647` Badge 68x28                                                 | `pricing-01.tsx:61` `<span>`         | 1 cover-join       | a second Badge instance joined to the same 40x40 circle, margin 0.025                                         | from the store                                                                                                                      |
| 19    | `paint` states `var(--color-white)`, observed `oklch(0.145 0 0)` | `/pricing-01` @375       | `2540:7906` Advance Round Buttons                                        | `pricing-01.tsx:61` `<span>`         | 1 cover-join       | a third design node joined to the same circle, margin 0.054                                                   | from the store                                                                                                                      |
| 20-21 | two more `paint` of the same two shapes                          | `/pricing-01` @1440/@375 | `2540:7913`, `2547:17652`                                                | the circle and a 279x82 block        | 1 cover-join       | same signature, margin 0.058 and 0.113                                                                        | inferred from the store's edge list; the measured document counts 9 paints and names 2                                              |
| 22    | `escape` `background-color` `#3b82f6` vs `oklab(… / 0.1)`        | `/pricing-01` @1440      | the plan card tint                                                       | `pricing-01.tsx:14` `bg-blue-500/10` | 2 colour tolerance | `#3b82f6` is 1.653 ΔE2000 from the app's `--color-blue-500: oklch(0.623 0.214 259.815)`, above the 1 ΔE floor | computed                                                                                                                            |
| 23    | `escape` `background-color` `#2dd4bf` vs `oklab(… / 0.2)`        | `/pricing-01` @1440      | the plan card tint                                                       | `pricing-01.tsx:27` `bg-teal-400/20` | 2 colour tolerance | `#2dd4bf` is 2.200 ΔE2000 from `--color-teal-400: oklch(0.777 0.152 181.912)`                                 | computed                                                                                                                            |
| 24-25 | the same two at mobile                                           | `/pricing-01` @375       | the plan card tints                                                      | as above                             | 2 colour tolerance | identical; the departure does not move with the breakpoint, correctly                                         | computed                                                                                                                            |
| 26    | `pad` observed `0px 64px`                                        | `/pricing-02` @1440      | `2682:18697` Frame 7 1152x28                                             | `pricing-02.tsx:103` `<header>`      | 1 cover-join       | the same mis-joined header node as #1; the 64px is `lg:px-16` on a wrapper the design node is not             | from the store                                                                                                                      |
| 27    | `pad` observed `32px 16px`                                       | `/pricing-01` @375       | `2359:90` 343x1144                                                       | `pricing-01.tsx:88`                  | 1 near-tie pair    | the design's inner 343-wide wrapper paired to the 375x1376 page root at margin 0.000                          | from the store                                                                                                                      |

### Count per bucket

| bucket                                                                            | count  |
| --------------------------------------------------------------------------------- | ------ |
| **1. Mispairing** — the hint is right, read against the wrong page node           | **23** |
| of which: a cover join (`part-of`/`contains`) read as an equivalence              | 15     |
| of which: a near-tie 1:1 pair (`tentative`, margin ≤ 0.13) read as settled        | 8      |
| **2. Vocabulary/tolerance** — the colour floor is tighter than the token notation | **4**  |
| 3. Reader defect (the pairing is right and the reader states something false)     | 0      |
| 4. The design is the suspect side                                                 | 0      |
| 5. **The question is unanswerable from a design** (modelling)                     | **0**  |
| unknown — no cause established                                                    | 0      |

Two notes on honesty. Findings 7-12 and 20-21 are identified by signature rather than by a stored delta; their
_cause_ is established — each sits on a pair the store shows to be a root-level near-tie or a cover join — but
which individual node emitted which of the twelve `flow` and nine `paint` instances is not recoverable without a
re-run, which this lane may not do. And no finding in the set was left without a cause: the "unknown" row is zero
because every one of the 27 traced to one of the two mechanisms, not because unknowns were forced into a bucket.

## Bucket 1: what exactly goes wrong, and which knob moves it

Three separate things combine. They are all in the pairing-to-check seam, not in any reader.

**The delta machine ignores every trust signal the edge carries.** `src/check/delta-machine.ts` groups pairs with

```ts
for (const edge of input.pairs) {
  if (edge.kind !== 'fom-dom') continue
  ...
}
```

and then emits one `Delta` per pair. `state`, `relation`, `confidence`, `margin` and `refusedTests` are never read.
A cover join exists precisely to say "this design node had no counterpart of its own, so it is being hung off the
partner its best candidate already took"; `src/pairing/cover.ts` labels it `part-of` or `contains` and
`src/model/edge.ts` even refuses to let a covered row call itself `equivalent`. Scoring a `pad`, `flow` or `paint`
hint about node A against the computed style of a node that merely contains A is comparing two different elements.
**This is the first thing to try, and it is not a knob but a predicate**: require `state === 'matched'` and
`relation === 'equivalent'`, with cover joins admitted only above a margin. Checked against the store, a predicate
of `matched && (equivalent || margin >= 0.5)` keeps every pair under a true finding cited in the measured document —
`2756:9453` at margin 0.744, `2364:378` at 0.338, the four casing nodes at 0.60-0.78 — and drops the pair under
every one of the 23. The weaker half of that predicate matters: `relation` alone would drop the true colour
finding, which is a `contains` join at margin 0.744.

**`confidence` is not a trust signal and raising `MEASURED_BAND.confidence` will not help.**
`readConfidence(total) = 1 - e^(-total)` in `src/pairing/solver.ts` is a function of the absolute score alone, so
the pair that put a 1152x592 design frame on the 1440x949 page root scores 0.951 while the one that got the
headline exactly right scores 0.9999. The band's `confidence: 0.28` is also only consulted in the _naming_ matcher
(`keepSeparated` in `src/pairing/joins.ts`, used by `scoreNames`), never on the geometric `fom-dom` path. The knob
that does discriminate is `margin` — `MEASURED_BAND.margin`, which is `1 - MEASURED_TOLERANCES.pairingNearestRatio`
= 0.2 — and it already classifies all eight near-tie carriers as `tentative`. Nothing needs to move; it needs to be
consulted.

**The assignment forces a pair where the page genuinely has no counterpart.** The ballots for `2259:14370` in
revision 8 show the real shape of it:

```
2259:14370  /S0QHjA/bXTB-Q/v5f6lA/89STaA   4.1388   (not chosen — its parent 2259:14369 took it, correctly)
2259:14370  /S0QHjA/bXTB-Q/v5f6lA          3.0091   (not chosen)
2259:14370  /S0QHjA/bXTB-Q                 3.0073   CHOSEN
2259:14370  /S0QHjA                        3.0057   (not chosen)
```

The design has one wrapper level the page does not: the app collapses the design's 1280 and 1152 wrappers into one
`div`. The best candidate went to that node's own parent, which was right, and then nothing remained but a chain of
ancestors scoring within 0.004 of each other. The correct answer was to orphan `2259:14370`. Instead it was paired
at margin 0.000, and two of the 27 (`#2`, `#27`) plus the six inferred mobile ones are that. Two knobs bear on it,
in this order:

1. `MEASURED_TOLERANCES.asymmetry.missingCost`, currently 3. The refusal price for a design node is
   `mean(score against every page node) / missingCost` (`measuredRefusal` in `src/pairing/measured.ts`), so a
   _larger_ `missingCost` makes refusing _cheaper to avoid_ — the price is divided by it. Lowering it toward 1, or
   below, raises the price of a pair and lets a design node with no counterpart orphan instead of taking an
   ancestor. This is the knob to try second, after the predicate, because it changes what the pairing means rather
   than what the check trusts.
2. The `structure` term weight in `src/pairing/scorer.ts` (`STRUCTURE_WEIGHT = 1`, divided by
   `reachable + ONE_PARENT`). A 0.004 spread across four generations of one ancestor chain is the scorer failing to
   distinguish a parent from its child at all. A containment term — how much of the design box the page box
   actually covers, which would read 1152x592-in-1440x949 very differently from 1152x592-in-1280x615 — is the
   principled addition. Try it third; the first two are cheaper and may make it unnecessary.

## Bucket 2: the colour floor cannot tell two notations of one token apart

The four tint findings are `bg-blue-500/10` and `bg-teal-400/20` on the Pricing 01 plan cards. The measured
document reads them as alpha being ignored. That is true of the code — `readLab` in `src/check/color-scorer.ts`
discards alpha unless the colour is fully transparent — but it is not the cause, because discarding alpha on both
sides would make the two agree. The cause is the distance floor. Computed with the package's own
`readLab`/`deltaE2000`:

| pair                                                                                      | ΔE2000 |
| ----------------------------------------------------------------------------------------- | ------ |
| `#3b82f6` (the kit's fill) vs `oklch(0.623 0.214 259.815)` (the app's `--color-blue-500`) | 1.653  |
| `#2dd4bf` vs `oklch(0.777 0.152 181.912)` (`--color-teal-400`)                            | 2.200  |
| the token vs the page's rendered `oklab(0.623 -0.0378 -0.2106 / 0.1)`                     | 0.005  |
| the token vs the page's rendered `oklab(0.777 -0.1519 -0.0051 / 0.2)`                     | 0.007  |
| `#030712` vs `oklch(0.145 0 0)` (`--foreground`, a TRUE finding)                          | 4.822  |
| `#e5e7eb` vs `oklch(0.922 0 0)` (`--border`, a predicted departure)                       | 2.100  |

So the page value _is_ the token, to 0.005 ΔE, and the design's hex is the same named colour in Tailwind v3's
notation while the app is on v4. `MEASURED_TOLERANCES.color.flatAreaDeltaE2000` is 1, the design side therefore
resolves to no token, and `resolveColour` falls to the escape tier with the sentence "the project names no color
token within 1 delta E of #3b82f6" — which is false of this project.

**What to try first, and the catch.** Raising `flatAreaDeltaE2000` from 1 to 2.3 (the value
`provisionalTextAndEdgeDeltaE2000` already uses for text and edges) silences all four and keeps the true
`--foreground` finding at 4.822. The catch is on the line above it: `--border` is 2.100, so any floor that silences
`teal-400` at 2.200 also silences the `--border` departure the README predicts. **Distance alone cannot separate
"the same token in two notations" from "a different grey", because on this file those two are 2.200 and 2.100 ΔE
apart respectively.** The durable answer is identity, not distance, and the design can state it: Figma carries
`boundVariables` on a node, `src/figma/figma-schema.ts` already parses the field, and `src/figma/fom-reader.ts`
never reads it into the FOM. A design node bound to a `blue/500` variable states which token it means, and the
question stops being a measurement. That is the one genuine vocabulary gap in the 27 — the design _can_ answer it
and the reader does not ask — and it is a small, bounded piece of work, not modelling.

Until that lands, the honest tuning is the floor at 2.3 with the `--border` departure knowingly given up, or the
floor left at 1 with four false findings knowingly kept. Both are defensible; neither is free.

## The six modelling hypotheses, tested against the 27

Each was tested, not assumed. All six come back unsupported **for these 27**; three of them are unsupported only
because the corresponding reader does not exist yet, which is itself worth knowing.

**1. Geometry the design never meant literally.** Unsupported, and structurally so: there is no size, width or
dimension hint. `HINT_KINDS` is `flow, gap, pad, fill, align, bleed, reflow, media, type, text, paint, stroke,
effect, control, painted-by, setup, escape`. The reader never asks what a box is, only what a container states
about its children. The one hint that touches fluid sizing, `fill`, is deliberately scored `unscored` — advisory —
in `src/check/delta-machine.ts`. The risk the hypothesis names is already avoided by construction, and the price of
avoiding it is exactly prediction 5 in the measured document, the 240px/248px fixed columns, scored MISSED. If a
size reader is ever added, this hypothesis becomes live on the first run; the lesson to carry is that such a reader
must be advisory wherever the design states `FILL`/`STRETCH` and scoring only where it states a fixed size.

**2. Text geometry is never stable.** Unsupported for the 27: not one of them is a `text`, `type` or geometry
finding, and the four real casing findings are string comparisons that a wrap cannot move. The wrap is visible in
the run — `/pricing-01` bisected eleven micro-intervals between 1370 and 1445 — but it produced width boundaries,
not findings, because no reader asks a question a reflowed box would answer. The same caveat as hypothesis 1: this
is latent, not absent.

**3. Reflow is unstatable.** Unsupported for the 27: none is a `reflow` finding. The code also already concedes the
point — `scoreReflow` returns `advisory` whenever `fitsEveryChild` holds, and the `Reflow` hint carries
`at: number | null`, so a design that states no breakpoint produces no threshold to score. Worth noting that
`FigmaNodeSchema` reads a `reflow` statement field, which means the kit can state the thing explicitly; where it
does, the question is answerable and should stay.

**4. The widths between frames.** Unsupported on the evidence, with a residue. Both runs per route were taken at
exactly the widths the frames are drawn at, 1440 and 375, and `designAtIntervals` returns `design: null` plus an
`unevaluable` reason for any width a non-responsive frame does not govern, which `comparedAt` then filters out —
this is the "states no sizing, so it keeps the 375x1356 it was drawn with" machinery, and it works. The residue:
`/pricing-01` does state auto-layout, so `evaluateFomAtWidth` ran at its other thirteen intervals, each yielding
~76 unevaluable entries and one hint, and whether any of the 27 came from one of those intervals rather than from
the drawn width cannot be read off the store. The measured document records all three false mechanisms as
appearing identically at both widths, which is the signature of a departure tied to the drawn frames, so the
evidence points away from this hypothesis without closing it.

**5. State.** Unsupported, and ruled out rather than merely unobserved. The page reader reads one computed style
per element and no pseudo-state at all: there is no `:hover`, `:focus`, `:disabled` or dark-mode handling anywhere
in `src/page/cssom-reader.ts` or `src/page/dom-reader.ts`; the single conditional in the sheet walk is
`view.matchMedia(rule.conditionText).matches`, which honours width and preference media queries for the state the
browser is actually in. No finding can compare a state the design does not state, because no finding sees one.

**6. Instances and overrides.** This one is real as a mechanism and is already counted inside bucket 1, not beside
it. The `fom-com` edges show 2-3 design nodes per `Badge` and 12-15 per `lucide-react#Check` per run, all matched
`by: name` at confidence 0.6, and every design Badge node's `fom-dom` edge carries `reason: carried` with
`relation: part-of` — three of them, in revision 10, onto the same 40x40 circle. So repeated instances do
manufacture these failures: one design instance wins the page's real badge and the rest are cover-joined onto
whatever is nearby. But the design is not failing to state anything. Each instance has its own id, box and text,
and the mobile badge at 154,32 is distinguishable from the desktop badge at 687,64 by any of them. The fix is the
same predicate and the same refusal price as the rest of bucket 1; the hypothesis is a multiplier on that bug, not
a separate kind.

### Which readers to narrow, and which to delete

**Delete none.** No reader in the current set asks a question the design cannot answer. On this evidence the remedy
the hypotheses propose — narrowing what the readers ask — would cost recall and buy nothing: the 27 are not caused
by over-reaching readers, they are caused by right readers pointed at wrong nodes and by one floor set tighter than
the notation gap between two Tailwind versions.

**Narrow one thing, and it is not a reader.** The departure should carry the pair's `confidence`, `margin`,
`relation` and `state`, as the measured document already argues, and the check should decline to score a hint
across a join that is not an equivalence. That is narrowing _what a pairing licenses_, not _what a design is asked_.

**Keep the advisory instincts already in the code.** `fill` scored `unscored`, `reflow` scored `advisory` when
every child fits, `unexpressible` left empty, and `unevaluable` reasons in the design's own voice are all the
shape rule 1 asks for, and they are the reason hypotheses 1, 3 and 4 came back empty. Any new reader — a size
reader, a typeface reader, a radius reader, all three of which the measured document wants — should ship with the
same reflex: advisory unless the design states the thing as a constraint.
