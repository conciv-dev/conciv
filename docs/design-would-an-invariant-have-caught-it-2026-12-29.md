# Would an invariant have caught it?

**No guarantee of zero.** Of 71 instrument reports in runs 4–11, **5 caught (7.0%), 62 not caught, 4 disputed** by a check on one answer as retained. Only **3/71 (4.2%)** are in the `findings` table itself. Two more are in `edges`, outside the 2,000 paths. Even granting a complete saved copy of every tool reply raises the count to **13/71 (18.3%)**, leaving **54 not caught** and four disputed. Of those 13, **nine** are inside the documented Get/Check index. Q9, T7, T10 and F4 concern Query. These are retrospective classifications. No suite was run.

The strongest counterexample is [Features I2](design-the-features-grid-is-built-from-its-design-2026-12-29.md#L347). At revision 396 the outer card and its child both point to `…/UcQc4A/RPq3fg`. The store confirms a two-member cover allowed by the model, the inner element winning 3.6132 to 3.5117, and finding 26389 reading `4px` at line 68. The outer element exists one level up. The live measurement in the record found its correct 1px stroke at line 67. **The reader measured its chosen element correctly. It chose the wrong element.** The same 4px report would be useful on a page where that element really implemented the card and the author had drawn the wrong stroke. No field of the report establishes which element the author meant. Banning shared seats also rejects legitimate covers.

**Recommendation (reasoned).** Keep the checks for consistency and missing evidence. Stop treating path coverage as the acceptance criterion. Add independently labelled correspondences and refusals, including a wrong-page control, and score those directly. Start with the parent/child alternatives at 331, 382 and 396, the free candidates at 361 and 371, and the shifted siblings at 309. For each, change an irrelevant wrapper, then change just the paint on the intended target. Check both the seat and the resulting finding. Separately, replay the same request with the source document, tab, viewport and layout held fixed to test sampling and transport. A finite list of symptoms can recur on an **open** set of layouts, assignments, source encodings and call histories. This refutes sufficiency. Eight runs cannot estimate when the next new family will appear.

## What was counted

I read the numbered instrument sections at `origin/main` `e0101a6ed3`. There are 72 numbered entries. [Footer I7](design-the-footer-is-built-from-its-design-2026-12-29.md#L401) explicitly retracts itself and changes nine to eight, consistent with the [last run's table](design-the-features-grid-is-built-from-its-design-2026-12-29.md#L54). It is shown below outside the denominator. I used the correction within Footer I6. The earlier note about pixel demotion in that record discusses Testimonials I6. I counted Footer I6 once for width drift. I excluded page findings, controls and unnumbered “recorded, not filed” notes. A report counts once even if it names 43 rows or repeats a previous report.

| Run          | Reports | Caught | Not caught | Disputed | Of not caught, full reply would suffice | Families first seen here |
| ------------ | ------: | -----: | ---------: | -------: | --------------------------------------: | -----------------------: |
| FAQ          |      13 |      1 |         10 |        2 |                                       2 |                       13 |
| Testimonials |      11 |      0 |         10 |        1 |                                       4 |                        8 |
| Bento        |       8 |      1 |          7 |        0 |                                       2 |                        3 |
| Footer       |       8 |      2 |          6 |        0 |                                       0 |                        4 |
| Hero         |       7 |      1 |          6 |        0 |                                       0 |                        2 |
| Login        |       8 |      0 |          8 |        0 |                                       0 |                        4 |
| Navbar       |       9 |      0 |          8 |        1 |                                       0 |                        4 |
| Features     |       7 |      0 |          7 |        0 |                                       0 |                        1 |
| **Total**    |  **71** |  **5** |     **62** |    **4** |                                   **8** |                   **39** |

These are reports, including non-defects. Excluding just the five permission reports and four numbered warnings about using GOSPA for paint gives 5/62 (8.1%). Login I4 also fails its own historical check below. The records provide no unique set of 60 confirmed defects.

**Decision rule (reasoned).** C means a general machine check fails on retained fields of one result, including a query row. I count omissions of required evidence as catches and give the proposed rule, even where older code allowed the omission. N means the retained answer cannot settle it. **N+** is included in N and marks an exact rule for a complete original reply that the store lacks. D marks evidence too ambiguous to establish the alleged failure. I count lexical checks on machine tokens and numeric units, never interpreting English. Dropping both lexical C checks leaves 3/71. A suspicious score or a blanket ban on a legitimate output earns no credit. A later correction that resolves a report as a non-defect goes under N with the reason.

## Audit by report

The codes match the record's I numbers. The family column is the grouping judgement. Measurements marked **DB** come from the local store. Other observations are from the linked record or identified source code. The verdicts and proposed invariants are my assessment.

### [FAQ](design-the-faq-section-is-built-from-its-design-2026-12-29.md#L69)

| ID  | Result | Family             | What fails or what is missing                                                                                                                                                                                                                                       |
| --- | ------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | D      | Verdict witness    | `unsettled` has 27 `unpaired`, not an empty list. **DB** 230 has 27 orphans and zero tentative. Need the original completeness flag and a rule distinguishing an unrendered node from an orphan. Today's nonempty-list rule passes.                                 |
| Q2  | D      | Missing hints      | The quoted call is Check. Its historical `intervals[].hints` contains violations only. Zero is consistent with zero departures. **DB** 230 also has zero scored deltas. Need the uncapped Get candidates and paired node types to establish the missing obligation. |
| Q3  | N      | Missing width      | **DB** 228 observes a 375-wide design at 641. The selected pairing width does not give the whole set sampled. Need requested frame widths and actual returns.                                                                                                       |
| Q4  | N      | Query scope        | **DB** mobile target 94 has runs 221 and 228, both with eight matches. The missing-write diagnosis fails. Need the original query's target selection and returned rows to detect hiding them.                                                                       |
| Q5  | N      | Freshness          | Need before/after computed boxes and the reuse decision. A single `stored` revision cannot show that the answer width moved 245→293.                                                                                                                                |
| Q6  | N+     | Repair instruction | For `Check.pairing.read=repaired` forbid the retry directive `call design_get` in `Check.pairing.why`. The repair explanation is not stored.                                                                                                                        |
| Q7  | N      | Wrong route        | Compare the measured tab pathname with the supplied route. Filing keys under `/team` cannot establish the tab stayed on `/faq`.                                                                                                                                     |
| Q8  | N      | Wrong-page accept  | **DB** 233 has four equivalent matches and different heading texts in observations. Equivalence can survive a copy edit. Need the negative-control label that this is another page.                                                                                 |
| Q9  | C      | Refusal evidence   | Every `edges.kind=fom-dom` orphan (`state`, null `right_object`) must supply a refusal through `refused_why`, `refused_tests` or explanatory `reason_detail`. **DB** all 27 at 227 lack all three.                                                                  |
| Q10 | N+     | Duplicate list     | Require distinct `Get.unpaired[].{model,key}` even after capping. The reply repeats 2682:15388 three times. **DB** 227 has one DOM orphan for it. Multiple edge kinds do not reproduce the list.                                                                    |
| Q11 | N      | Band ownership     | Need both requested frames, bands and the two responses. No reflow evidence between breakpoints is possible even with correct routing.                                                                                                                              |
| Q12 | N      | Font use           | Need the rendered face and load state. The live load changed no heights. Availability alone cannot identify which face painted.                                                                                                                                     |
| Q13 | N      | Access             | The missing variables scope is an external 403. Recovery needs permission or alternate input.                                                                                                                                                                       |

### [Testimonials](design-the-testimonials-are-built-from-their-design-2026-12-29.md#L147)

| ID  | Result | Family              | What fails or what is missing                                                                                                                                                                                                                                                                               |
| --- | ------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | N      | Access              | Same 403. Need an authorised variables read.                                                                                                                                                                                                                                                                |
| T2  | N      | Transport loss      | `unserved` truthfully reports the cuts. Need requested payloads, byte budget and delivery to test avoidability.                                                                                                                                                                                             |
| T3  | N+     | Answered as absent  | Under the run's “never answered” contract, `Get.unanswered[].design` must not also have `Get.intervals[].design` with non-setup `hints`. Both frames returned 40. No complete Get is retained.                                                                                                              |
| T4  | D      | Verdict witness     | The mobile answer has six unpaired and **DB** 297 also has five lost DOM rows. Need the original settlement evidence and which category the old contract promised to name. The current rule passes.                                                                                                         |
| T5  | N+     | Attribution         | Every `Check.departures[]` must carry `suspect`, including `kind=gap`. **DB** 22770 is a pre-attribution hint. Its lack of this field cannot distinguish a faulty reply from a good one.                                                                                                                    |
| T6  | N      | Pixel discriminator | **DB** 22770 and the real flow error 22261 both say `undistinguished`. Need independent layout evidence for the gap.                                                                                                                                                                                        |
| T7  | N+     | Refusal evidence    | In serialized `Query(from=edges).results[]`, an orphan with `refusedWhy` must omit the `reason` key. Check key presence, not SQL NULL. The pre-#1826 schema emitted null. The later [Bento correction](design-the-bento-grid-is-built-from-its-design-2026-12-29.md#L520) concerns the repaired projection. |
| T8  | N      | Occupied leader     | Need ballots and the winner as well as the refusal. **DB** 291 has eight ballots for 2609:872, leader taken by 2609:871. The stored label is now `contested`.                                                                                                                                               |
| T9  | N      | Wrong level         | **DB** 295 has a matched row anchor plus a tentative carried logo, not just a logo. Need expected cover membership to judge the extra seat. `honoured` and 884 differing pixels can coexist.                                                                                                                |
| T10 | N+     | Generic name        | Forbid `Query(from=drawn).results[].local.matched=name` when `name` is a default layer type such as `Frame`. Need the returned proposal. This catches the unsafe recommendation without recognizing the artwork.                                                                                            |
| T11 | N      | Width replay        | Compare Get with Check with identical inputs. The printed Check list even lacks 375 despite the prose claiming both lists contain it. One sample cannot prove drift.                                                                                                                                        |

### [Bento](design-the-bento-grid-is-built-from-its-design-2026-12-29.md#L148)

| ID  | Result | Family              | What fails or what is missing                                                                                                                                                                                                                                                                  |
| --- | ------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | N      | Access              | Need variables permission.                                                                                                                                                                                                                                                                     |
| B2  | N+     | Attribution         | For `Check.departures[].kind=escape` and `departure=null` require `suspect=undecided`. This catches the quoted page blame only. **DB** all 43 null-attribution violations at 308/309 have an observation. Only 30 of the 43 have both names `nothing-nameable`. Null does not prove agreement. |
| B3  | N      | Pixel discriminator | `undistinguished` neither establishes nor excludes a real escape. Need the underlying value comparison.                                                                                                                                                                                        |
| B4  | N      | Token resolution    | Need the project's declarations. **DB** 308 has three `amount.fitted` uses of `--space` and an advisory `escape.property=--space` proposing that base. A missing `unit` kind proves little.                                                                                                    |
| B5  | N      | Sibling permutation | **DB** 309 records yellow against red and green against yellow. Need the ordered sibling correspondence to separate shifted seats from wrong paint.                                                                                                                                            |
| B6  | N+     | Attribution         | Require `Check.departures[].suspect=design` for `kind=bleed`, the design-overflow channel (`BLEED_SIDE`). **DB** 24313 stores the kind but no emitted suspect.                                                                                                                                 |
| B7  | N      | Width replay        | Compare Get's two widths with Check's eleven on fixed inputs. The record itself calls this T11 standing.                                                                                                                                                                                       |
| B8  | C      | Duplicate token     | In `findings.hint.why` reject adjacent identical CSS custom-property tokens in a comma list, e.g. `--spacing, --spacing`. **DB** eight violated rows at 308, including the seven bubbles.                                                                                                      |

### [Footer](design-the-footer-is-built-from-its-design-2026-12-29.md#L215)

| ID  | Result      | Family                | What fails or what is missing                                                                                                                                                                                                                                           |
| --- | ----------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | N           | Access                | Need variables permission.                                                                                                                                                                                                                                              |
| F2  | C           | Incomplete comparison | An honoured `findings.kind=flow` stating `hint.{axis,wrap,align,justify}` must not report just the axis in `observed`. **DB** 323 has 11 such honours, including 3091:5878. This catches missing evidence, not the actual centring.                                     |
| F3  | N           | Bad predicate         | Need the input `where` and the columns legal for `from`. A result of zero alone can be correct.                                                                                                                                                                         |
| F4  | C           | Refusal evidence      | A `fom-dom` orphan with `edges.refused_why=contested` must name a contender in `reason_detail.contestedBy` with `candidateKey` and `leftKey`. **DB** 323 has only eccentricity for 3091:5851. Determining whether the row deserved the seat still needs the candidates. |
| F5  | N           | Occupied leader       | Join ballots to final seats. **DB** 323 gives the vector's 2.7807 leader to 3091:5849 by carry. No chosen vote is compatible with occupancy.                                                                                                                            |
| F6  | N           | Width replay          | Use the correction. Repeated pinned checks agreed. A single-frame Get changed 375 to 374 and the next Check inherited it. Need the sequence and sibling width.                                                                                                          |
| F7  | N, excluded | Generic name          | Withdrawn. `Logo` was unique among seven and passed the filter. Need the asset population to judge uniqueness.                                                                                                                                                          |
| F8  | N           | Stroke coverage       | Need design stroke and page border colour to establish a missing comparison. An unread colour can be truthfully reported.                                                                                                                                               |
| F9  | N           | Score sensitivity     | Need paired runs and a labelled paint repair. A tiny fall or unchanged seat score is allowed.                                                                                                                                                                           |

### [Hero](design-the-hero-is-built-from-its-design-2026-12-29.md#L173)

| ID  | Result | Family                | What fails or what is missing                                                                                                                                                                                                                                                                                                                                        |
| --- | ------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | N      | Access                | Need variables permission.                                                                                                                                                                                                                                                                                                                                           |
| H2  | N      | Source detail lost    | Compare `stated` with the SVG or raw gradient type. Stops and a near-zero angle alone are plausible for a linear wash.                                                                                                                                                                                                                                               |
| H3  | N      | Source detail lost    | Need original character overrides or design context. A single style is valid for the same words.                                                                                                                                                                                                                                                                     |
| H4  | C      | Incomplete comparison | A violated `findings.kind=escape` for `hint.property=border-width` with both `hint.{states,built}.authored=nothing-nameable` and numeric `observed` must include both pixel lengths in `hint.why`. **DB** four per frame at 330/331 have `0px` observed and no `px` token there. This is a format check on the explanation, not a reason to suppress the real fault. |
| H5  | N      | Inert rule            | **DB** 337 has both `justify=between` and a violated gap. Need drawn child distances and the declared length to show 120 exceeds 96.77. Distributed layout alone does not prove the gap inert.                                                                                                                                                                       |
| H6  | N      | Wrong level           | **DB** 331 has 8884 and 8895 on one DOM element, with source line 488. By 338 the sources are at 449/450/488. Need expected box-to-node mapping to judge the earlier cover.                                                                                                                                                                                          |
| H7  | N      | Score sensitivity     | Compare paint on 335–337. Equal scores with equal seating evidence are consistent.                                                                                                                                                                                                                                                                                   |

### [Login](design-the-login-is-built-from-its-design-2026-12-29.md#L201)

| ID  | Result | Family              | What fails or what is missing                                                                                                                                                                                              |
| --- | ------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | N      | Bridge clipping     | Need the input and the bridge's returned bytes. The design reader can accurately report malformed truncated input.                                                                                                         |
| L2  | N      | Free leader         | **DB** 361 gives 3448:8871 eight ballots, best 2.7798. Need rivals, prices, joint constraints and the labelled button. A free local winner need not win a joint solve.                                                     |
| L3  | N      | Unbuilt claim       | Need actual form styling versus the design. Ballots alone do not prove the candidate renders the statements.                                                                                                               |
| L4  | N      | Pair history        | Refuted. **DB** all five lost DOM pairs at 354 and their five source twins match prior pairs at **349**, same target, endpoints, reason, confidence and margin. `runs` resets on loss. It takes history to establish this. |
| L5  | N      | Wrong level         | **DB** 363 reads root flow on the band at line 66. Need nesting and the fill that distinguishes two equal-size boxes to identify the right element.                                                                        |
| L6  | N      | Pixel discriminator | **DB** 26169 and 24166 both carry `nothing` on violations. The latter is a real width problem per the investigation. Need a seat or rule check independent of pixel equality.                                              |
| L7  | N      | Token resolution    | Need project theme and computed scale. `--radius-md` resolves to 8px outside the returned naming decision.                                                                                                                 |
| L8  | N      | Score sensitivity   | Need the paired edits and measured paint. Seat quality need not track the drop in CTA pixel errors.                                                                                                                        |

### [Navbar](design-the-navbar-is-built-from-its-design-2026-12-29.md#L208)

| ID  | Result | Family            | What fails or what is missing                                                                                                                                                                                                                  |
| --- | ------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | N      | Free leader       | Need the joint solve or the label-wrapper counterfactual. **DB** 371 gives the image 3.0803, unchosen. Revisions 369 and 371 now say `priced-out`.                                                                                             |
| N2  | D      | Key collision     | **DB** at 369/371 and 1440 the quoted 3bQD3A is `dom` and 44XCSw is `cssom`. There is only one DOM row at that address. Need a pre-key trace of separate DOM objects to distinguish collision from text folded into an element.                |
| N3  | N      | Stroke coverage   | **DB** 26259 says `0px`. Need computed inset shadow and geometry or the border swap. Zero border width can be accurate.                                                                                                                        |
| N4  | N      | Missing hints     | Need the paired auto-layout/image types at 375 alongside Get. **DB** 382 has three matches and zero deltas. Neither count states which properties were owed.                                                                                   |
| N5  | N      | Wrong level       | **DB** 382 puts bar and row on the logo link. Need expected roles and alternate header/button geometry. A cover may legitimately share a key.                                                                                                  |
| N6  | N      | Inflated count    | Need the emitted `Check.quality.nodes` and the distinct design keys together. **DB** 372 has seven DOM edges for four keys, 382 has four for four. Six seated plus one miss is internally consistent. The store has no emitted quality object. |
| N7  | N      | Score sensitivity | Need revisions 369 and 373 with the closed flow error. Explicitly by design.                                                                                                                                                                   |
| N8  | N      | Residual pixels   | **DB** 373 says `honoured` at 839/3052. It refers to stated properties. Identifying the missing 2px explanation takes a rendering comparison.                                                                                                  |
| N9  | N      | Inventory scope   | Need evidence the instance paints or contains a unit. A stated node can have no accounting unit. Current [inventory rules](../packages/plugins/design-experimental/skills/design/references/absences.md#L11) explicitly allow this.            |

### [Features](design-the-features-grid-is-built-from-its-design-2026-12-29.md#L262)

| ID  | Result | Family             | What fails or what is missing                                                                                                                                             |
| --- | ------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X1  | N      | Wrong level        | **DB** 396 scores the circle 3.2760 versus SVG 2.4381 with extent 1.0595 versus zero. Need a labelled graphic boundary and its sizing context. Choosing a child is legal. |
| X2  | N      | Wrong level        | **DB** 396 assigns both nodes to the inner div. Need the outer stroke and intended correspondence, as above.                                                              |
| X3  | N      | Empty inventory    | Need the exact mobile input and accounting units derived from it. Freshness, 34 stated nodes and an empty cut list do not prove any unit exists.                          |
| X4  | N      | Missing hints      | **DB** 398 has 30 matches and zero deltas. Need the mobile design's paired layout obligations. An empty hint array alone cannot establish them.                           |
| X5  | N      | Width replay       | Compare the two replies at 396 and the other tab's sampling. A pairing revision is shared across calls. One list cannot establish provenance.                             |
| X6  | N      | Inventory scope    | Same as N9. The four absent instance keys need evidence of accounting units. 34 minus 30 is not a contradiction.                                                          |
| X7  | N      | Source detail lost | Need the supplied MCP code to find the words in the two child paragraphs. An `unspoken` result cannot certify its own extraction.                                         |

## What repeats

**39 families** under the primary shape assigned to each row. Measuring sightings by numbered reports gives **23 once, 7 twice, 5 three times, 2 four times, 1 five times and 1 six times**. Counting distinct sections instead gives **23 once, 9 twice, 3 three times, 2 four times and 2 five times**. H2/H3, B2/B6 and X1/X2 each share a section. The 23 singletons are the remaining family names in the audit.

| Recurring shape                                               | Reports           |
| ------------------------------------------------------------- | ----------------- |
| Container or graphic read on a descendant, including by carry | T9 H6 L5 N5 X1 X2 |
| Missing variables permission                                  | Q13 T1 B1 F1 H1   |
| Width lists disagree across calls                             | T11 B7 F6 X5      |
| Seat score used to judge an edit                              | F9 H7 L8 N7       |
| Missing hints at an evidential width                          | Q2 N4 X4          |
| Refusal evidence missing or malformed                         | Q9 T7 F4          |
| Missing or unsupported attribution                            | T5 B2 B6          |
| Pixel status cannot decide a violation                        | T6 B3 L6          |
| Reader loses source substructure                              | H2 H3 X7          |
| Unclear witness for unsettled                                 | Q1 T4             |
| Refusal overlooks occupied leader                             | T8 F5             |
| Naming decision disagrees with project scale                  | B4 L7             |
| Scored comparison omits its operands                          | F2 H4             |
| Stroke implementation outside reader                          | F8 N3             |
| Free local leader refused                                     | L2 N1             |
| Opaque instance missing from inventory                        | N9 X6             |

The width family has **four** reports. Bento explicitly cites Testimonials, Footer cites both, and Features calls its variant new. These are three different call patterns, including the corrected sibling drift. Features also records a fifth score observation outside its seven. The last six sections introduce 3, 4, 2, 4, 4 and 1 families respectively under this grouping. That is 18 first sightings in 47 reports. Grouping by symptom cannot establish that two reports share a fix. For example, moving the SVG case out of “wrong level” into its own scoring family would add one family. The open-endedness argument rests on missing independent evidence, not on extrapolating this sequence.

## Store measurements

Read-only SQLite against `~/Library/Application Support/conciv/state/plugin-storage/0064…/store/mapping.db`. I bounded the sample at revision 398, the last requested frame, so later work does not determine the counts. These are all targets through that cutoff, including earlier sections and controls. For example, the unbounded first read gave 12,607 findings over 197 revisions and a later read gave 12,631 over 198. The older 11,110/139 quotation is not a fixed fixture.

| Measurement through 398                                                 | Result                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `findings` rows / distinct revisions                                    | 11,280 / 150. Last with a finding is 396.                                                        |
| Valid JSON hints / non-null observations                                | 11,280 / 9,892                                                                                   |
| Top-level `hint.suspect` / non-null nested `hint.departure.suspect`     | 0 / 272. The latter is escape attribution only.                                                  |
| Violations / of those with `saw=nothing` / `undistinguished`            | 1,690 / 609 / 324. These counts do not label true positives.                                     |
| `readings` rows / reclaimed / non-null `measured` / non-null `unserved` | 391 / 391 / 0 / 391. Pairing observations at 396 and 398 contain only 1440 and 375 respectively. |
| Current `designs` entries for Login, Navbar and Features, both frames   | Six REST documents, zero copies of the MCP input those runs describe.                            |

The [store schema](../packages/plugins/design-experimental/src/store/store-schema.ts) retains findings, edges, ballots, observations and other projections. A findings row is one observation behind a grouped reading. No table is a history of serialized Get, Check or Query replies. At revision 305 alone there are 80 findings for region 3646:2157 and 149 for 3678:5042 at different timestamps. Grouping by revision would invent an answer. Recomputing projections with current code loses old output bugs. Even labels change in place, as the [contested](../packages/plugins/design-experimental/drizzle/20261229022515_an_orphan_lost_a_contested_candidate/migration.sql) and [priced-out](../packages/plugins/design-experimental/drizzle/20261229123659_a_free_candidate_did_not_clear_the_assignment_price/migration.sql) migrations show. This matters to T8 and N1.

**Could it have warned earlier?** I counted the same failure signatures strictly before each run's first revision. These are candidate rows in today's database ordered by historical revision. They do not prove the fields existed then or that every hit was an instrument defect.

| Rule                                                                                   | Earlier cutoff, exclusive | Earlier rows / revisions | Earliest |
| -------------------------------------------------------------------------------------- | ------------------------: | -----------------------: | -------: |
| Q9 orphan with all refusal evidence null                                               |                       215 |               1,412 / 52 |        3 |
| B8 literal duplicate `--spacing, --spacing` in hint explanation                        |                       298 |                   18 / 6 |      143 |
| F2 four stated fields, honoured, observation equals bare row or column axis            |                       311 |              2,800 / 101 |       29 |
| F4 contested DOM orphan with absent `contestedBy`                                      |                       311 |                 129 / 29 |      263 |
| H4 unnamed border violation with observation ending in `px` and no `px` in explanation |                       328 |                   20 / 4 |       29 |

Across the whole bounded sample the three findings signatures occur in 49 rows across 11 revisions (B8), 2,885 across 109 (F2), and 36 across eight (H4). The sample contains evidence of each well before it was filed.

F4 is particularly exposed to backfill. Q9 predates the refusal column. A legacy-row failure measures missing evidence, not necessarily a regression today. In contrast, the N6 **input** was abundant before Navbar, with 205 revisions before 367 having more live DOM edges than distinct seated left objects. Testing a freshly computed count against those edges is worthwhile but tests a function with its inputs. It cannot audit the historical emitted count from one stored answer.

To reproduce the main counts, use the read-only connection and these predicates. For seat checks join `edges.left_object` and `right_object` separately to `objects.object_id`, retaining null partners. Restrict to `kind='fom-dom'` unless examining source twins. Match ballots by target, revision, kind and left key. Match the candidate to the right object's key, including carried seats. For history compare within target, never by subtracting one from the revision.

```sql
SELECT count(*), count(DISTINCT revision), max(revision), count(observed),
       count(json_extract(hint,'$.suspect')),
       count(json_extract(hint,'$.departure.suspect')),
       sum(verdict='violated'), sum(verdict='violated' AND saw='nothing'),
       sum(verdict='violated' AND saw='undistinguished')
FROM findings WHERE revision <= 398;

SELECT count(*), count(reclaimed), count(measured), count(unserved)
FROM readings WHERE run_id <= 398;

SELECT revision, count(*), count(DISTINCT left_object),
       count(DISTINCT CASE WHEN state IN ('matched','tentative') THEN left_object END)
FROM edges WHERE kind='fom-dom' AND revision IN (372,382,396,398)
GROUP BY revision;
```

## What 2,000 counts

I expanded the two Markdown indices in memory using the grammar of [indexedFields](../packages/plugins/design-experimental/test/unit/skill-values.unit.test.ts), without invoking the test. Start at Check and Get, inline bold base records at the same prefix, append each backticked field, recurse on parenthesized record names and deduplicate dotted paths across variants. Mark a path both scalar and nested if different branches use it both ways.

| Index measurement                  | Check | Get | Total |
| ---------------------------------- | ----: | --: | ----: |
| Unique documented paths            | 1,529 | 471 | 2,000 |
| Paths with children                |   359 | 107 |   466 |
| Terminal paths                     | 1,170 | 364 | 1,534 |
| Paths with a bracketed choice list |   168 |  50 |   218 |

The test's threshold is a floor. This checkout hits it exactly. **1,542 paths can carry a value directly**, counting the eight mixed `states` and `weight` paths. Four Hint expansions contribute 4 × 307 = 1,228 paths under `Check.departures`, `Check.intervals.hints`, `Check.readings.seen.hint` and `Get.intervals.hints`, excluding the extra departure `suspect`. Walking every JSON `findings.hint` recursively, ignoring array indices and taking the union of keys, found **145/307** current subpaths even counting nulls, 140 non-null, and seven legacy paths outside today's index. Only one of those four reply locations was sampled. Stored hints do not prove any of the other three was emitted.

**How many can be false of themselves?** A semantic count requires a rule for what counts as a claim. I counted **290 of 2,000** under the following reproducible, conservative definition. Count the output side of a deterministic derivation from another part of the same reply, once per value-bearing path, conditional on the applicable branch and intact inputs. Exclude type checks, mere allowed values, the operands, inverse rearrangements and judgments about the world. This is a reasoned lower bound from explicit rules, not a schema-implied maximum. Even a container can make a false claim by omission. There is no unique number of independent propositions encoded by this index.

| Derived outputs counted                                                                          |   Paths | Check                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------ | ------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Check `departures.*`                                                                             |     241 | Deduplicate Check interval hints and apply `readSuspect`. Includes the two mixed paths. One projection covers 240 payload paths.                                                                                                          |
| Both `unexpressible.*`                                                                           |      12 | Distinct union of each tool's interval refusals, six value paths each.                                                                                                                                                                    |
| Check `readings.cause.*`                                                                         |       6 | Rebuild kind, states and the four answer fields from each member's hint and says.                                                                                                                                                         |
| Check `readings.weighs` except reason                                                            |       5 | Derive mode, pair count, pixels, differing and excluded from distinct eligible pairs.                                                                                                                                                     |
| Check `quality`                                                                                  |       6 | Nodes from seated and distinct unpaired, invented from seated minus kept, missed from nodes minus kept, localisation from kept minus seated times mean fit, then distance and score. Use zero for an empty fit sum and numeric tolerance. |
| Check `verdict`                                                                                  |       1 | For a compared, paired region check the precedence of departures, suspects and unresolved seats.                                                                                                                                          |
| Both `unsent.held` and `reach`, Check `unsent.total`                                             |       5 | Count returned items, use the field and limit rules for reach, add held and left for total.                                                                                                                                               |
| Check `behind.*.revision`                                                                        |       4 | Match the named pairing revision.                                                                                                                                                                                                         |
| Check `*.pictures.alike` at every indexed depth                                                  |       5 | On crops compare page and design digests.                                                                                                                                                                                                 |
| Check `honoured.{key,model}`, `readings.seen.stated.{key,model}` and `readings.seen.assets.kept` |       5 | Distinct honoured references, original hint design before displacement, and whether a paired observation requested assets.                                                                                                                |
| **Total**                                                                                        | **290** | **288 terminal and two mixed.**                                                                                                                                                                                                           |

The projection count is sensitive to direction. Counting the other end of the departure comparison adds all 240 value-bearing `Check.intervals.hints.*` paths, raising 290 to 530 without adding a single test of whether a seat is right.

The count uses [Check assembly](../packages/plugins/design-experimental/src/tools/design-check.ts), [grouping](../packages/plugins/design-experimental/src/tools/departures.ts), [quality arithmetic](../packages/plugins/design-experimental/src/check/pairing-quality.ts), [Check cuts](../packages/plugins/design-experimental/src/tools/narrowed.ts) and [Get cuts](../packages/plugins/design-experimental/src/tools/narrowed-read.ts). Skip a comparison where `unsent` hides its inputs. Get carries candidates, while Check builds interval hints from violations. The code commit stored for FAQ run 230 (`eb7711bb4f`) already filtered Check to `violatedHints(at.deltas)`. A rule equating the two would manufacture failures.

The counts describe three different things. The index measures documentation. The 290 paths measure an explicit set of mechanically checkable conclusions, including copies. Five historical reports have retained witnesses. Neither a wider index nor a clean replay supplies the missing ground truth for a new page.
