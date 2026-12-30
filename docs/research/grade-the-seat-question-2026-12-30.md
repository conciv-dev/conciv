# Scoring one seat without ground truth · 30 December 2026

[inferred] **Ship nothing. The corpus has no figure that separates a wrong seat from a right one at
33 labelled seats, and the fifteen candidates measured here top out at AUC 0.745 with a bootstrap
lower bound of 0.438 — below the bar on both halves.** The one method the corpus states as an
accuracy estimate without ground truth is cycle consistency, and its definition needs a third
structure; a check pairs one design against one page, so the cycle is trivially satisfied and
carries nothing. The triangle this grading first proposed as the way out has since been built and measured, and it
refutes itself three ways over: see the last section. One untested candidate remains, RANSAC-style
geometric verification against the globally voted offset, with a named experiment at the end.

[read] Read on disk at `~/Public/research/design/`: the 23 topic files in `papers/`, byte-identical
to the copies on `origin/docs/the-slot-behind-the-box` (`diff` over all 23, no differences);
`shortlist.md` (607 lines, revision 2); and five PDFs from `pdfs/` in full-text extract — Yan's
_Toward More Robust Graph Matching_, Michael et al. _Global Sensitivity Analysis for the LAP_, Lowe
_IJCV 2004_, and the two consulted for citation accuracy below. Measurements are from
`packages/plugins/design-experimental/test/utils/seat-figures.ts` over
`test/fixtures/labelled-seats`, asserted in `test/unit/labelled-seats.unit.test.ts`.

[inferred] Grades are judgments. **A** changes what to build now; **B** supplies a formulation or is
blocked on an input we do not hold; **C** is adjacent; **D** rejects a transfer the brief or the
catalogue proposed. Criteria are **1** needs no ground truth, **2** answers per seat rather than per
frame, **3** computable from what a check already holds, **4** independent of the ballots that chose
the seat, and **5** measured separation on the labelled corpus.

## The question and what a check holds

What method scores the correctness of a single assignment, with no ground truth, using only what a
check already holds? A check holds every ballot for every candidate of every design node, the cost
matrix and a JV solver to re-run it, the design tree and the DOM tree with ancestry on both sides,
the page's geometry and text, and two controls.

[read] Three limits of the fixture, measured before anything was scored, which bound every number
below:

- **Ballots exist only for the 39 labelled design nodes**, not for the 8 to 176 design nodes each
  frame holds, and each seat carries only its top **7 to 9** candidates. So neither a true
  second-best _complete_ assignment nor a true reverse solve is computable here. Both were measured
  in a restricted form over the labelled rows and their recorded candidates, and are marked as such.
- **Two of the 33 paired seats carry no ballot at all** — `features-2570-1747/2071:11930` (right)
  and `features-2570-1747/2071:11939` (wrong) — because the pairing carried them through another
  node (`reason: 'carried'`) rather than voting on them. Every ballot-derived figure is therefore
  defined on 31 seats, 27 right and 4 wrong, not on 33. The brief's "33 paired seats" is one wrong
  seat too generous for anything read off ballots.
- **The negative control carries no scores.** The wrong-page answer records all 39 seats as refused
  and holds no ballots for them, so the brief's plan to read a seat's score as a quantile of the
  negative control's score distribution is not computable from this fixture. The null below is the
  within-frame distribution of rejected ballot scores instead, which is a weaker null: it is drawn
  from the same page the seat was chosen on.

## Measured: every candidate, on the same 33 seats

[read] AUC is for "lower on a wrong seat than on a right one", 0.5 being chance, over the right ×
wrong pairs. The interval is 90% from 2000 bootstrap draws **resampling the six pages**, not the
seats, because seats within a page are correlated. `n` is the seats the figure is defined on.

