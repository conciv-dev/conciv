# Reading the stability & evaluation papers

Date: 2026-12-29. Subject: `~/Public/research/design/papers/stability-evaluation.md`, checked against the
PDFs in `~/Public/research/design/pdfs/`.

Every claim below is tagged **[read]** (I opened the PDF and read the passage; quotes are from the
extracted text) or **[inferred]** (my reasoning on top of what I read, or on top of our code). Nothing
is tagged from an abstract alone; where I only had an abstract I say so and make no claim.

No test suite was run. No `src/` file was changed.

## 0. Honesty ledger, first

The catalogue's tables hold **66 rows**. Thirteen of those rows carry no retrievable PDF — the
catalogue itself marks them "no free PDF", "landing/DOI only" or "budget exhausted". The remaining 53
rows, plus the inline paper lists in the ID-switches and calibration sections, give **68 distinct PDF
URLs**. I matched **66 of 68** to files in `pdfs/`. The two unmatched are the CLEAR MOT metrics paper
(`jivp-eurasipjournals.springeropen.com/counter/pdf/10.1155/2008/246309.pdf`) and Platt 1999
(`home.cs.colorado.edu/~mozer/.../Platt1999.pdf`) — neither is in `pdfs/` under any name I could find.

Tooling: there is no `pdftotext` or `pdfinfo` on this machine and no `pypdf`/`pymupdf`/`pdfminer` in
the Python environment. I wrote a content-stream extractor (`zlib` on the Flate streams, `ToUnicode`
CMap decoding, ligature mapping, `TJ` kerning turned into word breaks) and verified it against a paper
whose text I could sanity-check. It handles 43 of the 46 files I pointed it at.

**Of the papers I opened: 25 read in substance** (multiple sections each, including the section that
carries the claim the catalogue makes), **18 skimmed** (I grepped to one or two passages and only
report what I quote), **2 unusable** (see §1.3 and §6.5), and the rest of the 828-file corpus is
outside this topic and untouched.

The exact list is in §7. Read it before trusting any number above.

## 1. The headline claim does not survive

The question put to me was: the catalogue claims three independent literatures prove a two-threshold
hysteresis band is optimal under switching cost, naming Dixit 1989, Morse–Mayne–Goodwin 1992 and
Canny 1986.

### 1.1 None of the three is readable, and the catalogue says so on its own face

**[read]** `papers/stability-evaluation.md` line 92 lists Canny 1986 as "no free PDF confirmed —
https://doi.org/10.1109/TPAMI.1986.4767851". **[read]** `papers/data-association.md` lines 106–107
list Dixit 1989 as "No free PDF — DOI `10.1086/261619`" and Morse, Mayne, Goodwin 1992 as "No free PDF
— DOI `10.1109/9.159571`". **[read]** I searched `pdfs/` (828 files) and `pdf-urls.tsv` (873 lines) for
all three by DOI fragment, author, title words and venue; there are **zero** hits. They were never
downloaded because they were never obtainable.

**[read]** `shortlist.md` §1.2 nevertheless files Morse and Dixit under the heading "**Papers (second
pass, independent confirmations with teeth**)" and states of Dixit: "proves the two-threshold band
(create ≠ destroy) is the _optimal_ policy under switching cost, and the band persists even as costs →
0." That sentence is doing the load-bearing work for the whole §1.2 design, and it is sourced to a
paper that nobody in this project has been able to open.

**[inferred]** So the claim is not _refuted_ by the papers — it is _unsupported_. That is a different
and in some ways worse status: the design rests on three summaries whose provenance is a search-engine
snippet. The honest statement is "we believe a two-threshold band is right and have not read the
evidence", not "three independent literatures prove it".

### 1.2 The one hysteresis paper we _do_ have says something narrower

`pdfs/ip-org-content-qt6sq596fq-qt6sq596fq-pdf-qt6sq596fq.pdf` is Hespanha, Liberzon & Morse,
"Hysteresis-based switching algorithms for supervisory control of uncertain systems", _Automatica_ 39
(2003) 263–272. It is catalogued in `data-association.md`, not in `stability-evaluation.md`, and
flagged "⚠️ **unverified**". It is genuine and readable, and it is the closest living witness to the
Morse–Mayne–Goodwin 1992 claim because it cites that paper for exactly the mechanism in question.

**[read]** §1, on what Morse–Mayne–Goodwin 1992 actually contains: "An example of such a switching
logic is the _hysteresis switching logic_ described in Middleton, Goodwin, Hill, and Mayne (1988),
Morse, Mayne, and Goodwin (1992). According to this logic, a switch occurs when the monitoring signal
that corresponds to the controller currently in the feedback loop exceeds the smallest monitoring
signal by a prespecified positive number, called the _hysteresis constant_. Using a multiplicative
hysteresis constant instead of an additive one, one arrives at the _scale-independent hysteresis
switching logic_".

So three corrections to the shortlist's one-line summary of Morse 1992:

1. **[read]** Morse–Mayne–Goodwin's constant is **additive**, not multiplicative. The multiplicative
   `(1+h)` form the shortlist attributes to Morse 1992 is the _scale-independent_ variant, introduced
   in Hespanha (1998) and studied in this 2003 paper. The shortlist's "a challenger must beat the
   incumbent by a _multiplicative_ margin (1+h)" is attributed to the wrong paper.
2. **[read]** The guarantee is not "provably prevents chattering" unconditionally. Lemma 1 (the
   scale-independent hysteresis switching lemma) requires "the signals `N_p`, `p ∈ P` are continuous
   and **monotone increasing**, and that there exists a number `ε > 0` such that `N_p(0) ≥ ε ∀ p ∈ P`",
   and `P` must be **finite** (`P = {1, 2, …, m}`). Under those hypotheses it bounds the number of
   switches on an interval:

   > `N(t, t₀) ≤ 1 + m + (m / log(1+h)) · log( N_l(t) / min_{p∈P} N_p(t₀) )`

   That is a _finite bound on the switch count_, not a proof that switching stops. **[read]** §1 is
   explicit that terminating switching needs more: the earlier logics "guarantee that switching stops
   in finite time" only "For a finite family of monitoring signals satisfying suitable assumptions",
   and this paper's whole point is to handle the continuum case _without_ relying on termination.

3. **[read]** Chattering avoidance has its own separate precondition, stated in §2: "if `μ_p`, `p ∈ P`
   are uniformly bounded away from zero, i.e., if for some `ε > 0` we have `μ_p(t) ≥ ε` for all
   `p ∈ P` and all `t ≥ 0`, then infinitely fast switching (chattering) is avoided."

**[inferred]** What transfers to us: the multiplicative-margin rule is real and has a switch-count
bound, but the bound is `O(m log(range)/log(1+h))` and degrades as `h → 0`. The monotone-increasing
hypothesis is the one we cannot satisfy — our per-pair scores are not accumulated monitoring signals
that only grow; they are recomputed each run and can move either way. The bound therefore does not
apply to us as stated. What _does_ transfer is the shape: a multiplicative band `(1+h)` on the
incumbent is a principled mechanism with a known failure direction, and `h` buys switch-count linearly
in `1/log(1+h)`.

### 1.3 Canny: nothing read, and the "generalises to" step is the catalogue's own