| Figure                                         | AUC       | 90% interval   | n   | Needs a second solve?    |
| ---------------------------------------------- | --------- | -------------- | --- | ------------------------ |
| extent lead                                    | **0.745** | [0.438, 0.930] | 31  | no                       |
| null quantile (within-frame null)              | 0.731     | [0.500, 0.930] | 31  | no                       |
| `confidence` as held (what `fit` is read off)  | 0.721     | [0.448, 0.894] | 33  | no                       |
| a-contrario NFA                                | 0.699     | [0.494, 0.908] | 31  | no                       |
| assignment gap (restricted Murty-2)            | 0.671     | [0.419, 0.804] | 33  | yes, one solve per seat  |
| perturbation survival, noise 0.1               | 0.668     | [0.415, 0.806] | 33  | yes, 200 solves per seat |
| perturbation survival, noise 0.5               | 0.654     | [0.357, 0.806] | 33  | yes, 200 solves per seat |
| geometry lead                                  | 0.569     | [0.300, 0.775] | 31  | no                       |
| margin against siblings only                   | 0.509     | [0.345, 0.706] | 31  | no                       |
| margin against kin only                        | 0.500     | [0.286, 0.653] | 31  | no                       |
| margin, no lineage exclusion (1 − Lowe ratio)  | 0.481     | [0.228, 0.667] | 31  | no                       |
| `margin` as held, lineage excluded (`decided`) | 0.468     | [0.291, 0.706] | 33  | no                       |
| eccentricity, no exclusion                     | 0.407     | [0.118, 0.667] | 31  | no                       |
| identity lead (`text` + `label` + `mark`)      | 0.407     | [0.313, 0.500] | 31  | no                       |
| reciprocal margin (mutual-best, two-graph)     | 0.389     | [0.057, 0.667] | 31  | no                       |

[read] **Nothing clears AUC 0.85 (seventeen figures), and nothing has a bootstrap lower bound above 0.5 except the null
quantile, which sits exactly on it.** The bar is reachable in principle and not an artefact of six
pages: a figure that separates perfectly returns [1.000, 1.000] from the same bootstrap, and a
figure that ties everywhere returns [0.500, 0.500] — both measured in a throwaway harness over
synthetic inputs, not in the repo.

[read] **Two defaults to read the table with, since the figures disagree about an absent rival.**
`readRivalMargin` returns 1 — perfect separation — for a seat with no rival of the kind it asks
about, while `readTermLead` returns 0, which is neutral. That is why `margin against siblings only`
has a right-seat median of exactly 1.000 and reads 1.000 on three of the four scorable wrong seats:
most seats have no sibling rival among their recorded candidates at all, so the figure is mostly
reporting absence. Both defaults depress the same figures here, so neither changes a conclusion, but
a reader comparing two rows is comparing two conventions.

[read] **The assignment gap is restricted in one further way, which this corpus does not exercise.**
`readRows` drops a row whose every candidate was forbidden, and at such a seat the gap would be that
row's own score rather than a true re-solve. Measured: no seat in this corpus has fewer than seven
distinct recorded candidates except the two that have none, and those two are absent from both
solves, so the case never arises — the gap is a true restricted re-solve at all 31 seats that carry
ballots, and reads 0.000 at the two that do not because their row is in neither solve. The remaining
restrictions are the ones named above: labelled rows only, top 7–9 candidates only, and refusal
priced at zero because the fixture does not record the refusal price.

[read] The two figures the brief already had reproduce exactly through this harness — `confidence`
at 0.721 is the brief's `fit` per seat, and `margin` at 0.468 is the brief's `decided` per seat — so
the harness agrees with the earlier measurement before any new figure is read off it.

### Where each figure fails, seat by seat

[read] The five wrong seats, named, with the three figures worth reading. `none` is a seat with no
ballots.

| Wrong seat                      | extent lead | null quantile | assignment gap | right-seat median      |
| ------------------------------- | ----------- | ------------- | -------------- | ---------------------- |
| `features-2570-1747/2071:11929` | −0.132      | 0.964         | 0.117          | −0.094 / 1.000 / 1.428 |
| `features-2570-1747/2071:11939` | none        | none          | 0.000          | —                      |
| `login-3678-6002/3448:8863`     | −0.117      | 0.968         | 0.031          | —                      |
| `navbar-2683-3451/2821:4537`    | −0.538      | 0.989         | 2.338          | —                      |
| `navbar-2683-3450/2821:4511`    | −0.219      | 1.000         | 1.614          | —                      |

[read] The shape of the failure is the same in every figure. The two `features` and `login` seats
are near-ties the ballots do register — their unexcluded margins are 0.031 and 0.082 against a right
median of 0.265 — but the two `navbar` seats are not near-ties at all: `2821:4537` won by 4.161 to
1.823, an unexcluded margin of 0.562, above the right-seat median on every margin figure. The
element the design states for it is not in the recorded ballots, so no figure read off those ballots
can prefer it. Any single figure must therefore cover two unrelated defects — a lineage near-tie and
a confidently seated wrong element — and none of the fifteen does.

[read] `identity lead` is 0.000 on all five wrong seats and has a right-seat median of 0.000 too:
the identity terms (`text`, `label`, `mark`) are silent on every seat of this corpus, right or
wrong, which is why `outscored` costs nothing here and why nothing in the ballots says _which_
element a candidate is.

## Grading

| Method                                                                                                                                                                                                                                           | Grade               | Criteria            | What it actually says                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Measured                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| **Cycle consistency**, Yan, _Toward More Robust Graph Matching_ (SJTU ThinkLab), read in `pdfs/s-thinklab-sjtu-edu-cn-src-gm-survey-pdf-gm_survey.pdf`; catalogued at `papers/surveys.md:15`                                                     | **B**, routes **D** | 1 ✓ 2 ✓ 3 ✗ 4 ✓ 5 ✗ | The only place in the corpus that states our question and answers it. Verbatim: the correspondence between `G1` and `G2` "shall be consistent with an derived one through an intermediate graph `G3`: namely `X12 = X13 X32`. It is also termed as cycle consistency in literature… **consistency is the necessary condition for ideal ground truth bijections** among multiple graphs. Hence the **consistency violation extent can partially reflect the matching accuracy**." It then says why the score cannot: "affinity function may not always increase with the matching accuracy and even the global maximum of affinity score may not correspond to the ground truth matchings." That is exactly the dependence `check-answer.md` already documents. **But the construction needs three graphs.** With two it reads `X12 = X12 · I`, satisfied by every assignment. | **0.500**, see the triangle section |
| **Multi-graph cycle-consistency as a solver**, Yan et al., _A short survey of recent advances in graph matching_, ICMR 2016 (`papers/surveys.md:14`, DOI 10.1145/2911996.2912035)                                                                | **C**               | 1 ✓ 2 ✗ 3 ✗ 4 ✓ 5 — | The catalogue row says "multi-graph matching with cycle-consistency, and learned affinities, give the real gains". Read as written this is a **solver** for matching N ≥ 3 graphs jointly, a consistency _regulariser in the objective_, not a correctness check on a pairing already made. The accuracy-estimate reading is the companion survey's, graded above. Citing this row as a per-seat correctness signal would be a misreading.                                                                                                                                                                                                                                                                                                                                                                                                                                    | n/a                                 |
| **Reciprocal best hits / mutual nearest neighbour**, Tatusov, Koonin & Lipman (COGs), _Science_ 1997 (`papers/biology.md:122`, DOI 10.1126/science.278.5338.631); LoFTR (`papers/stability-evaluation.md:131`); QDTrack line (`:105`)            | **D**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 ✗ | The two-graph degeneration of cycle consistency, and the thing to try when the third graph is missing. Measured as `reciprocal margin`: **AUC 0.389**, worse than chance, interval [0.057, 0.667]. It reads 1.000 on two of the four scorable wrong seats, because no other labelled design node ever bid for the element those seats took. `papers/biology.md:190` already says why in its own field: "Reciprocal best hit is a _seed_, not an answer." Reject for this purpose, measured, not reasoned.                                                                                                                                                                                                                                                                                                                                                                     | **0.389**                           |
| **Global k-best / second-best complete assignment**, Murty 1968 (`papers/assignment.md:69`); Cox & Hingorani 1996 (`papers/data-association.md:17`); Pedersen et al. 2008 reoptimisation (`papers/assignment.md:70`)                             | **B**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 ✗ | What `margin` was reaching for, and the brief is right that it is defined where the per-edge margin is not. Implemented as the cost of forbidding this one seat and re-solving — the per-seat form of the k-best gap, which is cheaper than ranking K assignments and answers the per-seat question directly. **AUC 0.671** on all 33 seats, interval [0.419, 0.804]. It is the only ballot-free figure that scores the two carried seats, and it reads 0.000 on both, so it is the only figure with any signal on `2071:11939`. Still read off the same costs, so criterion 4 fails and the ceiling is the same.                                                                                                                                                                                                                                                             | **0.671**                           |
| **Stability radius / sensitivity of the LAP**, Michael, Wood, Chapman & Shames 2020, arXiv 2005.11792, read in full (`papers/stability-evaluation.md:11`, `shortlist.md` §1.2)                                                                   | **D**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 ✗ | Read in the PDF, the paper asks "how much can all of the individual assignment weights be perturbed without changing the optimal assignment", and offers the bound to "prevent assignment churning in a multi-vehicle guidance scenario". It answers **when a re-match is allowed**, not whether this match is right. Its one sentence that sounds like ours — "when the optimal assignment with the noisy measurements is optimal with respect to the ground truth" — is about measurement noise on known-correct weights, not about weights that score the wrong thing. Measured in its direct form as perturbation survival: **AUC 0.668** at noise 0.1, **0.654** at 0.5. `shortlist.md` §1.2 files it under stability, correctly.                                                                                                                                        | **0.668**                           |
| **Perturbation curve**, Mohanty & Louis 2020, arXiv 2012.05437; Chatterjee 2009, arXiv 0907.3381 (`papers/physics.md:96,151`, `shortlist.md` §1.9)                                                                                               | **C**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 ✗ | Chatterjee's equivalence — multiple near-optimal valleys ⟺ sensitivity to perturbation — is a theorem about **degeneracy**, and `shortlist.md` already adopts it as the stability regression test. Taken as a correctness figure it inherits the same ceiling, measured above. Its real contribution to this question is negative and useful: it proves that a near-tie cannot be made stable by post-processing, so a figure built on near-ties can only ever find the subset of wrong seats that are near-ties, which here is two of five.                                                                                                                                                                                                                                                                                                                                  | **0.654–0.668**                     |
| **Lowe's ratio test**, Lowe, IJCV 2004 §7.1, read in full (`papers/stability-evaluation.md:111`, `shortlist.md` §1.2)                                                                                                                            | **D**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 ✗ | Two things the catalogue row does not say, both read in the PDF. **First**, Lowe himself excludes same-object rivals: "we define the second-closest neighbor as being the closest neighbor that is **known to come from a different object** than the first". `readDiffers`' lineage exclusion is therefore faithful to the paper, not a deviation from it. **Second**, the famous numbers — "we reject all matches in which the distance ratio is greater than 0.8, which eliminates 90% of the false matches while discarding less than 5% of the correct ones" — are measured "against a database of **40,000 keypoints**". The statistic earns its power from a large pool in which a false match has many near-equal rivals. A seat here has 7 to 9 candidates, most of them kin. Measured both ways: with exclusion **0.468**, without **0.481**.                       | **0.481**                           |
| **Eccentricity test**, Narayanan & Shmatikov 2009 (`papers/stability-evaluation.md:35`)                                                                                                                                                          | **D**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 ✗ | The same margin idea normalised by the spread of the candidate scores, plus "a reverse-match check to suppress false propagation" — which is the mutual-best check graded above. Measured: **AUC 0.407**. Normalising by the spread makes it worse than the raw margin, because the two confidently-wrong `navbar` seats have a wide spread and so score high.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | **0.407**                           |
| **A-contrario / Helmholtz NFA**, Desolneux, Moisan & Morel 2003 (`papers/perception.md:23,130`, DOI 10.1016/j.jphysparis.2003.09.006, paywalled)                                                                                                 | **D**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 ✗ | The corpus's one parameter-free threshold: report a structure only when its expected number of false alarms under a random null is below 1. `papers/perception.md:130` calls it "the _one_ idea" to take. Measured against the only null this fixture affords: **AUC 0.699**. Two separate failures. The ordering is a per-frame rescale of the score, so it is not independent evidence; and **the threshold is unreachable** — the smallest NFA over all 31 seats is 0.955, so NFA < 1 admits one seat of 31 and would refuse 27 right seats. With at most ~100 rejected ballots per frame the null cannot resolve a false-alarm rate below 1 at all.                                                                                                                                                                                                                       | **0.699**                           |
| **Null model from page-shuffled pairs / Fellegi–Sunter `u`**, Winkler RR2000/05 (`papers/information-theory.md:36,163,185`); `papers/text-as-evidence.md:25`                                                                                     | **B**               | 1 ✓ 2 ✓ 3 ✗ 4 ✓ 5 — | The right shape for a truth-free null and the one family here that is genuinely independent of the chosen ballots: estimate `u` by shuffling design nodes against DOM nodes, and read a seat's agreement against it. `shortlist.md` revision 2 item 3 already promotes it. It needs the unlabelled candidate-pair pile, which this fixture does not hold — the within-frame rejected ballots used as a stand-in are drawn from the same page and the same scorer, which is why `null quantile` (**0.731**) tracks the score.                                                                                                                                                                                                                                                                                                                                                  | **0.731** as a stand-in only        |
| **Conformal prediction sets**, Angelopoulos & Bates arXiv 2107.07511; Vovk cross-conformal arXiv 1208.0806; RAPS arXiv 2009.14193 (`papers/information-theory.md:86–102,167`, `papers/stability-evaluation.md:129`, `shortlist.md` rev-2 item 2) | **C**               | 1 ✗ 2 ✓ 3 ✓ 4 ✗ 5 — | The strongest guarantee in the corpus and the planned ambiguity output, and `shortlist.md` is right that coverage holds at tiny `n`. It is not an answer to _this_ question: the quantile is calibrated on labelled pages, so it needs ground truth at calibration time and fails criterion 1. The brief's own frame-level measurement (APS, leave-one-page-out, α 0.1, set size, AUC 0.745, bootstrap [0.444, 0.963]) is the same ceiling as the per-seat figures here. Not re-measured.                                                                                                                                                                                                                                                                                                                                                                                     | 0.745 (brief's)                     |
| **Score→probability calibration**, Platt / isotonic / temperature (`papers/information-theory.md:75–84`, `papers/stability-evaluation.md:113–134`)                                                                                               | **D**               | 1 ✗ 2 ✓ 3 ✓ 4 ✗ 5 — | Every member needs labels, and a calibrator is monotone in the score, so it cannot change any AUC in the table above. Rejecting this is not a judgment: a monotone map of `confidence` has AUC 0.721 by construction.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 0.721 by construction               |
| **Dustbin / priced no-match**, SuperGlue arXiv 1911.11763 (`papers/stability-evaluation.md:130`, `shortlist.md` §1.3)                                                                                                                            | **C**               | 1 ✓ 2 ✓ 3 ✓ 4 ✗ 5 — | Gives every item an explicit "no match" outcome, which the solver already has as its refusal columns. It changes _whether_ a seat is taken, not whether a taken seat is right, and the refusal price is not recorded in this fixture, so the restricted solves here price refusal at zero. Named as a limit of the gap and survival numbers, not as a candidate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | n/a                                 |
| **Probabilistic spectral matching**, Egozi, Keller & Guterman, TPAMI 2013 (`papers/graph-matching.md:26`, DOI 10.1109/TPAMI.2012.144)                                                                                                            | **C**               | 1 ✓ 2 ✓ 3 ✗ 4 ✗ 5 — | Reinterprets the matcher's own eigenvector as a marginal match probability and "gives calibrated per-pair confidences, which matters if you want to threshold 'no match'". It is a re-reading of the same affinity, so criterion 4 fails by construction — the defect `check-answer.md` names is not that our confidence is uncalibrated, it is that it is read off the ballots that chose the seat.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | n/a                                 |
| **Edit-script size as a truth-free proxy**, GumTree/IJM line (`papers/ast-diffing.md:74`)                                                                                                                                                        | **D**               | 1 ✓ 2 ✗ 3 ✗ 4 ✓ 5 — | The only other truth-free quality proxy in the corpus, and the catalogue already records its refutation: "a shorter script is not necessarily the _intended_ one — this is explicitly criticised by Fan et al. 2021 and by Alikhanifard & Tsantalis", and it is configuration-dependent. It is a per-revision aggregate, not a per-edge verdict.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | n/a                                 |
| **GOSPA**, Rahmathullah et al. arXiv 1601.05585; **IDF1 / HOTA AssA**                                                                                                                                                                            | **D**               | —                   | Settled by `grade-data-association-2026-12-29.md` and `grade-geometric-sets-2026-12-29.md`: GOSPA "supplies accounting, no probability of a false match"; IDF1 and the deep trackers require ground truth. Not re-derived.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | n/a                                 |