**[read]** No Canny PDF exists in the corpus. **[inferred]** The catalogue's summary — "accept above
T_high, keep above T_low only if connected to something already accepted" — is a correct statement of
hysteresis thresholding as everyone teaches it, but the row's `Use` column promises a **criterion**,
and its last clause ("generalises to 'keep the existing match while it stays above the low
threshold'") is an analogy the catalogue authors made, not a result from a paper. The generalisation
is not innocent: Canny's low threshold is gated on **spatial connectivity to an already-accepted
pixel**, which is what stops the low threshold from admitting isolated noise. Our stabiliser has no
analogue of that connectivity condition (see §5.2) — it keeps an incumbent on margin alone. Dropping
the connectivity gate drops the thing that made Canny's band safe.

### 1.4 Verdict

The two-threshold band may well be the right design. **The claim that three independent literatures
prove it optimal under switching cost is not supported by anything in this corpus.** One of the three
named papers is absent, one is absent and misattributed in its key detail, one is absent entirely. The
single readable paper in that lineage gives a switch-_count bound_ under hypotheses our scores do not
meet, not an optimality proof.

## 2. Where the catalogue is wrong

Rows not listed here either survived reading or were not read; the distinction is in §7.

### 2.1 Euzenat row points at the wrong paper — hard error

**[read]** The row "Semantic Precision and Recall for Ontology Alignment Evaluation | Euzenat | 2007 |
IJCAI | https://www.ijcai.org/Proceedings/07/Papers/056.pdf" resolves to a file whose text begins:

> "Abstract — Subsets of the Negation Normal Form formulas (NNFs) of propositional logic have received
> much attention in AI and proved as valuable representation languages for Boolean functions. In this
> paper, we present a new framework, called VNNF, …"

with authors Hélène Fargier (IRIT-CNRS) and Pierre Marquis (CRIL-CNRS). That is "On Valued Negation
Normal Form Formulas", IJCAI 2007 — a different paper by different authors on an unrelated subject.
The catalogue's whole `Summary` and `Use` for that row ("Replaces set-overlap precision/recall with
measures based on semantic consequence… **criterion** (relaxed P/R)") describes a paper the link does
not reach. The catalogue's opening sentence — "Every link below returned HTTP 200 with
`application/pdf`" — is true and entirely beside the point: a 200 proves a file exists, not that it is
the right file. This is the clearest demonstration in the corpus that link-checking is not reading.

**[inferred]** The relaxed-precision/recall idea may still be worth having, but we currently have no
read source for it and should not cite the row.

### 2.2 Michael et al. 2020 (LAP): the ∞-norm framing and the degeneracy takeaway are both wrong

Row: _Global Sensitivity Analysis for the Linear Assignment Problem_, arXiv 2005.11792. Catalogue
summary: "Derives a stability radius in the ∞-norm from the optimality gap to the second-best
assignment. Gives an interval inside which no reassignment can be optimal."

- **[read]** The paper never mentions a norm. Zero occurrences of "norm" in the full text. It derives a
  _per-edge box_, not a ball: Theorem 1 says that given one allowable perturbation `Δ`, any `Δ'` with
  `δ'_ij ≤ δ_ij` on assigned edges and `δ'_ij ≥ δ_ij` on unassigned edges is also allowable — an
  **orthant**, not a symmetric ball. The "∞-norm" phrasing is imported from a different paper (see
  §2.3) and changes the geometry.
- **[read]** It is not derived from the gap to the second-best _assignment_. It is built from
  **element-wise sensitivities** `s_ab`, each of which is defined (eq. 6) as the cost difference
  between the optimum and the optimum **re-solved with edge `(a,b)` forced to the opposite state**
  (constraint 7d). Proposition 1 then scales them: `δ_ij = s_ij / (2N)` where `N` is the maximal number
  of assigned edges. So the computable quantity is "`|E|` constrained re-solves, divided by `2N`", not
  "the gap to second best". **[inferred]** The catalogue's cross-cutting item 1 ("Optimality gap to the
  second-best assignment → ∞-norm stability radius") is a _different_ and much cheaper criterion than
  anything this paper provides, and it is silently substituted for it.
- **[read]** Algorithm 1 is an iterative refinement: compute sensitivities, scale by `2N`, recompute
  sensitivities of the perturbed weights, repeat until all are zero. Proposition 2 proves convergence
  but gives no iteration count. **[inferred]** The `Use: **criterion**` column therefore hides a cost
  of `O(iterations × |E|)` constrained assignment solves. At our scale that is not a per-run check; it
  is an offline analysis.
- **[read]** §II, on degeneracy: "In this paper we assume that the initial optimal assignment is
  unique, as the presence of degeneracy in the beginning significantly complicates the discussion.
  Degeneracy in the initial assignment will be studied in future work." The catalogue's §1 takeaway —
  "Degeneracy means basis-level reasoning is useless; reason about the assignment itself" — is not
  this paper's finding. This paper **assumes degeneracy away**. Since near-ties are precisely our named
  failure mode, the row's applicability to us is weaker than the catalogue states, not stronger.

### 2.3 Friedlander 2026 (smoothed stability radii): the summary inverts the result

Row summary: "Worst-case stability radius of a 0/1 program (assignment included) can be 0 because of
degeneracy. Under smoothed/random perturbation the radius is bounded away from 0 w.h.p. Explains why a
margin test works on real data despite adversarial counterexamples."

- **[read]** Abstract and §1. The reason a universal positive bound fails is not degeneracy: "A
  positive lower bound on the tolerance is not possible for all costs, because the tolerance can be
  arbitrarily small **when the two best vertices have nearly equal cost**." Near-tie, not degeneracy.
- **[read]** The guarantee is a _tail bound at a confidence level_, not "bounded away from 0 w.h.p." in
  the loose sense the summary implies. Theorem 3.1: `P[dist_∞(c+g) ≥ t] ≥ exp(−2 B_V t / σ) − 2t²/…`,
  with `B_V = σ√(2 log|V|)`, and for the `n×n` assignment problem the guaranteed order is
  **`σ/(n√log n)`**. **[read]** Worse for us: at the extremal (neutral) base costs "the stability
  radius … scaled by `2B_V/σ`, converges in distribution to a **standard exponential** variable"
  (Corollary 4.1), and the radius bound "is asymptotically sharp" for assignment. An exponential
  distribution puts mass arbitrarily close to zero. **[inferred]** So this paper does _not_ say a
  margin test is safe on real data; it says the radius has a known, small, exponentially-distributed
  scale, so a fixed fraction of instances will sit inside any fixed margin. For `n ≈ 30` elements that
  scale is `σ/(30·√3.4) ≈ σ/55`. That is a reason to expect flips, not a reason to stop worrying.
- **[read]** It _is_ this paper, not Michael et al., that supplies the gap↔radius conversion the
  catalogue wanted, and the conversion is **two-sided and loose** (eq. 1.4):
  `h_∧ · dist_∞(c) ≤ Δ(c) ≤ h_∨ · dist_∞(c)`, where `h_∧` is the least Hamming distance between two
  vertices and `h_∨` the largest between adjacent vertices. **[read]** Table 1: "For the assignment
  problem, `h_∧ = 4` and `h_∨ = 2n`, and the upper bound exhibits a linear dependence on `n`."
  **[inferred]** The usable, conservative form is therefore `dist_∞ ≥ Δ/(2n)`: the second-best-
  assignment gap, divided by twice the number of pairs, is a guaranteed per-cell tolerance. That is a
  real criterion, it is cheap once you have the second-best assignment, and it is a factor of `n/2`
  weaker than the catalogue's implied equality.

### 2.4 Michael et al. 2020 (bottleneck): wrong objective for us, and "robust" means something else

Row: _Uncertainty Intervals for Robust Bottleneck Assignment_, arXiv 2005.11795. Catalogue:
"Computes per-edge intervals in which the bottleneck assignment stays optimal."

- **[read]** Definition 2 defines robustness as the **bottleneck edge keeping its identity**: "Let
  `e* ∈ A(G)` be the bottleneck edge of the graph `G`. If `e* ∈ A(G̃)`, for the perturbed weight graph
  in Definition 1, then the bottleneck assignment `e*` is robust to the set of perturbations". That is
  invariance of one edge, not invariance of the matching.
- **[read]** §II: the objective solved is min-max via the threshold algorithm — sort edges descending,
  strip the largest while a maximum matching survives, with complexity `O(T(N)·N)` and
  `T(N) = O(|E|√|V|)` via Hopcroft–Karp.
- **[inferred]** Our `solver.ts` minimises **total** cost via `linearSumAssignment`. A bottleneck-
  optimal assignment is in general not sum-optimal, so neither the tolerance nor the "cheap to compute
  from the critical edge" property transfers. The row should be marked not-applicable rather than
  **criterion**.

### 2.5 Bernstein et al. 2017: not our problem, and the lower bound is someone else's

Row summary: "maintain a perfect matching under arrivals while bounding reassignments. Shows
`O(log² n)` amortized replacements suffice, and `Ω(log n)` is necessary. This is the exact
formalisation of 'how much flapping is unavoidable'."

- **[read]** §1: the setting is **unweighted maximum-cardinality** bipartite matching with
  **vertex arrivals only** — "the vertices on one side are given in advance (we call these the servers
  S), while the vertices on the other side (the clients C) arrive one at a time with all their incident
  edges". No weights. No deletions. **[inferred]** Our cost matrix is weighted and both sides change
  between runs, so neither the upper bound nor its protocol (shortest augmenting path, SAP) is about
  our object.