## Where the brief is wrong

[read] **Every hit count in the brief is low, and the zeroes are not all zeroes.** Re-counted on
disk, case-insensitively, over hyphenated, spaced and unhyphenated spellings:

| Term                                          | Brief | Measured on disk   |
| --------------------------------------------- | ----- | ------------------ |
| `cycle[- ]?consisten`                         | 0     | **2, in 1 file**   |
| `conformal`                                   | 15    | **22, in 2 files** |
| `unsupervised`                                | 9     | **12, in 3 files** |
| `\bNFA\b` \| `number of false alarm`          | 3     | **6, in 1 file**   |
| `mutual (nearest\|best)` \| `reciprocal best` | 1     | **3, in 2 files**  |
| `bootstrap`                                   | 5     | 5, in 3 files      |
| `a[- ]?contrario`                             | 2     | 2, in 1 file       |
| `ratio test`                                  | 1     | 1, in 1 file       |
| `null[- ]model` \| `null hypothes`            | 2     | 2, in 1 file       |
| `self[- ]?supervis`                           | 1     | 2, in 1 file       |
| `permutation test`                            | 0     | **0, confirmed**   |
| `false discovery`                             | 0     | **0, confirmed**   |

[read] Two further terms the brief did not count and should have: `k-best|m-best|murty` **19 hits**
and `stability radius` **3 hits** — the global k-best gap and its sensitivity theory are both
already in the corpus with papers attached, so neither was a gap to be filled by this lane.