- **[read]** §1.1 attributes the lower bound elsewhere: "The lower bound of `Ω(n log n)` by Grove et
  al. [13] has not been improved since". It is not this paper's result, and it is a _total_ bound over
  `n` insertions (the paper is explicit: "we consider the **total** number of replacements during the
  entire sequence of insertions; this is exactly `n` times the amortized number").
- **[read]** And the moment you move to a load/cost objective the picture collapses: §6.2 proves
  `Ω(nL)` changes are needed for minimising maximum load, and "This lower bound holds even if the
  algorithm knows the entire graph `G` in advance". **[inferred]** That is the honest answer to "how
  much flapping is unavoidable" for anything cost-shaped: polylog is a _cardinality_-matching
  phenomenon and does not survive weights.

### 2.6 Mills-Tettey et al. 2007: complexity right, "minimal change" invented

- **[read]** Theorem 3 and §3: `O(kn²)` for `k` changed rows, columns or cells, against `O(n³)` from
  scratch; the repair is exact, not approximate; §6 gives measured timings. The catalogue's `O(kn²)`
  and "optimal, not approximate" are both **correct**.
- **[read]** But the paper contains no occurrence of "minimal change", "fewest", "as few", "churn" or
  "stability". The catalogue's cross-cutting item 2 — "Warm-start repair (dynamic Hungarian) so a small
  input change produces a **provably minimal change in the assignment**" — asserts a property the paper
  never claims. **[inferred]** It cannot claim it: the algorithm unmatches the `k` affected nodes and
  runs `k` Hungarian stages, and Hungarian stages are free to re-route augmenting paths through
  untouched rows. It returns _an_ optimal assignment cheaply; it does not return _the optimal
  assignment closest to the previous one_. Those are different guarantees and only the second one is
  about stability.

### 2.7 Narayanan–Shmatikov 2009: the margin is standardised, and the algorithm deliberately flips

- **[read]** The eccentricity test is not "score exceeds the second-best by a margin". It is, verbatim
  from the pseudocode, `eccentricity(items) = (max(items) − max2(items)) / std_dev(items)` — the gap
  **divided by the standard deviation of the whole score vector**. **[inferred]** That division is the
  substantive part: it makes the test scale-free across nodes of different degree and score range.
  Our `readMargin` (`solver.ts:16`) is `1 − second/best`, a ratio with no dispersion term, so it is
  Lowe's test, not Narayanan's; citing both for the same mechanism conflates two different
  normalisations. If our per-run score scale moves (it does — see §4.1), the dispersion-normalised form
  is the one that stays comparable.
- **[read]** The algorithm is explicitly **anti**-hysteretic. "Revisiting nodes. At the early stages of
  the algorithm, there are few mappings to work with, and therefore the algorithm makes more errors. As
  the algorithm progresses, the number of mapped nodes increases and the error rate goes down. **Thus
  the need to revisit already mapped nodes: the mapping computed when revisiting a node may be
  different** because of the new mappings that have become available." **[inferred]** The shortlist
  cites this paper in support of keeping incumbents. The paper's own design does the opposite: it
  changes earlier decisions on purpose, because early decisions are the least reliable. That is a
  direct counter-example to "keep the old match", from a paper the catalogue cites _for_ keeping it.
- **[read]** It also carries a reverse-match check (map `v` back to `u` with the graphs switched;
  reject on mismatch) — which the catalogue does mention, correctly.

### 2.8 Irving, Manlove & Scott 2008: the catalogue describes the wrong contribution

Row summary: "Formalises weak / strong / super-stability (super ⇒ strong ⇒ weak). Hardness and
polynomial cases depend sharply on which notion you pick."

- **[read]** The paper is "The stable marriage problem with master preference lists" (the catalogue
  appends "/ ties" to the title). It does not formalise the three stability notions — it _uses_ them,
  as established definitions, and studies what **master preference lists** do to the complexity
  landscape. Its own section-by-section summary: §2 "every instance of `smi-1ml` has a unique stable
  matching that can be found in linear time"; §3 existing hardness results "typically apply even in the
  much more restricted case of `smti-2ml`"; §4 various weak-stability problems "can typically be solved
  by simpler and more efficient algorithms than in the general case"; §6 algorithms for strong and
  super-stability that are "simpler, and in the case of strong stability, faster".
- **[inferred]** The result the catalogue missed is the one we actually want: **a master list on one
  side makes the stable matching unique and linear-time findable.** Uniqueness is run-to-run stability
  for free — there is no second answer to flip to. That is a far stronger argument for the shortlist's
  item (d) ("one deterministic global tie-break key reused across runs") than the Abdulkadiroğlu–
  Pathak–Roth row the shortlist cites for it, which is itself a "no free PDF" row.
- **[read]** One hardness detail worth carrying, from the paper's closing remarks: "Theorem 3.3 shows
  that `max smti-2ml` is NP-hard, even if the length of each man's individual list is at most `L₁` and
  that of each woman's individual list is at most `L₂`, where `L₁ = 4` and `L₂ = 3`." **[inferred]**
  Short candidate lists do not rescue maximum weak stability. Our candidate pruning will not buy
  tractability here; it buys speed only.

### 2.9 Artstein & Poesio 2008: the catalogue reverses the paper's conclusion on 0.8

Row summary: "…and why the 'κ > 0.8 = good' rule of thumb is unjustified."

- **[read]** The paper's actual position, §final: "In the experiment mentioned previously (Poesio and
  Artstein 2005) we found that only values above 0.8 ensured an annotation of reasonable quality
  (Poesio 2004a). **We therefore feel that if a threshold needs to be set, 0.8 is a good value.** That
  said, we doubt that a single cutoff point is appropriate for all purposes." It _endorses_ 0.8 as a
  default while warning against universality. The catalogue reports the warning as a debunking.
- **[read]** What the row gets right and undersells: for link-valued annotation the paper gives a
  concrete recipe. §4.4: anaphoric annotation "differs from the previous tasks because annotators do
  not assign labels, but rather create links", using the antecedent as a label would "count as a
  disagreement every time two coders agree on the discourse entity … but just happen to mark different
  words", and the fix is Passonneau's: use the emerging coreference **sets** as labels with a weighted
  coefficient, where "Passonneau (2006) offers a refined distance metric which she called MASI
  (Measuring Agreement on Set-valued Items), obtained by multiplying Passonneau's original metric `d_P`
  by the metric derived from Jaccard `d_J`: `d_M = d_P × d_J`". **[read]** With the caveat measured in
  the same paper: switching from antecedent-labels to chain-labels moved α and K in **opposite**
  directions — "The value of α increased … However, the value of K was drastically reduced, because
  hardly any coder identified all the mentions". **[inferred]** For us this is the directly usable
  thing in §6 of the catalogue: Krippendorff's α with MASI distance over _sets of paired elements_ is
  the chance-corrected agreement measure for a pairing, and the unweighted κ will mislead.

### 2.10 Greene et al. 2010: one knob is two knobs, and it is not an assignment

- **[read]** The matching rule is Jaccard over the step community and the stored front,
  `sim(C_ta, F_i) = |C_ta ∩ F_i| / |C_ta ∪ F_i|`, matched when it "exceeds a matching threshold
  `θ ∈ [0,1]`", with `θ = 0.3` in the paper's large run.
- **[read]** It is a threshold filter over **all pairs**, not a one-to-one assignment: "All pairs
  `(C_2a, F_i)` are compared", and the paper defines Merging ("two distinct dynamic communities
  `(D_i, D_j)` … match to a single step community") and Splitting ("a single dynamic community `D_i` …
  matched to two distinct step communities") as normal outcomes. The catalogue calls it "a concrete,
  minimal identity-continuation rule with **one knob**".
- **[read]** There is a second knob, and it is the one that matters for us: "Death: The dissolution of
  a dynamic community `D_i` occurs when it has not been observed … for at least **`d` consecutive time
  steps**." That is the grace period — the hysteresis-in-time the shortlist attributes to DeepSORT —
  and the catalogue's row omits it entirely while the cross-cutting section credits Greene for exactly
  it.

### 2.11 Och & Ney 2003: correct, and the reconciliation step is hidden

- **[read]** The catalogue's description of the S/P construction is **accurate**: "we finally generate
  a reference alignment that contains only those `S` connections on which both annotators agree and all
  `P` connections from both annotators", with `S ⊆ P`, recall `= |A∩S|/|S|`, precision `= |A∩P|/|A|`,
  `AER = 1 − (|A∩S| + |A∩P|)/(|A| + |S|)`.
- **[read]** What the row omits: it is **not** independent double annotation. "To increase the quality
  of the resulting reference alignment, the annotators are presented with the mutual errors and asked
  to improve their alignments where possible." **[inferred]** Any agreement figure computed on an
  Och–Ney-style gold set is post-reconciliation and therefore not an estimate of independent annotator
  agreement. If we copy the S/P protocol (we should — see §5.3) we must not also quote an inter-coder
  α from the reconciled sets.
- **[read]** Also hidden, and directly relevant to our "weights tuned on the same pages" worry: "It
  should be emphasized that all the training of the models is performed in a completely unsupervised
  way (i.e., no manual alignments are used). **From this point of view, there is no need to have a test
  corpus separate from the training corpus.**" That precondition is the whole licence for their
  protocol, and §5.4 below is about whether it holds for us.

## 3. What the abstracts hid

Constants, thresholds and preconditions that appear only in the body.

- **Lowe's 0.8 is conditioned on a specific regime.** **[read]** §7.1: "we reject all matches in which
  the distance ratio is greater than 0.8, which eliminates 90% of the false matches while discarding
  less than 5% of the correct matches. **This figure was generated by matching images following random
  scale and orientation change, a depth rotation of 30 degrees, and addition of 2% image noise, against
  a database of 40,000 keypoints.**" And the second-closest neighbour is defined adversarially: "If
  there are multiple training images of the same object, then we define the second-closest neighbor as
  being the closest neighbor that is known to come from a **different object** than the first."
- **Lowe says the ratio test does not solve the competing-candidate case.** **[read]** §7.3: "While the
  distance ratio test described in Section 7.1 will allow us to discard many of the false matches
  arising from background clutter, **this does not remove matches from other valid objects**, and we
  often still need to identify correct subsets of matches containing less than 1% inliers among 99%
  outliers." His remedy is a _global consistency_ stage (Hough voting in pose space), not a bigger
  threshold. **[inferred]** Two genuinely similar candidates competing is our near-tie case exactly, and
  it is the case Lowe says the ratio test does not cover.