[read] **"The 5 wrong seats are each a sibling, parent or child of the right element" does not hold
for all five.** For `navbar-2683-3451/2821:4537` the seated element
`/S0QHjA/xZE4zQ/-ZGVZA/et_xlA` beat its runner-up 4.161 to 1.823 and the runner-up is a nephew, not
kin: the two paths diverge at the shared parent `-ZGVZA`, so it is neither an ancestor nor a
descendant of the seated element and `readDiffers` admits it. Its recorded `margin` of 0.562 is therefore already an
unexcluded margin — the lineage exclusion removed nothing at that seat. The same holds for
`navbar-2683-3450/2821:4511` at 0.482. So the brief's cause explains the three seats whose margin
reads 1.000 and does not explain the two that read 0.482 and 0.562; those two are a different defect,
which is also what the existing test note on `outscored` says about this corpus.

[read] **"Measure it even though it is obvious" was the right instruction and the obvious answer is
wrong.** Removing the lineage exclusion moves AUC from 0.468 to 0.481 — inside the noise of a
[0.228, 0.667] interval. The exclusion is not what breaks the margin.

## Where the catalogue is wrong, and what the abstracts hid

[read] **`papers/surveys.md:14–15` undersells its own strongest row.** Both Yan rows are catalogued
as solver advice — "prefer multi-graph, cycle-consistent formulations over single-pair relaxations".
The PDF of the second one contains the corpus's only statement of the question this lane was given,
and its only answer: consistency violation as an accuracy estimate, together with the explicit
warning that the affinity maximum need not be the ground-truth matching. A reader who stopped at the
table row would conclude the corpus has nothing on truth-free correctness. It has one thing, and it
is in that PDF.