- **Bertsekas's ε-CS slack is `nε`, and exact only below `1/n`.** **[read]** "Thanks to the `ε`-CS
  condition, it can be shown that the final assignment obtained is optimal within `nε`, and hence
  exactly optimal if the values `a_ij` are integers and `ε < 1/n`." The abstract says only "ε-complementary
  slackness condition to regulate the amount of descent approximation". **[inferred]** Treating ε-CS as
  "built-in hysteresis" (the catalogue's `Use` column) buys a slack that **grows linearly with problem
  size** and only becomes an exactness guarantee for integer costs — ours are real-valued log-ratios.
- **DeepSORT ran with `λ = 0`.** **[read]** §experiments: "Evaluation on test sequences were carried
  out using `λ = 0` and `A_max = 30` frames." The combined cost is `λ·d_motion + (1−λ)·d_appearance`,
  so `λ = 0` means the reported results use **appearance only**, with the Mahalanobis distance acting
  purely as a gate. The catalogue's ID-switch point 6 quotes the formula and never mentions that the
  headline numbers set the motion weight to zero. The headline itself: "ID switches reduce from 1423 to
  781 … a decrease of approximately 45%".
- **DeepSORT's confirmation period is three frames, and failure is fatal.** **[read]** "These new tracks
  are classified as tentative during their first three frames. During this time, we expect a successful
  measurement association at **each** time step. Tracks that are not successfully associated to a
  measurement within their first three frames are deleted." Not "3 of 5" — three consecutive.
- **HOTA must not be averaged in the wrong order.** **[read]** "Note that DetA and AssA should only be
  combined into HOTA **before** integrating over a range of `α` values, not afterwards." `HOTA_α =
  √( Σ_{c∈TP} A(c) / (|TP| + |FN| + |FP|) )`, `A(c) = |TPA| / (|TPA| + |FNA| + |FPA|)`, `DetA_α =
  |TP|/(|TP|+|FN|+|FP|)`, `AssA_α = (1/|TP|)·Σ A(c)`.
- **Local metrics cost `H` times more.** **[read]** Valmadre et al.: computing `H` horizons takes
  `O(H·T·K³)`, "roughly `H` times as expensive as MOTA and HOTA". Offsetting that: "One advantage of
  the local metrics is that they use the **optimal** correspondence, whereas MOTA and HOTA depend on
  approximations."
- **MOTA barely measures association at all.** **[read]** Valmadre §4, from 125 MOT17 submissions:
  "MOTA is highly correlated with detection and **barely represents identity switches better than the
  detection metric itself** (the dotted line)", while ATA "exhibits the strongest correlation with
  identity switches and the least with detection".
- **Different, equally defensible ground truths flip the conclusions.** **[read]** Milan et al. 2013
  evaluated one unchanged tracker against three published ground truths for the same `TUD-Stadtmitte`
  sequence: "the computed figures may vary greatly depending on what ground truth annotation is used",
  and when scoring one annotation against another "even when comparing the more complete annotations to
  each other (rows 4 and 6), the overall accuracy (MOTA) remains **below 70%**. … This is particularly
  problematic, since the output of the tracker given in Table 1 actually produces **better quantitative
  results than a different ground truth**."
- **AER can be gamed by predicting fewer links.** **[read]** Fraser & Marcu construct two hypothesised
  alignments with F-measure 0.50 and 0.375 and show "`1 − AER` for both of the hypothesized alignments
  is 0.5. … Because of this, it is possible to maximize AER by favoring precision over recall, which
  can be done by simply **guessing very few alignment links**." Conclusion 1: "AER is a misleading
  metric that should no longer be used." Their fitted weightings, which the catalogue summarises only as
  "a tuned precision/recall weight α": `α = 0.4` gave `r² = 0.85` on medium French, `α = 0.1` gave
  `r² = 0.90` on large Arabic, `α = 0.2` gave `r² = 0.94` on Romanian — i.e. **recall weighted far above
  precision**, and the best α differs per corpus. Also: "our results also suggest that better
  correlation will be achieved when using **Sure-only** annotation than with Sure and Possible
  annotation", and "we recommend using the Blinker guidelines as a starting point".
- **Binned ECE is a lower bound, and the understatement is a factor of two in practice.** **[read]**
  Kumar et al., Proposition 3.3 ("Binning underestimates error"), with the measured consequence: "if we
  use 15 bins as in [9], we would think the calibration error is around 0.02 when in reality the
  calibration error is **at least twice as high**." Sample complexity: the plugin estimator "scales
  linearly with `B`"; the debiased estimator "achieves sample complexity that scales with `√B` … by
  leveraging error cancellations across bins".
- **Default hyperparameters cost 29.3%.** **[read]** Jin et al.: "OpenCV recommends `η = 0.99` and
  `τ = 3` pixels, which results in a mAA at 10° of 0.3642 on the validation set — **a performance drop
  of 29.3% relative**." And on intermediate metrics: "even for the matching score, which shows
  correlation, **higher value does not guarantee high mAA**".
- **Clustering stability measures symmetry, not correctness.** **[read]** von Luxburg Theorem 1: if the
  limit objective "has a unique global minimum, then the idealized `K`-means algorithm is perfectly
  stable when `n → ∞`"; if it "has several global minima (for example, because the probability
  distribution is symmetric), then … is instable". Her own gloss: "**The interpretation of this theorem
  is distressing.** The stability or instability of parameter `K` does not depend on whether `K` is
  'correct' or 'wrong', but only on whether the `K`-means objective function for this particular value
  `K` has one or several global minima."
- **Consensus clustering needs a threshold and usually one pass.** **[read]** Lancichinetti &
  Fortunato: `D_ij` = fraction of partitions co-clustering `i` and `j`; "We discard all entries of `D`
  below a threshold `τ`", re-cluster `D`, iterate "until the consensus matrix turns into a block
  diagonal matrix"; "In our calculations typically **one iteration** is sufficient to lead to stable
  results." Caveat they state: thresholding can disconnect vertices, so "we just connect them to their
  neighbors with highest weights, to keep the graph connected".
- **Ben-Hur's stability protocol is a distribution, not a number.** **[read]** The Model Explorer
  algorithm takes sub-samples "with a fraction `f` of the data", clusters each, and computes similarity
  "on the points common to both subsamples", yielding "a distribution of similarities for each `k`";
  `f` should be "not much smaller than 1" and "the shape of the distribution of similarities did not
  depend very much on the specific value of `f`".
- **Dawid–Skene-style gold inference wants many annotators.** **[read]** Passonneau & Carpenter's case
  study has "sense labels from up to **twenty-five** different annotators, collected through
  crowdsourcing" — they do add that "Application of an annotation model does not require this many
  labels per item". Their headline, which the catalogue states correctly: "For most instances, the
  certainty of the estimated true labels is high, **even on words where pairwise and chance-adjusted
  agreement of trained annotators were both low**."
- **Goel et al. is a `√d` story, and SOCO's lower bounds are dimension-cursed.** **[read]** Proposition
  3: "The competitive ratio of any online algorithm for SOCO is `Ω(√d)` with `ℓ₂` switching costs and
  `Ω(d)` with `ℓ₁` switching costs. The dynamic regret is `Ω(d)` in both settings." OBD's positive
  result is `3 + O(1/α)` **only for locally polyhedral costs**, "i.e. functions which grow at least
  linearly away from their minimizer", and "Bansal et al. (2015) shows that no memoryless algorithm can
  achieve a competitive ratio better than 3 for locally polyhedral functions". **[inferred]** The
  catalogue's "the algorithm moves only far enough that the gain matches the switching cost" is a fair
  gloss of the mechanism, but the row's `Use: **criterion** (switching-cost objective)` oversells it:
  the theorem needs a convex action space and a polyhedral cost, and our action space is a discrete set
  of permutations. The nearest honest reading is the Metrical Task System one the paper itself gives:
  "In MTS, the cost functions can be arbitrary, the feasible set `X` is **discrete** … Due to the
  generality of the MTS setting, the results are typically pessimistic … the competitive ratio of any
  deterministic algorithm must be `Ω(n)` where `n` is the size of `X`." Our `X` is the permutations.

## 4. The question we were actually asked, re-posed against the code

### 4.1 On an unchanged page our pairing cannot flip, and that is the wrong thing to be reassured by

**[read]** `pairing/noise.ts`: the null sample is drawn by `readNoise(index) = frac(sin((index+1)·127.1)
· 43758.5453)` over `SAMPLES = 4000` fixed indices. There is no seed and no entropy. **[read]**
`pairing/weights.ts`: `readChance` averages `readRaw` over `drawPairs(left, right)`, and `drawPairs`
selects `left[floor(readNoise(draw·2) · left.length)]`. **[read]** `solver.ts` breaks nothing randomly;
`bandStabiliser` sorts deterministically by `` `${left}|${right}` ``.

**[inferred]** Therefore: given byte-identical input, every run produces the identical pairing. The
brief's literal worry — "our pairing must not flip between runs on an unchanged page" — is already
satisfied by construction, and no measurement will ever show otherwise. Stating this plainly matters,
because it means the clustering-stability literature in catalogue §7 (von Luxburg, Ben-Hur,
Lancichinetti) **does not apply to us as written**: all three protocols measure the variability of a
_stochastic_ algorithm or of _resampled_ input, and we have neither.

**[inferred]** What we actually have is a sensitivity problem, and `drawPairs` is the mechanism that
makes it severe. The drawn indices are fixed, but which element each index _lands on_ depends on
`left.length` and `right.length`. Add or remove one node and every one of the 4000 sampled pairs
changes, so `chance` changes, so all six `log(agreement/chance)` weights change, so **every cell of the
cost matrix changes**. A one-node edit is not a `k`-row perturbation; it is a dense perturbation of the
whole matrix.

That is the single most consequential thing I found, because it voids the warm-start and sensitivity
literature's central precondition:

- **[read]** Mills-Tettey's `O(kn²)` is in `k` = "the number of cost modifications (columns, rows, or
  cells) since the last solution" (Theorem 3). With a per-run refit, `k = n²` and the bound degenerates
  to `O(n⁴)`, worse than solving from scratch.
- **[read]** Michael et al.'s element-wise sensitivities and Theorem 1's orthant are both statements
  about perturbing _some_ edges while the rest hold still.
- **[read]** Friedlander's `σ/(n√log n)` radius is a radius in the cost vector; a refit moves the whole
  cost vector at once.

**[inferred]** So the highest-leverage stability change available is not a bigger band. It is to stop
the weights from moving: fit `chance` once per _corpus_ (or per page-kind) and freeze it, or make the
null sample depend on content rather than on array length, so that a local edit stays local. Only then
do the sensitivity radii in §2.2–2.3 mean anything for us.

### 4.2 Our margin is per-row; the literature's is per-assignment

**[read]** `solver.ts:152` computes `margin: readMargin({best: input.total, second})` where `second` is
the highest-scoring **non-chosen candidate for that same seat** (`readBallots(seat.candidates, …)`
filtered to `!chosen`). `readMargin = 1 − second/best`, and `MEASURED_BAND.margin = 1 −
pairingNearestRatio = 1 − 0.8 = 0.2` — Lowe's constant, exactly.

**[inferred]** That is a per-row ratio test, and it does **not** bound reassignment. The quantity that
bounds reassignment is the gap to the second-best **global assignment** (§2.3: `dist_∞ ≥ Δ/(2n)`). A
row can have a comfortable per-row margin and still flip, because the flip arrives as an augmenting
cycle routed through _other_ rows whose individual margins were thin. Conversely a thin per-row margin
between two candidates that the assignment never considers together costs nothing. The code currently
tests the wrong gap, and the catalogue's cross-cutting item 1 — had it been read rather than
paraphrased — says so.

### 4.3 The stabiliser already exists, so the shortlist's §1.2 "adds" are partly built

**[read]** `pairing/stabiliser.ts` already implements: an incumbent map keyed by left address; the
incumbent-keeps-its-pairing rule `fresh.margin >= band.incumbent ? fresh : incumbent` with
`MEASURED_BAND.incumbent = 0.05`; `matched`/`tentative` states gated on
`margin >= band.margin && runs >= band.mint` with `mint = 1`; a `lost` state retained for
`missing <= band.retire` with `retire = 2`; and `orphan` for refusals. **[inferred]** I therefore do not
recommend building any of that. The gaps against what I read are narrower and different:

1. **[inferred]** `mint = 1` means the confirmation period is a no-op — every edge that clears the
   margin is `matched` on its first run. DeepSORT's analogue is three consecutive confirmations
   (**[read]**, §3). If the confirmation period is meant to do work, `mint = 1` is not it.
2. **[inferred]** The incumbent test has no analogue of Canny's connectivity gate (§1.3) and no cap on
   how long an incumbent may survive on the bonus alone. `shortlist.md` already names this risk
   ("hysteresis decays into accretion") and proposes a cold re-score watchdog; nothing in
   `stabiliser.ts` does it.
3. **[inferred]** `keepsIts` compares `fresh.margin` against `band.incumbent`, i.e. it asks "is the
   challenger confident?" rather than "does the challenger beat the incumbent by `(1+h)`?" — which is
   the Hespanha/Morse form (**[read]**, §1.2). Those differ whenever the incumbent's own current score
   is high: a confident challenger displaces an even-more-confident incumbent.

### 4.4 The comparator has Fraser & Marcu's exact flaw

**[read]** `test/utils/bench/bench.ts`: `accountFor` collects `matched`, `missed`, `spurious` and
`error`. `corpusBench.compare` then ranks with
`better = (one, other) => one.matched - one.error - (other.matched - other.error)`.

**[inferred]** `missed` and `spurious` are computed and then **discarded** from the comparison. A
pairing that refuses everything scores exactly 0; a pairing that commits and is sometimes wrong scores
`matched − error`, which can be negative. So abstention is strictly safer than guessing, at any
precision. That is Fraser & Marcu's finding transplanted: "it is possible to maximize AER by favoring
precision over recall, which can be done by simply guessing very few alignment links" (**[read]**,
§2.11 above). Our comparator does not just tolerate that strategy, it rewards it. Their prescription
applies directly: fix the precision/recall weighting **in advance from the cost of the two error
types**, and report a weighted F rather than a hand-rolled difference.

## 5. How to measure stability — what the papers say to do

Ranked by value to us, with the input each needs and whether our data supplies it.

### 5.1 Report the flip count normalised, and never alone — _high value, we already have the harness_

**[read]** `bench.ts:countFlips` pairs the page, applies an edit, re-pairs, and counts left keys whose
right changed, excluding the edited target and wrapper artefacts. `measurePage` sums over edits;
`Report.flips` sums over pages. That is structurally the CLEAR MOT mismatch counter inside a
perturbation protocol.

**[read]** The field's verdict on exactly that number: Valmadre et al. measured across 125 MOT17
submissions that "MOTA is highly correlated with detection and barely represents identity switches
better than the detection metric itself", and the HOTA paper's entire motivation is that detection and
association errors must be separated. **[inferred]** A raw `flips` total is confounded by how many pairs
existed to flip. Two fixes, both cheap:

- Normalise: report `flips / |matched|` per page, not a corpus sum. `accountFor` already yields
  `matched`.
- Report it beside a detection-side number. We have one: `placed.matched`, `missed`, `spurious`. The
  HOTA decomposition's shape — `DetA` and `AssA` separately, geometric mean only afterwards — is the
  pattern to copy (**[read]**: `DetA_α = |TP|/(|TP|+|FN|+|FP|)`, `AssA_α = (1/|TP|)Σ A(c)`), and the
  ordering caveat matters: combine before averaging over thresholds, never after.

**Input needed:** nothing new. **Our data supplies it:** yes.

### 5.2 Measure at a horizon, not globally — _high value, one-line change_

**[read]** Valmadre et al. generalise IDF1 to an interval `[a,b]` where "each interval can adopt
different correspondence between the two sets", then average over windows `[t−r, t+r]`:
`LIDF1(r) = (1/T)Σ_t IDTP_{[t−r,t+r]} / ((1/2T)Σ_t (N + N̂))`, using "the mean numerator and
denominator … rather than the mean fraction to gracefully handle empty intervals". Their empirical
claim: "Our local versions of IDF1 and ATA trace a spectrum between pure detection towards the strict
tracking metrics as the temporal horizon increases."

**[inferred]** Our analogue of `r` is the _edit distance_ between the two renders, which our harness
already parameterises — `applyEdit` produces a one-edit neighbour. So the right report is not one
`flips` number but a curve: flips as a function of how many edits separate the two runs. A matcher that
is stable at one edit and chaotic at five is a different animal from one that is uniformly mediocre,
and the current scalar cannot tell them apart. Cost: `O(H)` more pairings, exactly as the paper says.

**Input needed:** a multi-edit generator. **Our data supplies it:** yes, `applyEdit` composes.

### 5.3 Build the gold set with explicit ambiguity, from a written protocol — _high value, costs labelling time_

**[read]** Och & Ney's scheme: annotators mark `S` (sure) and `P` (possible) with `S ⊆ P`; recall is
scored against `S`, precision against `P`; the reference is `S = S₁ ∩ S₂`, `P = P₁ ∪ P₂` after a
reconciliation round. **[read]** Fraser & Marcu's correction: do not score with AER, and prefer
**Sure-only** annotation ("better correlation will be achieved when using Sure-only annotation"), with
a weighted F whose `α` is fixed in advance. **[read]** Milan et al.'s warning: three defensible ground
truths for one sequence moved MOTA by more than the tracker-vs-ground-truth gap, so "it is therefore
always important to state which ground truth data was used".

**[inferred]** Our ten labelled pages currently carry a single `gold` list of hard links
(`LabelledPage['gold']`, read in `accountFor`). Adding a `possible` set is a schema change and a
re-labelling pass, and it is the change that lets us distinguish "the matcher picked a different but
defensible pairing" from "the matcher is wrong" — which is precisely the distinction a flip count
cannot make.

**Input needed:** a second link set per page, and a written protocol. **Our data supplies it:** not yet.

### 5.4 Split fit from held, and report them separately — _high value, the split already exists_

**[read]** `bench.ts`: `corpusBench.run` takes `input.corpus.fit` and `input.corpus.held`, and then
does `const pages = [...input.corpus.fit, ...input.corpus.held]` — it **pools them** and reports one
`placed` total, recording only _which_ pages were fitted (`fitted: input.corpus.fit.map(…)`). The
per-page scores are retained, so the held-out number is recoverable, but it is not the number reported.

**[read]** Jin et al. is the strongest argument for keeping them apart: they tune on a validation set,
reserve "another 4k for a private test set", and find that even a correlated intermediate metric gives
no guarantee downstream. **[read]** And note the asymmetry with Och & Ney, who explicitly licence
training on the test corpus — "all the training of the models is performed in a completely unsupervised
way (i.e., no manual alignments are used). From this point of view, there is no need to have a test
corpus separate from the training corpus."

**[inferred]** Which side are we on? Our six weights are fitted per run by `log(agreement/chance)`
against a sampled null (`weights.ts`), using no labels — that part is unsupervised and Och & Ney's
licence applies. But `MEASURED_BAND` and `MEASURED_TOLERANCES` are hand-set constants, and the
catalogue's warning is about those. `pairingNearestRatio = 0.8` is Lowe's constant imported wholesale
(§3), `incumbent = 0.05`, `confidence = 0.28` and `scored = 0.77` are not. **Those** are the tuned
quantities, and if they were chosen by looking at these ten pages, the benchmark number is optimistic
in exactly the way the catalogue warns.

The minimum honest fix is three lines of reporting, not new science: have `Report` carry `placed` for
`fit` and `held` separately, and quote the held number. With ten pages a held set of three or four is
statistically thin, but a thin honest number beats a pooled flattering one.

**Input needed:** nothing. **Our data supplies it:** yes — the split is already in the corpus type.

### 5.5 Use a chance-corrected, set-aware agreement coefficient — _medium value_

**[read]** Artstein & Poesio: all the coefficients "correct for chance on the same idea … the value
`A_o − A_e` will tell us how much agreement beyond chance was actually found. The ratio between
`A_o − A_e` and `1 − A_e` will then tell us which proportion of the possible agreement beyond chance was
actually observed." For link-valued data, α with the MASI distance `d_M = d_P × d_J`. And if a
threshold is wanted, "0.8 is a good value" — with the caution that no single cutoff suits all purposes.

**[inferred]** This is the right tool for comparing _two pairings_ (run A vs run B, or matcher vs gold),
because raw overlap has a non-trivial chance baseline that varies with the number of candidates. Our
`countFlips` is raw overlap. Moving it to α-with-MASI makes flip counts comparable across pages of
different size, which the raw count is not.

**Input needed:** a distance over paired sets. **Our data supplies it:** yes, trivially.

### 5.6 Compute the second-best-assignment gap as the stability statistic — _medium value, real cost_

**[read]** Friedlander eq. 1.4 with Table 1 (`h_∧ = 4`, `h_∨ = 2n` for assignment) gives the
conservative bound `dist_∞ ≥ Δ/(2n)`, where `Δ` is the cost gap to the second-best assignment.
**[read]** Michael et al.'s alternative — iterated element-wise sensitivities scaled by `1/(2N)` — needs
`|E|` constrained re-solves per iteration with no iteration bound (§2.2).

**[inferred]** `Δ` is one extra constrained solve per block (forbid the chosen assignment, re-solve),
which at our block sizes is affordable, and it is the quantity that actually bounds reassignment — the
one §4.2 says we are not measuring. Reporting `Δ/(2n)` per page, alongside the per-row margins, would
tell us for the first time how close our pages sit to a flip. **But** §4.1 blunts it: while the weights
refit per run, a perturbation is dense and the radius is compared against a moving cost vector. Fix
§4.1 first; this is the measurement that becomes meaningful afterwards.

**Input needed:** a second-best-assignment solve. **Our data supplies it:** yes, the solver is there.

### 5.7 Consensus over runs — _not applicable_

**[read]** Lancichinetti & Fortunato's consensus matrix, Ben-Hur's sub-sample agreement distribution,
von Luxburg's `Instab(K,n) = E[d(C_K(S_n), C_K(S'_n))]`. **[inferred]** All three need a stochastic
algorithm or resampled input to average over. Per §4.1 we have neither, so a consensus matrix over
runs would be a matrix of ones. The catalogue's §7 `Use: **criterion** (consensus matrix + threshold)`
is not a criterion we can compute. If we ever want it, the resampling has to be constructed — e.g.
sub-sampling the candidate set — and at that point von Luxburg's warning lands: stability would be
measuring the symmetry of our score landscape, not its correctness.

## 6. Reading ledger

Exact. "Read" means I opened the PDF and read the sections that carry the claims I attribute to it,
including at least the one the catalogue summarises. "Skimmed" means I grepped to specific passages and
report only what I quote.

### 6.1 Read in substance — 25

`2005.11792` Michael et al. LAP sensitivity (§II–VI, Thm 1, Defs 1–2, Props 1–2, Alg 1) ·
`2005.11795` Michael et al. bottleneck (§II–III, Alg 1, Defs 1–2) ·
`2611.01584` Friedlander smoothed stability radii (abstract, §1, §1.1, eqs 1.2–1.4, Table 1) ·
Mills-Tettey et al. dynamic Hungarian (§3, Thm 3, §6) ·
Bertsekas auction/RICO (abstract, §1, ε-CS eq. 9 and the `nε` bound) ·
`1707.06063` Bernstein–Holm–Rotenberg (§1, §1.1–1.3, §6.1–6.2, §7) ·
Irving–Manlove–Scott master lists (intro roadmap, §2 greedy + uniqueness, §5.1, closing remarks) ·
Hespanha–Liberzon–Morse hysteresis switching (§1, §2, Lemma 1 and bounds 2–3) ·
`1803.10366` Goel–Chen–Wierman OBD (abstract, §1 contributions, §2 incl. Prop 3 and the MTS note, §3 intro) ·
`1007.1075` von Luxburg clustering stability (§2 definition + protocol, Thm 1, Lemma 2, Conclusion 3, §3.3.1–3.3.2) ·
Ben-Hur–Elisseeff–Guyon (§2–3, Model Explorer algorithm, Remark 3.1) ·
`1203.6093` Lancichinetti–Fortunato consensus (Methods: consensus matrix, threshold, iteration) ·
Greene–Doyle–Cunningham (§III-A life-cycle rules, eq. 1, θ and `d`, §IV-C) ·
`2009.07736` HOTA (§5, eqs 13–14 and 18–19, the α-ordering caveat) ·
`2104.02631` Valmadre et al. local metrics (§3.1, §3.3 eqs 5–7, §4, cost note) ·
Milan–Schindler–Roth challenges (§3.2 three-ground-truth experiment, §3.3) ·
`J03-1002` Och–Ney (§4 intersection/union, §5 S/P scheme, eqs 41–42, reconciliation) ·
`J07-3002` Fraser–Marcu (§3.1–3.2, the worked AER counterexample, §4 conclusions, per-corpus α) ·
`J08-4004` Artstein–Poesio (chance-correction derivation, §4.4 anaphora + MASI, the 0.8 discussion) ·
Lowe SIFT (§7.1 ratio test and Fig. 11 conditions, §7.3 limits) ·
`2003.01587` Jin et al. wide baselines (§1, §5.1–5.2, §6.7–6.8) ·
`1909.10155` Kumar–Liang–Ma verified calibration (abstract, §3 + Prop 3.3, §3.1, §4) ·
`shmat_oak09` Narayanan–Shmatikov (propagation pseudocode, eccentricity, revisiting, reverse match, complexity) ·
`1703.07402` DeepSORT (§2.1 track management, §2.2 assignment, §experiments incl. λ=0, A_max=30) ·
`1602.00763` SORT (full; short paper).

### 6.2 Skimmed — 18

`2110.06864` ByteTrack (§3 BYTE two-stage) · `1911.11763` SuperGlue · `2104.00680` LoFTR ·
`1603.00831` MOT16 · `1704.02781` Tracking the Trackers · `1609.01775` Ristani et al. IDF1 ·
`1704.05939` HPatches · `mikolajczyk_pami2004` · `p541-zheng` truth inference ·
`guo17a` calibration · `Gneiting2007jasa` scoring rules · `rej.pdf` learning with rejection ·
`2107.07511` conformal · `1904.01685` Nixon et al. · `1804.00553` Mai–Vazirani robust (abstract + intro only) ·
`1804.05537` Mai–Vazirani lattices · `lyzinski14a` seeded graph matching · `Q14-1025` Passonneau–Carpenter
(abstract + §1 only).

For Mai–Vazirani robust and Passonneau–Carpenter I read only the abstract and introduction; every claim
I make from them is a direct quote from those pages and nothing more.

### 6.3 Opened but unusable — 2

`1902.06977` Vaicenavicius et al. — my extractor produced non-text for the whole file (a custom font
encoding with no usable `ToUnicode`). **No claim is made from it.** The catalogue's summary of it
(a hypothesis test for calibration) is therefore still unverified.

`ijcai.org/Proceedings/07/Papers/056.pdf` — extracts cleanly, but it is the **wrong paper** (§2.1). The
Euzenat row remains unread because the file for it does not exist in the corpus.

### 6.4 Catalogued with no PDF anywhere — 13 rows

Lin & Wen 2003 · Michael et al. 2022 (EJOR) · Toroslu & Üçoluk 2007 · Abdulkadiroğlu–Pathak–Roth 2009 ·
Erdil–Ergin 2008 · Dawid–Skene 1979 · Hand–Christen 2018 · Köpcke–Thor–Rahm 2010 · Fellegi–Sunter 1969 ·
Chakrabarti–Kumar–Tomkins 2006 · **Canny 1986** · Brier 1950 · DeGroot–Fienberg 1983.

Plus, from `data-association.md`, the two other papers named in the headline claim: **Dixit 1989** and
**Morse–Mayne–Goodwin 1992**.

Every `Summary` and `Use` cell on those fifteen rows was written without the paper. Four of them —
Canny, Dixit, Morse, and Fellegi–Sunter — are load-bearing for the shortlist's §1.2 and §1.3.

### 6.5 Missing from `pdfs/` though the row carries a PDF URL — 2

CLEAR MOT metrics (Bernardin & Stiefelhagen 2008) and Platt 1999. The CLEAR MOT absence matters: the
catalogue's claim that the mismatch count "is counted only at the frame where the mapping changes, so it
is literally a _flap counter_" is the definition our `countFlips` implements, and it is unverified
against the source.

## 7. What I would change in the catalogue

Minimum edits to make it honest, in order:

1. Fix the Euzenat row's link or delete the row (§2.1).
2. Strike "three independent literatures prove" from the shortlist's §1.2 and replace it with "one
   readable paper in this lineage (Hespanha–Liberzon–Morse 2003) gives a switch-count bound under
   monotonicity hypotheses we do not meet; Dixit, Morse 1992 and Canny were never obtained" (§1).
3. Move the multiplicative `(1+h)` attribution from Morse 1992 to Hespanha 1998/2003 (§1.2).
4. Rewrite cross-cutting item 1 as `dist_∞ ≥ Δ/(2n)`, cite Friedlander 2026 for it, and stop citing
   Michael et al. 2020 for an ∞-norm it never mentions (§2.2–2.3).
5. Delete "provably minimal change in the assignment" from cross-cutting item 2 (§2.6).
6. Mark the bottleneck row not-applicable: wrong objective (§2.4).
7. Mark the Bernstein row as unweighted-cardinality-only, and note the `Ω(nL)` lower bound for cost
   objectives (§2.5).
8. Correct the Artstein row: the paper endorses 0.8 conditionally; its usable contribution for us is
   α-with-MASI over set-valued labels (§2.9).
9. Add `d` (the death delay) to the Greene row, and note the rule is a threshold filter, not an
   assignment (§2.10).
10. Add a provenance column: _read_ / _abstract only_ / _not obtained_. Fifteen rows are _not
    obtained_, and nothing in the current format says so at a glance.