[read] **The Lowe row hides the exclusion rule and the pool size.** `papers/stability-evaluation.md:111`
quotes the 0.8 threshold and its 90%/5% numbers without the two conditions §7.1 attaches: that the
second-closest neighbour is defined as one _known to come from a different object_, and that the
numbers are measured against 40,000 keypoints. Both conditions decide whether the test transfers.
Neither does here.

[read] **`papers/perception.md:130` recommends NFA < 1 as "the _one_ idea" without a note on sample
size.** The threshold is parameter-free only in the sense that it needs no constant; it still needs a
null with enough mass below 1/n. Measured here, the smallest achievable NFA is 0.955, so the
threshold is decorative at this scale.

## What is still untested, and the experiment for each

[inferred] One candidate could clear the bar and cannot be tested on this fixture. The other, the
triangle, was built and is reported in the section after this one.

1. **Geometric verification against the voted offset.** `papers/geometric-sets.md:23,86` has RANSAC
   with the observation that for a pure 2-D translation the minimal sample is **one** pair, so all
   `mn` hypotheses can be enumerated exhaustively and the largest consensus set taken — and
   `shortlist.md` §1.5 already has translation voting in the pipeline. A seat's residual against the
   globally voted offset is a per-seat inlier/outlier verdict that needs no truth and no second
   solve. **It is not computable here**: the labelled fixture records an element's name but not its
   box, so there is no geometry to take a residual against. **Experiment:** record the two boxes per
   seat in the fixture, then score the residual. Note that `extent lead` — the best figure in this
   grading at 0.745 — is a shadow of this one, read off the `extent` term instead of off boxes, which
   is mild evidence the geometric form is worth the fixture work.

[inferred] A third thing worth saying plainly: the bar may be the wrong instrument for a corpus with
five wrong seats on four pages. A 90% interval from six pages is roughly [AUC − 0.3, AUC + 0.2] for
every figure measured here, so a candidate would have to be nearly perfect to clear a lower bound of
0.5 with any margin. That is an argument for more labelled wrong seats, not for lowering the bar, and
it is why nothing is shipped here.

## The triangle, built and measured

[read] This grading first named the `fom-com-dom` triangle as the one figure independent of the
ballots that chose the seat. It was then built: `scripts/build-seat-ballots.ts` now reads the
`fom-com`, `com-dom`, `fom-src`, `com-src`, `fom-fom` and `dom-dom` edges of each labelled frame at
the revision it was answered at, and `readCycleAgreement` and `readComponentJoin` score them beside
the other figures. The store reproduces the previously committed fixture exactly by value, so these
are the same seats at the same revisions.

[read] **There are three routes from a design node back to the element it was seated on, and all
three are refuted.**

| Route                                              | Closes on the labelled seats    | Independent of the seat | AUC                      |
| -------------------------------------------------- | ------------------------------- | ----------------------- | ------------------------ |
| `fom-com` then `com-dom`                           | **0 of 39**                     | would be                | — (3 scorable, all 0)    |
| `fom-src` against `com-src` on the stamped element | **33 of 33**                    | **no**                  | **0.500**, constant at 1 |
| `fom-fom` and `dom-dom` canonical membership       | 2 edges in 6 frames, 0 labelled | **yes**                 | — (nothing to score)     |

[read] **Route 1 does not compose.** The `com` model carries two disjoint key spaces. `fom-com`
names a catalogue key — `src/routes/footer.tsx#Logo`, `lucide-react#Menu`, reason `name` — while
`com-dom` starts from a stamped element path identical to its own `dom` key, reason `stamp`. Five of
the 39 labelled design nodes have a `fom-com` edge at all and none of the 39 closes the triangle,
because the component a design node is _named through_ is never the component node a page element is
_stamped from_. A second reading of the code confirms it at `components/fom-com.ts:31-32,95-100`
against `identity/trees.ts:36,117-129`.

[read] **Route 2 closes on every seat and is circular.** `settle.ts:654` builds the `fom-src` edges
with `carried: reviveMapping({edges: [...concluded.edges, ...stampEdges(first.stamps)]})`, and
`concluded.edges` are the `fom-dom` edges just solved. `projectedOnto` (`joins.ts:441-447`) then
looks the partner up by `solved.right.key`, finds the instance at that DOM key, finds the authored
site at the instance key, and emits `right: site.right` with `reason: {by: 'carried', from:
solved.right}`. The route is therefore not merely biased by the seat — **it is the seat, composed
with the stamp on the element the seat took**. Measured: all 33 paired seats close it and all 33
agree, the five wrong seats included, so the figure is constant at 1 and reads exactly chance. This
is Yan's `X12 = X12 · I` degeneracy arriving in the data: a third structure that was derived from the
first two is not a third structure.

[read] **Route 3 is independent and has no coverage.** `settle.ts:637-640` builds the canonical
edges as `absorbedUnits('fom-fom', designUnits(left))` and `absorbedUnits('dom-dom',
pageUnits(first.dom))`, and `designUnits` reads only the design tree while `pageUnits` reads only the
DOM tree — neither takes the mapping, so both legs are genuinely free of the seat. The consistency
statement is available and exact: a design node that is a member of a canonical unit must be seated
inside the element that unit was seated on. Measured over all six frames: **2 design nodes are a
member of a canonical unit at all**, both in `bento-3678-5042`, both hold, and **neither is a
labelled seat**. The figure that would be evidence has no labelled seat to be read at.

[inferred] So the corpus's one answer to this question is not merely unmeasured here — it is
measurably unavailable. Two of its three instantiations are blocked by the shape of the mapping
rather than by the size of the corpus, and the third is blocked by the corpus. **The experiment to
unblock route 3 is not more labelling of the same frames but a frame whose design nests groups that
paint nothing inside units**, which is what `paintsNothing` in `canonical.ts` collects; `bento` is
the only frame of the six that has any, and it has two. A frame chosen for that property would give
the only truth-free, seat-independent consistency check the mapping can state, on seats a label can
score.

## How much I read

[read] 23 topic files on disk in full for the grep sweep, with targeted reads of
`stability-evaluation.md` (§1 sensitivity, §margin, §calibration), `information-theory.md` (§5
calibration, §6 conformal, §closing), `perception.md` (a-contrario rows and closing), `surveys.md`,
`biology.md` (COG row and closing), `assignment.md` (top-k section), `data-association.md`,
`graph-matching.md`, `ast-diffing.md` (evaluation section), `physics.md` (closing) and
`geometric-sets.md` (RANSAC rows). `shortlist.md` in full: revision-2 changes, §1.2, §1.3, §1.9, §4.
Five PDFs extracted and read: `gm_survey.pdf` (the cycle-consistency passage in full),
`2005.11792.pdf` (abstract and introduction), `ijcv04.pdf` (§7.1 in full), with `2012.05437` and
`0907.3381` consulted through their catalogue rows and `shortlist.md` §1.2 rather than re-read, since
that grading is already recorded there. Of the 830 PDFs on disk, three were opened; the rest were
filtered out by the sweep as answering a different question.

[read] Seventeen figures implemented and measured, 33 labelled seats, 2000 bootstrap draws per
figure, two assertions in `test/unit/labelled-seats.unit.test.ts` holding the whole table and the
canonical coverage. The store was copied with `sqlite3 .backup` and read read-only;
`scripts/build-seat-ballots.ts` reproduces the previously committed fixture exactly by value from
that copy, which is what licenses extending it. `codex` was consulted once, on whether the `fom-src`
leg is independent of the seat; its three code citations were checked against the files before being
used, and it also supplied the `fom-fom`/`dom-dom` route, which this grading had missed and which is
the only independent one of the three.
