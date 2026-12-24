# Shortlist: pairing a Figma tree against a rendered DOM

Built from a full read of all 22 catalogue reports in `docs/research/papers/` (~1300 table rows; 12 in the
first pass, 10 more in the second: `physics.md`, `biology.md`, `pure-math.md`, `layout-inference.md`,
`perception.md`, `identity-stability.md`, `information-theory.md`, `data-association.md`,
`linguistics-alignment.md`, `wide-sweep.md`). Every entry was weighed against six axes:

- **A1 — fixes a real baseline failure?** (near-ties, many-to-many, moves, no abstain, IoU=0 when disjoint, no calibration)
- **A2 — runs in TypeScript at 100–2000 nodes?** (existing JS/TS library noted where the catalogue lists one)
- **A3 — needs training data we don't have?** (we have 10 labelled pages)
- **A4 — method to implement / formulation to borrow / background?**
- **A5 — helps run-to-run stability?** (the hardest requirement)
- **A6 — architectural?** (changes the shape of the system, not just a component)

Baseline recap: 47-line greedy scorer, `0.45*IoU + 0.4*Dice(text bigrams) + 0.15 parent-paired bonus`,
sorted Figma nodes by depth-then-area, best candidate above 0.3 wins and is marked used. Known failure:
near-ties (0.469 vs 0.468) decided by sort order; plus structurally: no abstain, strict one-to-one,
IoU carries no signal for disjoint boxes, nothing holds the pairing steady between runs.

The headline of the whole exercise stands, now triangulated from four independent fields: **the papers that
matter most for us are not the famous tree-matching names.** The first pass found the assignment-stability
line (`stability-evaluation.md`) and the box-distance/reporting line (`geometric-sets.md`). The second pass
confirms both from physics (near-degeneracy ⟺ perturbation sensitivity), control theory (hysteresis bands
are provably optimal under switching cost), tracking (M-of-N track management, switch-cost metrics) and
model-driven engineering (repair a persisted correspondence instead of recomputing it) — and adds two
things the first pass got wrong (see below).

---

## What changed in revision 2

**Overturned first-pass conclusions:**

1. **"No portable many-to-many method exists" (old §4.1) was wrong.** `linguistics-alignment.md` supplies
   one: minimum-weight bipartite **edge cover** (Padó & Lapata 2006 — https://aclanthology.org/P06-1146.pdf),
   polynomial, implementable on top of the same assignment machinery. DeNero & Klein
   (https://aclanthology.org/P08-2007.pdf) prove _unconstrained_ many-to-many segment alignment is NP-hard,
   which is exactly why the edge-cover restriction is the right one. §1.8 is revised: canonicalization stays
   as the first move, edge cover becomes the formal fallback for the residue. The same report also found a
   **literal precedent** the first pass never saw: stochastic DOM-tree alignment (Shi et al. 2006 —
   https://aclanthology.org/P06-1062.pdf, follow-up https://aclanthology.org/D08-1053.pdf) — two DOM trees
   of the same page aligned with learned-cost tree alignment. Same-grammar both sides, so the method
   doesn't port, but the "catalogue contains no DOM-to-design precedent" claim is dead.
2. **The conformal-prediction rejection (old §3e) was wrong.** The first pass filed it under "right theory,
   wrong data regime at 10 pages". `information-theory.md` shows the opposite: conformal coverage holds
   from exchangeability alone with _tiny_ calibration sets — that is its selling point — via
   cross-conformal/jackknife+ (https://arxiv.org/pdf/1208.0806, https://arxiv.org/pdf/1905.02928). What is
   genuinely infeasible at 10 pages is certifying a _calibration curve_ (ECE), which the same report also
   establishes. Conformal sets are promoted to §2 as the planned ambiguity output (set size = ambiguity),
   calibrated leave-one-page-out.
3. **"Hand-tune the weights, Platt-scale later" undersold what's measurable.** `information-theory.md`
   (Fellegi–Sunter + Winkler's EM) and `biology.md` (BLOSUM log-odds, Karlin–Altschul empirical nulls)
   independently arrive at the same construction: every weight is a log-likelihood ratio `log(m/u)`, `u` is
   measurable **without labels** by shuffling Figma nodes against DOM nodes, and `m` is estimable by EM on
   the unlabelled candidate pile. The 10 labelled pages become validation, not training. New item §1.10.
4. **Seven invented constants in the spec now have measured replacements.** `perception.md` supplies ΔE00
   with implementation test vectors, a Weber-law position tolerance (a fraction of separation, not a pixel
   constant), ratio-only spacing comparison, and the a-contrario NFA<1 threshold. New item §1.11.
5. **Our 10-page benchmark number is already optimistic.** Weights and threshold were chosen against the
   same pages the number is reported on (Cawley & Talbot —
   https://www.jmlr.org/papers/volume11/cawley10a/cawley10a.pdf). §1.9 gains the hygiene protocol:
   leave-one-page-out nested CV, Wilcoxon signed-rank before any "A beats B" claim, Thresholdout-style
   ladder for repeated queries.

**Contested and resolved:**

6. **Fused Gromov–Wasserstein: rejection upheld as a solver, conceded as an objective.** `pure-math.md`
   argues FGW should be the baseline formulation. We keep the rejection, with sharper reasoning and a named
   test that would reopen it — §5.3 has the full resolution. Short form: the _objective_ (feature cost +
   structure-distortion cost) is the formally correct statement, but adopting it does not require the
   non-convex, init-dependent solver; a linear assignment plus local structural-consistency terms (§1.6
   dice, seeds, parent bonuses) is a tractable surrogate for the same decomposition, and `physics.md`
   independently supplies the decisive argument: dense all-pairs quadratic couplings import mean-field
   chaos (Arguin–Hanson — https://arxiv.org/pdf/1909.09860), while local energies can be chaos-free.
7. **Belief propagation as the matcher (physics.md): not adopted, upgrade path named.** BP max-product
   (Salez–Shah — https://arxiv.org/pdf/0902.0585; NetAlign — https://arxiv.org/pdf/0907.3338) is a credible
   alternative: O(n²) per sweep, marginals as confidence, warm-startable, and Bayati–Borgs–Chayes–Zecchina
   (https://arxiv.org/pdf/0807.3159) make BP non-convergence a free near-degeneracy alarm. We stay with JV
   because it is exact, has a maintained TS library, and the §1.2 margin test detects the same
   near-degeneracy more cheaply. Conditions to switch: incremental-recompute latency becomes binding, or we
   need pairwise consistency terms a LAP cannot express. Entry added to §2.
8. **Robust stable matching: two new reports conflict; we side against.** `wide-sweep.md` promotes
   Mai–Vazirani robust stable matchings (https://arxiv.org/pdf/1804.00553,
   https://arxiv.org/pdf/2601.07959) as "the directly correct formal answer to must-not-flip";
   `pure-math.md` independently rules the family out ("wrong problem shape: cardinal costs, not ordinal
   preferences"). We side with `pure-math.md`: we would have to fabricate preference orders from scores,
   ties make MAX-SMTI NP-hard (first-pass finding, still true), and the robustness the economists buy with
   lattice structure we buy directly with the §1.2 margin + hysteresis on cardinal costs. §3b updated.

**Architectural reframe (A6):**

9. **The mapping becomes a persisted, repaired artifact — not a recomputed answer.** `wide-sweep.md`'s TGG
   / delta-lens literature (https://arxiv.org/pdf/2005.14510, https://arxiv.org/pdf/1911.11302) is 20 years
   of formal work on exactly our shape: two heterogeneous models joined by an explicit correspondence
   model, _repaired_ under edits rather than re-derived. We do not port TGG machinery (rule-based graph
   grammars, no TS tooling, grammar authoring cost); we adopt the framing, which §1.2 already gestured at
   and now owns explicitly: the stored mapping with lifecycle states is the product, matching is the repair
   procedure. The cartography twin (`wide-sweep.md` §4, "generalisation log") adds the cheapest possible
   correspondence: where _we_ generate the code, log the derivation at generation time and treat matching
   as the fallback for unlogged regions. This slots under the existing stamped-ids line and strengthens it.
10. **Identity needs an orphan state and a selector bundle, on both sides.** `identity-stability.md`
    (Peritext, Phelps/Wilensky robust anchors, CodeTracker) and `data-association.md` (M-of-N track
    management, IPDA existence probability) converge on the same lifecycle: matched / tentative / lost /
    orphan, with asymmetric create-vs-destroy thresholds, and a redundant descriptor bundle besides the
    stamped id. Also two sharp facts the first pass lacked: copy-paste duplicates a stamped id (needs
    first-wins dedup + remint), and Figma node ids do not survive copy or component detach, so the Figma
    side needs a bundle too. Folded into §1.2 and the §2 stamped-ids entry.

**Added:** §1.10 (log-LR weights), §1.11 (perceptual tolerances); edge cover inside §1.8; affine gap costs
inside §1.6; Foldseek-style token prefilter inside §1.7; eval upgrades (IDF1/AssA, perturbation curve,
symmetry-aware scoring, typed gold links) inside §1.9; §2 gains conformal sets, BP upgrade path,
consistency transform, EMA smoothing, generation log, symmetry classes, drift watchdog, one-cheap-question.

**Removed or demoted:** nothing from §1 removed. Conformal removed from §3e (promoted). First-pass §4 items
1 and 4 are resolved (edge cover; TGG literature) and replaced.

---

## 1. Implement

Eleven survive. Everything else in the catalogue is either an idea to borrow (§2) or rejected (§3).
Costs are estimates for our codebase; "replaces" refers to the baseline scorer.

### 1.1 Optimal rectangular assignment — Jonker–Volgenant (Crouse variant)

- **Paper:** Crouse 2016, _On implementing 2D rectangular assignment algorithms_ — no free PDF, DOI `10.1109/TAES.2016.140952` (per `assignment.md`, `implementations.md`, and now `data-association.md`, which calls it the read-before-coding reference for rectangular inputs and forbidden pairs). JV original: [1987-jonker.pdf (gwern mirror)](https://gwern.net/doc/statistics/decision/1987-jonker.pdf).
- **TS library exists:** [mljs/linear-sum-assignment](https://github.com/mljs/linear-sum-assignment) — MIT, 2.6M dl/mo, rectangular JV explicitly citing Crouse. `implementations.md` calls this "the single strongest result of the whole survey".
- **Scores:** A1 ✓ (near-ties: greedy's exact failure mode is an early pair consuming another node's only partner; optimal assignment is immune) · A2 ✓ (library, no port) · A3 none · A4 method · A5 partial (removes sort-order dependence, but LSAP still has multiple optima under ties — needs §1.2) · A6 no.
- **Replaces:** the greedy sweep. Keep the score function; feed it as the cost matrix.
- **Where:** core of the matcher, after candidate pruning (§1.7).
- **Cost:** ~1 day including dustbin wiring (§1.3). `assignment.md`: at n=500 dense, JV is ~50–200 ms; at our scale with pruning it is negligible. The scoring pass dominates.
- **Fixes:** near-ties (the named baseline failure), plus greedy local starvation. `assignment.md`: greedy's worst case is exactly 1/2 of optimal and the bound is tight. `data-association.md` restates the same from tracking: "shuffle the input, get a different pairing — the flip has nothing to do with the data changing."

### 1.2 Stability margin + hysteresis + the persisted correspondence store

Expanded in revision 2: this item now owns the architectural reframe (A6 ✓). The stored mapping with
lifecycle states is a first-class artifact; each run _repairs_ it rather than recomputing it.

- **Papers (first pass, all upheld):**
  - Michael, Wood, Chapman, Shames 2020, _Global Sensitivity Analysis for the Linear Assignment Problem_ — https://arxiv.org/pdf/2005.11792 — stability radius from the optimality gap to the second-best assignment: an interval inside which no reassignment can be optimal. A computable "don't re-match" test.
  - Lowe ratio test (IJCV 2004) — https://www.cs.ubc.ca/~lowe/papers/ijcv04.pdf §7.1 — best-vs-second-best ratio; per `stability-evaluation.md`, ratio > 0.8 rejects ~90% of false matches while losing <5% of correct ones.
  - Chakrabarti, Kumar, Tomkins 2006, _Evolutionary clustering_ — no free PDF confirmed, DOI `10.1145/1150402.1150467` — the two-term objective: snapshot cost + distance to the previous solution.
  - Canny 1986 hysteresis — no free PDF confirmed, DOI `10.1109/TPAMI.1986.4767851` — accept above T_high, _keep_ an existing match above T_low.
- **Papers (second pass, independent confirmations with teeth):**
  - Morse, Mayne, Goodwin 1992 — no free PDF, DOI `10.1109/9.159571` — the canonical hysteresis switching rule: a challenger must beat the incumbent by a _multiplicative_ margin (1+h); provably prevents chattering (`data-association.md`).
  - Dixit 1989, _Entry and Exit Decisions under Uncertainty_ — no free PDF, DOI `10.1086/261619` — proves the two-threshold band (create ≠ destroy) is the _optimal_ policy under switching cost, and the band persists even as costs → 0.
  - Perković, Dahmen, Sethna 1996 (RFIM) — https://arxiv.org/pdf/cond-mat/9609072 — return-point memory is exact: path-dependent match state can be principled, not a hack (`physics.md`).
  - Chatterjee 2009 — https://arxiv.org/pdf/0907.3381 — the design principle stated as a theorem: multiple near-optimal valleys ⟺ sensitivity to perturbation. These are not two problems. Either eliminate near-degeneracy (stable tie-break keys) or refuse to commit; no post-processing makes a near-tie stable.
  - M-of-N track management + IPDA existence probability (Mušicki et al. 1994 — DOI `10.1109/9.293185`; METU notes — https://users.metu.edu.tr/umut/ee793/files/METULecture3.pdf): never let a single bad run destroy a pair — hold it as `lost` for N runs; require M confirmations before minting a new identity.
  - NOTUNG (Chen, Durand, Farach-Colton 2000 — DOI `10.1089/106652700750050871`, per `biology.md`): on a re-run, only rearrange what is _weakly supported_; treat the previous mapping as the prior.
  - TGG short-cut repair rules (Fritsche et al. 2020 — https://arxiv.org/pdf/2005.14510) and multiary delta lenses (Diskin et al. 2019 — https://arxiv.org/pdf/1911.11302): the formal contract for _when a re-match is allowed to change a previous match_; concurrent-edit precedence in https://arxiv.org/pdf/2011.03357.
- **Scores:** A1 ✓ · A2 ✓ (a margin check, one extra cost term, a small state machine, a serialized store) · A3 none · A4 method · A5 ✓✓ — this is the stability mechanism · A6 ✓.
- **Adds:** (a) persist the previous run's mapping with per-pair state (matched / tentative / lost / orphan) and asymmetric thresholds — M confirmations to mint, N grace runs to kill; (b) incumbent bonus: subtract δ from the cost of last run's pair, so a challenger must win by δ, not ε (Morse's margin); (c) per-pair margin = best − second-best; below a floor, mark low-confidence rather than committing a flip; (d) one deterministic global tie-break key (stamped source id, then Figma node id) reused across runs — per Abdulkadiroğlu–Pathak–Roth (no free PDF, DOI `10.1257/aer.99.5.1954`), single global tie-breaking dominates per-cell arbitrary tie-breaking; (e) on both sides, a redundant selector bundle besides the primary id (structural path, subtree hash, text quote with context, nearest named ancestor) with an ordered re-anchor cascade and an explicit orphan state — the pattern every annotation system converges on (`identity-stability.md`: Phelps/Wilensky — https://www2.eecs.berkeley.edu/Pubs/TechRpts/2000/CSD-00-1091.pdf; MSR TR-2001-107 — https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/tr-2001-107.pdf; CHI'01 measured 742/754 re-anchored, never 1.0).
- **Caveat the first pass missed — hysteresis decays into accretion.** `wide-sweep.md`: incremental entity resolution shows "keep the old match" silently absorbs wrong members as clusters grow (profile accretion — https://arxiv.org/pdf/2611.22485), and dblp runs a production detector for one identity that swallowed two entities (https://arxiv.org/pdf/1806.06017). So: cap the incumbent bonus δ (it must never beat genuine evidence), and run a drift watchdog (§2) that re-scores persisted pairs cold and flags where the incumbent survives only by its bonus.
- **Where:** wraps the assignment; also the eval harness counts flips (§1.9).
- **Cost:** ~2–3 days including mapping persistence, states, and the selector bundles (up from 1–2; the store and cascade are new scope).
- **Fixes:** the stated near-tie failure _as a stability problem_, which optimal assignment alone does not fix — `geometric-sets.md` notes Deformable DETR documents Hungarian assignments flipping between epochs; `assignment.md` §Stability: "a tiny score change can flip a large block of the assignment". Plus churn from transient render states (grace states), and silent identity loss on edits (bundle + orphan surfaced to the caller instead of a wrong match).

### 1.3 Dustbin / priced no-match

- **Paper:** Sarlin et al. 2020, _SuperGlue_ — https://arxiv.org/pdf/1911.11763 (the matcher is learned and rejected; the **dustbin construction** is not). `geometric-sets.md`: "add one slack row and column to the cost matrix and unmatched items become a first-class outcome rather than a forced bad pairing — the cheapest retrofit to any Hungarian/Sinkhorn matcher and the one I'd actually implement." Discrete twin: DETR ∅-padding, Carion et al. 2020 — https://arxiv.org/pdf/2005.12872. Second-pass confirmation: `pure-math.md` reaches the same place from OT — unbalanced/semi-relaxed GW (https://arxiv.org/pdf/2009.04266, https://arxiv.org/pdf/2110.02753) exist precisely because balanced couplings force every node to receive mass; the dustbin is the discrete, cheap form of the same KL-relaxed marginal. `wide-sweep.md` adds the open-set framing: most queries having _no_ correct match is the normal case, and closed-set assignment silently forces wrong pairs (animal re-ID protocol, https://arxiv.org/pdf/2311.09118).
- **Scores:** A1 ✓ (no-abstain failure; baseline's 0.3 threshold is a crude one-sided version) · A2 ✓ (a few rows/columns in the matrix) · A3 none · A4 formulation implemented as code · A5 ✓ (an abstained node cannot flap between two wrong partners) · A6 no.
- **Replaces:** the flat 0.3 cutoff. The rejection price becomes an explicit, tunable constant per node class (wrapper divs cheap to leave unmatched, text nodes expensive).
- **Cost:** hours, inside §1.1.
- **Fixes:** forced bad pairings; gives the coding agent an honest "nothing matched this" signal.

### 1.4 NWD — box distance that works when boxes don't overlap

- **Paper:** Xu et al. 2021, _NWD (Normalized Gaussian Wasserstein)_ — https://arxiv.org/pdf/2110.13389 — box as 2-D Gaussian, closed-form Wasserstein, O(1). `geometric-sets.md`: "smooth and non-zero for disjoint boxes and insensitive to small offsets — the best drop-in replacement for IoU when boxes are small relative to the offset you must tolerate." Fallbacks in the same family: DIoU/CIoU (https://arxiv.org/pdf/1911.08287), MPDIoU (https://arxiv.org/pdf/2307.07662).
- **Scores:** A1 ✓ (IoU=0-when-disjoint failure) · A2 ✓ (closed form, ~10 lines) · A3 none · A4 method · A5 ✓ (smooth score ⇒ fewer exact ties than a saturated-at-zero IoU) · A6 no.
- **Replaces:** the `0.45*IoU` term — or better, a DETR-style blend (DETR deliberately mixes absolute L1 with scale-invariant GIoU "because neither alone behaves across box sizes"); blend IoU (when overlapping) with NWD (always defined).
- **Cost:** < 1 day including re-tuning weights on the 10 benchmark pages.
- **Fixes:** disjoint-box blindness — a shifted header currently zeroes the geometry signal for everything below it.

### 1.5 Translation voting — remove the global offset before scoring

- **Source:** generalized Hough / pose clustering, folklore; stated as the recommended first build in `geometric-sets.md` §E.2: histogram all `b_j − a_i` center offsets, take the mode. "For a layout problem this is almost certainly the right first thing to build." Survey anchor: Zitová & Flusser 2003 — http://library.utia.cas.cz/prace/20030125.pdf (covers phase correlation, the FFT variant).
- **Scores:** A1 ✓ (the IoU-zero failure is usually _caused_ by a uniform shift) · A2 ✓ (a dict of rounded offsets, O(mn) worst, O(candidates) pruned) · A3 none · A4 method · A5 ✓ (scores computed in a shift-normalized frame are steadier) · A6 no.
- **Adds:** a pre-pass; subtract the modal offset (and optionally a scale from pairwise-distance ratios, per TEASER's decoupling — https://arxiv.org/pdf/2001.07715 — borrow the decoupling only) before computing geometry costs. `biology.md` reaches the same adaptation independently (Kabsch/TM-align: fit scale+translate from confident anchors; responsive layout is not a rigid motion, so no rotation).
- **Cost:** ~1 day.
- **Fixes:** systematic offsets (different root padding, scroll, banner) silently degrading every IoU.

### 1.6 Bottom-up container dice — GumTree's one transferable phase, plus affine wrapper costs

- **Paper:** Falleri et al. 2014, _Fine-grained and accurate source code differencing (GumTree)_ — https://hal.science/hal-01054552/document (verified in `ast-diffing.md`; LGPL Java, so implement from the paper's pseudocode — Algorithms 1–3 are complete per `implementations.md`).
- **Scores:** A1 ✓ (moves, and principled container pairing) · A2 ✓ (the dice phase is small; we skip the inapplicable top-down hash phase) · A3 none · A4 one phase of the method · A5 ✓ by construction (deterministic, anchor-driven) · A6 no.
- **Replaces:** the flat `+0.15 if parent already paired` bonus. Instead: match leaves first (assignment, §1.1), then score container pairs by the dice coefficient of their already-matched descendants, bottom-up. `ast-diffing.md`: "the single most transferable piece of GumTree — needs no shared node types at all, only a descendant mapping." A node that moved parents still matches on its own merits; its old and new containers score honestly on what their descendants did.
- **Revision 2 addition — affine gap costs for inserted wrappers (`biology.md`).** One wrapper `<div>` inserted around five children is _one_ event, not five mismatches: charge an "open" cost once and an "extend" cost per extra nesting level (Gotoh 1982 — DOI `10.1016/0022-2836(82)90398-9`). PRANK's stronger lesson (DOI `10.1126/science.1158395`) matters for stability: an insertion once explained must never be re-penalized on later runs, or every re-run drifts — record explained wrappers in the correspondence store (§1.2).
- **Where:** second pass after leaf assignment; feeds container pairs back as context for a final leaf-recovery pass if wanted.
- **Cost:** ~2–3 days.
- **Fixes:** moves between parents (baseline's parent bonus actively penalizes them), container pairing for wrapper-heavy DOM, and systematic under-scoring of deeply-wrapped but correct realizations.

### 1.7 SFTM-style candidate pruning, with a structural token prefilter

- **Paper:** Brisset et al. 2020/2022, _SFTM: Fast matching of web pages using Similarity-based Flexible Tree Matching_ — https://arxiv.org/pdf/2004.12821 — cheap per-node similarity → top-k candidates per node → optimize only inside candidates. "Matches a YouTube DOM in <1s vs ~4 min for APTED. The only published algorithm that matches _real_ DOM trees at interactive speed" (`ast-diffing.md`). The flexible-matching core is not what we take; the pruning architecture is.
- **Revision 2 addition — Foldseek-style structural alphabet as the cheap signal (`biology.md`).** Foldseek (https://www.nature.com/articles/s41587-023-01773-0.pdf) replaces expensive structural comparison with a small discrete alphabet encoding each element's _local structural context_, then cheap sequence machinery over the tokens. Our hand-built analogue (no training needed): one token per node from (role class, depth delta, sibling count band, aspect-ratio class, text-ness); shingle the token strings for candidate shortlisting, alongside text shingles and center proximity. We use the tokens only for _pruning_, not as an ordered alignment — sibling order is untrusted (see §3b). `biology.md`'s anchor→chain→local-DP architecture is the same shape as our seeds (§2) → pruning → assignment.
- **Scores:** A1 indirect (makes §1.1 feasible at 2000 nodes) · A2 ✓ (we implement pruning, not SFTM; its own artifact is dormant C#) · A3 none (token alphabet is hand-designed; their TF-IDF seeding is unsupervised) · A4 architecture borrowed, implemented by us · A5 ✓ (smaller candidate sets ⇒ fewer coincidental near-ties) · A6 no.
- **Adds:** per Figma node, keep top-k DOM candidates by cheap signals before building the assignment matrix. At 2000×2000 a dense matrix is 4M cells; top-8 candidates make it 16K. `data-association.md` gives the principled reading of the gate: pick a _gate probability_ (χ² quantile), not a magic distance constant.
- **Cost:** ~1–1.5 days.
- **Fixes:** scale ceiling; also caps worst-case flapping surface.

### 1.8 Many-to-many: canonicalization first, minimum-weight edge cover for the residue

Revised in revision 2. The first pass claimed no implementable formulation exists; that claim is withdrawn
(see "What changed", item 1).

- **Papers:**
  - Padó & Lapata 2006, _Optimal Constituent Alignment with Edge Covers for Semantic Projection_ — https://aclanthology.org/P06-1146.pdf — many-to-many as a minimum-weight bipartite **edge cover**: every node must be covered, a node may take several partners; polynomial, unlike free many-to-many search (DeNero & Klein NP-hardness — https://aclanthology.org/P08-2007.pdf).
  - Hierarchical levels: Altenhoff et al. 2013 (hierarchical orthologous groups) — https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0053786&type=printable — one identity per level of the hierarchy, so a consumer queries at its own granularity (section ↔ `<section>`, text layer ↔ text run). `biology.md`: "the cleanest known answer to many-to-many that does not collapse into mush."
  - First-pass papers retained for the record: Chawathe & Garcia-Molina 1997 _copy/glue_ — DOI `10.1145/253260.253266`; RM-ASTDiff multi-mappings — https://arxiv.org/pdf/2403.05939; unbalanced OT — https://arxiv.org/pdf/1607.05816 (formally right, practically heavy).
- **What we implement:** (1) _Canonicalization stays the first move_ — collapse both trees to comparable atomic units before matching (an `svg` and its paths become one node; adjacent inline spans from one Figma text layer become one run; paint-nothing Figma groups become transparent), with the unit→member expansion recorded. GVT (https://arxiv.org/pdf/1802.04732), GUIPilot (https://arxiv.org/pdf/2506.07385) and now UI Layers Merger (https://arxiv.org/pdf/2206.13389 — merging over-fragmented design layers is a published problem of its own) all support this. (2) _Edge cover for the residue_: where canonicalization leaves genuine 1-to-k (one frame ↔ three nested divs), solve a minimum-weight edge cover over the pruned candidate graph instead of forcing 1:1 — it rides on the same cost matrix and assignment machinery. (3) _Expose levels_: record container-level pairs (§1.6) and leaf-level pairs as one nested structure, HOG-style, so hints can address either granularity.
- **Scores:** A1 ✓ (many-to-many) · A2 ✓ (tree pre-pass + a polynomial cover over the pruned graph, pure TS) · A3 none · A4 formulation + insight implemented as code · A5 ✓ (fewer tiny interchangeable nodes ⇒ fewer ties) · A6 partially (the nested output shape is new API surface).
- **Cost:** ~3 days including the expansion bookkeeping and the cover solver (up from 2; the cover is new).
- **Fixes:** text→spans, icon→svg+paths, frame→wrapper-stack — including the cases canonicalization alone half-credits.

### 1.9 Evaluation harness: GOSPA report + flap counter + typed gold links + benchmark hygiene

Expanded in revision 2; this is where four of the ten new reports land their punches.

- **Papers (first pass, upheld):**
  - GOSPA — Rahmathullah et al. 2017 — https://arxiv.org/pdf/1601.05585 — localization error + missed + false, separately weighted.
  - CLEAR MOT ID switches — Bernardin & Stiefelhagen 2008 — https://jivp-eurasipjournals.springeropen.com/counter/pdf/10.1155/2008/246309.pdf — IDSW "is literally a flap counter".
  - Och & Ney 2003 sure/possible gold links — https://aclanthology.org/J03-1002.pdf — with the Fraser–Marcu caveat (https://aclanthology.org/J07-3002.pdf): score with weighted F, not AER.
- **Papers (second pass, upgrades):**
  - IDF1 (Ristani et al. — https://arxiv.org/pdf/1609.01775) and HOTA's AssA (Luiten et al. — https://arxiv.org/pdf/2009.07736): `data-association.md` is explicit that MOTA-style aggregates over-weight detection; when identity persistence is the product requirement, IDF1/AssA is the number to watch. Time-weighted trajectory GOSPA (https://arxiv.org/pdf/2110.13444) adds an explicit **track-switch cost term** — the metric that names our exact failure.
  - Perturbation curve (Mohanty & Louis — https://arxiv.org/pdf/2012.05437, per `physics.md`): perturb one side by a random edit of size p, recompute, plot overlap-with-original vs p. That curve _is_ the stability regression test, and the physics literature says what shape to expect.
  - Symmetry-aware scoring (`wide-sweep.md`, chemistry): repeated UI elements (list rows, icon grids) are molecular symmetry — the correct mapping is an _equivalence class_, and naive per-pair accuracy lies on repeated elements (symmetry-aware evaluation: https://jcheminf.biomedcentral.com/counter/pdf/10.1186/s13321-024-00841-0.pdf; MAPPA's compact class representation: https://arxiv.org/pdf/2611.25052). The harness must score a swap inside an interchangeable set as correct-but-flagged, not wrong.
  - Typed, layered gold links (`linguistics-alignment.md`): iSTS (https://aclanthology.org/S16-1082.pdf) — each link carries a relation type and a score, better than a bare "possible" flag; LEAMR (https://aclanthology.org/2021.acl-long.257.pdf) — annotate node-identity, container/structure and style links as separate layers and report per layer, which tells you _where_ the matcher is bad. Melamed's Blinker report (https://arxiv.org/pdf/cmp-lg/9805005): measure and publish inter-annotator agreement — it is the ceiling; a system at the human-human number is done. Decide up front that the unit of annotation is a _group_ of nodes with first-class no-counterpart marks on both sides — retrofitting unaligned-node handling is the mistake every alignment literature had to undo.
  - Benchmark hygiene (`information-theory.md`): the current 10-page number is optimistic because weights and threshold were tuned on the same pages (Cawley & Talbot — https://www.jmlr.org/papers/volume11/cawley10a/cawley10a.pdf). Protocol: leave-one-**page**-out nested CV (pairs within a page are correlated; a pair-level split reports a guarantee we don't have — Arlot & Celisse https://arxiv.org/pdf/0907.4728); paired Wilcoxon signed-rank over per-page scores before any "A beats B" (Demšar — https://www.jmlr.org/papers/volume7/demsar06a/demsar06a.pdf); Thresholdout/Ladder discipline for the hundreds of adaptive queries we will make against these pages (https://arxiv.org/pdf/1411.2664, https://arxiv.org/pdf/1502.04585). Valentine (`wide-sweep.md` — https://arxiv.org/pdf/2010.07386) is the field-level warning: published matcher rankings don't survive a common protocol; build the harness before the third heuristic.
- **Scores:** A1 ✓ (makes every other fix measurable) · A2 ✓ (scoring code only) · A3 none — typed/possible labels _reduce_ label pressure · A4 method, for eval not pipeline · A5 ✓✓ (stability becomes a tracked number) · A6 no.
- **Cost:** ~3 days, including relabeling the 10 pages into typed/layered form and wiring the perturbation curve (up from 2).
- **Fixes:** "95–100% strict" is uninformative near the top; near-tie regressions are currently invisible; repeated-element pages currently mis-score; and every future tuning claim is currently unfalsifiable.

### 1.10 Log-likelihood-ratio scoring with measured weights (new in revision 2)

- **Papers:**
  - Fellegi & Sunter 1969, _A Theory for Record Linkage_ — https://www.irs.gov/pub/irs-soi/1985preprintar28.pdf (IRS reprint; JASA DOI `10.1080/01621459.1969.10501049`) — score = Σ log[P(agree|match)/P(agree|non-match)]; two thresholds from target error rates, with a built-in "review" band. (The first pass had the two-threshold _decision_ in §2; the full construction is stronger and belongs in §1.)
  - Winkler 2000, _Using the EM Algorithm for Weight Computation in the Fellegi–Sunter Model_ — https://www.census.gov/content/dam/Census/library/working-papers/2000/adrm/rr2000-05.pdf — fit m and u by EM on **unlabelled** candidate pairs; ~40 lines under conditional independence. Practitioner survey: Winkler 2006 — https://www.census.gov/content/dam/Census/library/working-papers/2006/adrm/rrs2006-02.pdf (frequency-based weights: a rare string agreeing carries more bits than a common one). Reference implementation as spec: fastLink — https://imai.fas.harvard.edu/research/files/linkage.pdf.
  - Convergent recipe from biology (`biology.md`): BLOSUM log-odds construction (count in confidently-aligned blocks, cluster near-duplicates before counting), Karlin–Altschul significance done _empirically_ — shuffle the other side, measure what score a random pairing achieves at that subtree size, accept only above the null; TM-score's lesson that a fixed threshold is wrong across node sizes (length-normalize). And the audit warning: Hess et al. 2016 (DOI `10.1186/s12859-016-1060-3`) — the canonical BLOSUM had a counting bug for years; audit the weight-derivation code.
  - Sadinle 2017, _Bayesian Estimation of Bipartite Matchings for Record Linkage_ — https://arxiv.org/pdf/1601.06630 — the upgrade path if we ever want a true posterior over one-to-one matchings rather than per-pair LRs.
- **Scores:** A1 ✓ (no calibration; taste-based weights) · A2 ✓ (EM over binary agreement vectors, ~40 lines; shuffled-null estimation is a loop) · A3 **none — this is the point**: `u` comes from shuffling Figma against DOM nodes on the same page (no labels), `m` from EM on the unlabelled pile; the 10 labelled pages become validation · A4 method · A5 ✓ (weights stop drifting with every hand-retune; per-feature "missing" is a third level, so an absent text field no longer scores as disagreement) · A6 no.
- **Replaces:** the hand-set `0.45/0.4/0.15` weights and the single 0.3 cutoff. Each feature (NWD band, text-shingle band, role agreement, token agreement) contributes `log(m/u)`; the two FS thresholds come from chosen false-link / false-non-link rates, and the band between them _is_ the "verify, don't trust" state the hint output needs.
- **Order of operations:** land after §1.1–§1.3 (the features being weighted should be the new ones), before fine-tuning §1.4/§1.5 blends.
- **Cost:** ~2 days including the shuffled-null harness.
- **Fixes:** weights become measured quantities in bits; thresholds become error-rate choices; "ambiguous" becomes a consequence of the model instead of a bolt-on. Hand's "Illusion of Progress" (https://arxiv.org/pdf/math/0606441) is the standing check: keep a two-feature baseline score in the harness; most of the achievable accuracy should already be there, and a complex scorer that doesn't beat it bought nothing.

### 1.11 Perceptual tolerance constants (new in revision 2)

Replaces the spec's seven invented constants with measured human tolerances (`perception.md`). These feed
the score deltas (§1.10 agreement bands) and the verification-hint thresholds.

- **Sources and the numbers:**
  - **Color:** ΔE00, not RGB distance. Perceptibility ≈ ΔE00 1.0; average JND ≈ **2.3** (Mahy et al. 1994 — DOI `10.1111/j.1520-6378.1994.tb00070.x`, paywalled); acceptability ≈ 1.9–3.0. Reference implementation **with unit-test vectors**: Sharma, Wu, Dalal 2005 — https://hajim.rochester.edu/ece/sites/gsharma/papers/CIEDE2000CRNAFeb05.pdf. Caveat with teeth: ΔE is defined for large uniform patches; for text/antialiased edges it over-reports — we compare computed styles, not pixels, so this bites only if we ever score rendered swatches.
  - **Position:** not a pixel constant — **Weber's law on separation** (Westheimer — https://cgvr.cs.uni-bremen.de/teaching/cg_literatur/visual_acuity.pdf). Two edges that are _supposed to align_ form a vernier task: ~1 px tolerance. An element judged against a reference D px away tolerates ~4–6% of D. One rule, two regimes — and it explains the designer instinct (strict on alignment, loose on absolute placement).
  - **Spacing/grouping:** only **relative** distances matter; grouping strength `∝ exp(−k·d_rel)` (Kubovy & Wagemans 1995 — DOI `10.1111/j.1467-9280.1995.tb00597.x`, no free PDF; lawfulness: Kubovy, Holcombe, Wagemans 1998). A spacing change matters iff it flips which grouping wins — a computable pass/fail with no pixel budget. Palmer's common region (DOI `10.1016/0010-0285(92)90014-S`): a container border outranks any spacing inside it.
  - **Threshold without a magic constant:** a-contrario / Helmholtz principle (Desolneux, Moisan, Morel 2003 — DOI `10.1016/j.jphysparis.2003.09.006`, paywalled): report a structure (alignment, group) only when its expected number of false alarms under a random-layout null is **< 1**. The only parameter (NFA = 1) is principled.
  - **Channel ordering:** Cleveland & McGill 1984 — http://euclid.psych.yorku.ca/www/psy6135/papers/ClevelandMcGill1984.pdf — position > length > angle > area > color: tolerances must be _ordered_ tightest-to-loosest in that sequence. Tversky 1977 (DOI `10.1037/0033-295X.84.4.327`): similarity is asymmetric — design-missing-from-build ≠ build-extra-absent-from-design; our score and our hint severities should be asymmetric too, and nothing requires the triangle inequality.
- **Scores:** A1 ✓ (invented constants are a correctness and a credibility bug) · A2 ✓ (constants + a ~50-line ΔE00 with test vectors) · A3 none · A4 measured numbers + two formulas · A5 ✓ (ratio-based and null-calibrated thresholds don't need re-tuning per page) · A6 no.
- **Cost:** ~1–2 days including swapping the spec constants and re-validating on the 10 pages.
- **Fixes:** seven guessed numbers; alignment vs placement conflation; RGB color distance; fixed-pixel spacing budgets.

**Suggested build order:** 1.9 (measure first, incl. perturbation curve) → 1.1+1.3 → 1.2 → 1.10 → 1.4+1.5+1.11 → 1.7 → 1.8 → 1.6.
Total rough cost: **~3 weeks** (was ~2; the additions are §1.10, §1.11, and the widened §1.2/§1.8/§1.9).
Each step is independently landable and measurable against the baseline.

---

## 2. Borrow the idea, not the code

First-pass entries that survive untouched are kept verbatim; revision-2 entries and amendments are marked.

- **Fellegi–Sunter two-threshold decision** — _promoted to §1.10 in revision 2_; the entry here is superseded.
- **Conformal prediction sets** _(revision 2 — promoted out of §3e)_: wrap the scorer and emit, per Figma node, the smallest candidate set containing the truth with probability ≥ 1−α; **set size is the ambiguity signal** (1 = confident, >1 = ambiguous, 0 = no counterpart). Coverage holds from exchangeability alone at tiny n — recipe: Angelopoulos & Bates — https://arxiv.org/pdf/2107.07511; at 10 pages use cross-conformal (https://arxiv.org/pdf/1208.0806) or jackknife+ (https://arxiv.org/pdf/1905.02928), calibrated leave-one-page-out, never leave-one-pair-out. Borrow when hints start carrying candidate sets; conformal risk control (https://arxiv.org/pdf/2208.02814) if the target is "expected wrong pairings per page".
- **Belief propagation as the matcher — the named upgrade path** _(revision 2)_: max-product BP on the bipartite match graph (Salez–Shah — https://arxiv.org/pdf/0902.0585; NetAlign's "square" bonus for parent/sibling agreement — https://arxiv.org/pdf/0907.3338). Messages are local, so a small edit perturbs only a few hops — incremental re-match nearly free; marginals give per-pair confidence; BP non-convergence is a free near-degeneracy alarm (BP exact ⟺ LP optimum unique — https://arxiv.org/pdf/0807.3159). Not adopted now: JV + the §1.2 margin covers the same failures with a library and less code. Switch triggers: recompute latency binds, or we need pairwise consistency terms a LAP can't express.
- **ByteTrack cascade** (https://arxiv.org/pdf/2110.06864): match high-confidence pairs first, then match _leftovers_ against leftovers with a looser rule, instead of discarding low scores. Per `stability-evaluation.md` this is "the single biggest IDSW reducer" in tracking; `data-association.md` independently ranks it the cheapest fix for threshold-cliff flapping, and `linguistics-alignment.md` converges from NLP — the multi-pass sieve (dcoref — https://aclanthology.org/J13-4004.pdf) and Sultan et al.'s rule pipeline (https://aclanthology.org/Q14-1018.pdf) beat trained models by applying unambiguous rules first. Maps directly onto our pipeline: text-anchored pairs first, geometry-only leftovers second.
- **Mutual-best check** (LoFTR — https://arxiv.org/pdf/2104.00680): a pair is confident only if each side is the other's best. Cheap post-filter on assignment output; feeds the confidence band.
- **Stamped ids as seeds, softly — now with a derivation log and a bundle** _(amended in revision 2)_: we stamp stable ids into JSX, which is a seed set the literature says is gold — O(log n) seeds collapse the problem (Lyzinski et al. — https://www.jmlr.org/papers/volume15/lyzinski14a/lyzinski14a.pdf; soft seeding — https://arxiv.org/pdf/1807.09299). The transferable rule from `graph-matching.md` §6 stands: seeds enter the **objective**, never the feasible set, so a stale id can't corrupt its subtree. Revision 2 adds three things. (a) _Generation log_ (`wide-sweep.md`, cartography MRDB — Zhou et al. 2009, DOI `10.1016/j.compenvurbsys.2009.06.004`): where our tooling generates the code, record the Figma→code derivation at generation time; the match is then a byproduct, and the matcher only covers unlogged regions. The cheapest possible correspondence. (b) _Copy-paste duplicates an id_ (`identity-stability.md`): identity under copy is 1:N — first-wins dedup plus remint. (c) _Figma ids don't survive copy or component detach_, so the Figma anchor needs the same selector bundle (page/frame path, name, geometry fingerprint, component key) and orphan state as the code side (§1.2e). Recovery of lost code-side ids: GumTree-class rematch then _write the recovered ids back_ so the primary layer holds again (CodeTracker — https://users.encs.concordia.ca/~nikolaos/publications/FSE_2022.pdf — as the pattern, not the Java code).
- **Drift watchdog** _(revision 2)_: periodically re-score persisted pairs cold (no incumbent bonus) and flag pairs that survive only by hysteresis, plus match groups that absorbed members with internally inconsistent evidence (dblp homonym detection — https://arxiv.org/pdf/1806.06017; inconsistent-cluster detection — https://arxiv.org/pdf/2105.05957; the accretion failure mode — https://arxiv.org/pdf/2611.22485). The counterweight that makes §1.2's hysteresis safe.
- **Consistency transform** _(revision 2, `biology.md` — T-Coffee, DOI `10.1006/jmbi.2000.4042`; ProbCons, DOI `10.1101/gr.2821705`)_: before committing, re-weight each candidate pair by how much the _other_ signals' candidate pairs support it (does the text-based candidate agree with the geometry-based one?). The cheapest known fix for "each signal alone is wrong in a different way". Similarity flooding (Melnik et al. 2002 — DOI `10.1109/ICDE.2002.994702`, per `linguistics-alignment.md`) is the same move as a fixpoint; one damped iteration of it is the practical version.
- **EMA smoothing of pair signatures** _(revision 2, StrongSORT — https://arxiv.org/pdf/2202.13514)_: keep a running `0.9·old + 0.1·new` of each persisted pair's feature vector instead of recomputing cold; GHOST's companion rule (https://arxiv.org/pdf/2206.04656) — trust structure over geometry the longer a node has been missing. A few lines each, inside §1.2's store.
- **Symmetry equivalence classes** _(revision 2, `wide-sweep.md` chemistry — MAPPA, https://arxiv.org/pdf/2611.25052)_: for repeated interchangeable elements, represent the class compactly and tie-break deterministically _inside_ it (§1.2d), rather than pretending the arbitrary pick is knowledge. Pairs with §1.9's symmetry-aware scoring.
- **One cheap human annotation collapses the ambiguity** _(revision 2, `wide-sweep.md` MIR — "Just Label the Repeats", https://gclef-cmu.org/static/pdfs/2024justlabel.pdf)_: find the single question a designer answers in seconds that disambiguates most of a page — for us likely "this frame is the component root". Product-shape lesson, pairs with FlashFill's distinguishing-question loop below.
- **SME's output shape** _(revision 2, `wide-sweep.md`/`linguistics-alignment.md` — Falkenhainer, Forbus, Gentner 1989, https://groups.psych.northwestern.edu/gentner/newpdfpapers/FalkenhainerForbusGentner89.pdf)_: for genuinely ambiguous subtrees, return k ranked consistent interpretations rather than one forced answer; systematicity (relations over attributes) as a scoring prior is the same lesson as X-PERT's relational layout graph below.
- **NCD free baseline** _(revision 2, `information-theory.md` — Cilibrasi & Vitányi, https://arxiv.org/pdf/cs/0312044)_: zstd the serialized subtrees, compute NCD — a zero-parameter similarity to keep in the harness as a floor; if the tuned scorer doesn't beat it, the tuning bought nothing. Mind the compressor-window pitfall (https://www.intlpress.com/site/pub/files/_fulltext/journals/cis/2005/0005/0004/CIS-2005-0005-0004-a001.pdf).
- **Merkle/AHU subtree hash fast-path** (`hashing-kernels.md`): hash each side's canonicalized subtrees; on recompute, skip any subtree whose hash pair is unchanged and keep its previous mapping verbatim. O(depth) update; the cheapest possible stability device for the "recomputed often" requirement. Hash-ladder idea (several lossiness levels) if the exact hash proves brittle.
- **X-PERT relative layout graph** (no free PDF — DOI `10.1109/ICSE.2013.6606616`): compare pairwise relations (above/left-of/aligned/contains), not absolute coordinates. The offset-immune fallback signal when translation voting (§1.5) is ambiguous; also the right vocabulary for _verification_ hints ("button is left of label in Figma, right of it in DOM"). `biology.md` confirms from structure biology: DALI compares internal distance matrices, contact-map overlap counts preserved _relations_ — score a correspondence by relations preserved, not coordinates agreed.
- **WebSee pixels→boxes→elements** (https://viterbi-web.usc.edu/~halfond/papers/mahajan15icst.pdf): the geometry-first localisation route, and documented evidence that tree distance alone misses visual differences. Shapes the verification side of our feature, not the matcher.
- **CLAY's caution** (https://arxiv.org/pdf/2201.04100): the implementation's own tree is not ground truth — nodes can be invisible or mistyped. Justifies filtering zero-area/hidden DOM nodes before matching rather than letting them absorb matches.
- **Design2Code block-match metric** (https://arxiv.org/pdf/2403.03163): JV assignment over text similarity of rendered blocks, then per-pair position/color scores — independent confirmation of our architecture (assignment + per-pair deltas), and its finding that global visual scores (CLIP) stay high while 30–40% of elements are missing kills any temptation to score pages holistically.
- **Dynamic Hungarian warm start** (Mills-Tettey et al. — https://www.ri.cmu.edu/pub_files/pub4/mills_tettey_g_ayorkor_2007_3/mills_tettey_g_ayorkor_2007_3.pdf): O(kn²) re-solve for k changed rows, exactly optimal. `pure-math.md` re-recommends it as "the cheap, concrete form of stable under small edits, maybe 150 lines". Borrow if recompute latency ever matters; at our n it likely never does.
- **Platt scaling for score→probability** (https://home.cs.colorado.edu/~mozer/Teaching/syllabi/6622/papers/Platt1999.pdf): 2-parameter sigmoid, feasible on the ~hundreds of labelled pairs our 10 pages contain (Niculescu-Mizil & Caruana: Platt wins on small calibration sets, isotonic needs ~1000+ — https://www.cs.cornell.edu/~alexn/papers/calibration.icml05.crc.rev3.pdf). _(Amended in revision 2:)_ fit on leave-one-page-out predictions; evaluate with log loss and Brier (proper scoring rules — Gneiting & Raftery, https://sites.stat.washington.edu/raftery/Research/PDF/Gneiting2007jasa.pdf), never accuracy/F1; and do **not** report an ECE from 10 pages (biased at small n — https://arxiv.org/pdf/1909.10155, https://arxiv.org/pdf/1902.06977).
- **Gestalt GUI grouping rules** (Xie et al. — https://arxiv.org/pdf/2206.10352) and **docstrum's measure-then-threshold** (no free PDF, DOI `10.1109/34.244677`): same-size + shared-axis + repeating-interval ⇒ one group; thresholds estimated from the page, never fixed. _(Amended:)_ `perception.md` supplies the measured versions — Kubovy's exponential law and NFA<1 (§1.11) — so this future "grouping hints" feature now has calibrated math waiting.
- **Mockdown's underdetermination result** (https://cseweb.ucsd.edu/~npolikarpova/publications/fse21.pdf): one static frame cannot distinguish a real layout constraint from a coincidence; you need a second rendering (resize) or a prior. _(Amended in revision 2 — `layout-inference.md` turns this into a usable ladder:)_ with 1 frame, emit flow/gaps/padding/alignment and mark every sizing/fill hint a _prior-driven guess_ (InferUI hits 100% refit of the one example but only 92% of views generalize — https://files.sri.inf.ethz.ch/website/papers/bielik18-inferui.pdf); 2 frames at different widths separate fixed from fill; 3–4 separate linear growth from a clamp; breakpoints are only recoverable from frames that straddle them — k breakpoints need k+1 frames. Where examples run out, the honest moves are a named prior or a distinguishing question (FlashProg — https://alexpolozov.com/papers/uist2015-disambiguation.pdf), never a confident pixel. Bounds what layout-intent inference we should ever promise.
- **OSPA cap** (no free PDF verified — DOI `10.1109/TSP.2008.920469`): cap per-pair distance at a constant so one wild node can't dominate any aggregate score we report.

---

## 3. Rejected, with reasons

Every catalogue entry not named above falls into one of these groups. Notable members named so the
coverage is checkable. Revision-2 additions are folded into the existing groups.

### 3a. Needs training data or a trained model we don't have (A3 fail)

SuperGlue as a matcher (dustbin kept, §1.3); PCA-GM/IPCA-GM, BBGM, NGM/NGM-v2, DPGM, SeedGNN
(`graph-matching.md` §5 — all learned); REGAL/xNetMF, CONE-Align, T-GAE; GWL (learned embeddings);
Tree-LSTM, TBCNN, code2vec, graph2vec, subgraph2vec; SimGNN / Graph Matching Networks; Oreo (siamese NN);
LayoutLM v1–v3, DiT, LayoutReader, Detect-Order-Construct, D2RO, SPLERGE/Table Transformer,
PubLayNet/DocBank/DocLayNet detectors; Screen Recognition, Screen Parsing, OmniParser, Nighthawk, Owl Eyes,
VINS; Fragmented Layer Grouping, Reverse-Engineering Information Presentations (GNN/transformer);
ReuseDroid, Skill-Adaptive Imitation Learning; pix2code/sketch2code/REMAUI/Doodle2App (generation, and
learned); learned edit costs (Bernard et al., Bellet survey); metric learning at large. BBGM gets an
honourable mention: its "learn only the costs, keep an exact solver" design is our upgrade path if
hand-tuned weights plateau _and_ we ever accumulate labels.

Revision 2 adds: SimAlign/awesome-align embedding aligners and the vecmap/MUSE space-mapping line
(`linguistics-alignment.md`) — need comparable embeddings we don't have; Ditto and deep entity matchers
(`information-theory.md` — and Mudgal et al.'s negative result, https://pages.cs.wisc.edu/~anhai/papers1/deepmatcher-sigmod18.pdf,
is the _reason_: with few labels, feature+classifier beats deep, which protects §1.10's choice); learned
UI-layout similarity GNNs (Manandhar et al., DOI `10.1007/978-3-030-58542-6_44`); saliency/importance
predictors (UMSI etc., `perception.md`) — verification-side, learned, and we have no rendered pixels in the
bundler pass; Foldseek's _learned_ 3Di alphabet as such (the hand-built token analogue is kept, §1.7);
LocalMapper-style human-in-the-loop learned mapping (`wide-sweep.md`) — the product shape is noted, the
model is not ours to train; KROMA / LLM ontology matching; deep functional maps.

### 3b. Wrong assumptions: sibling order is semantic, mapping preserves ancestry, strictly one-to-one

The entire exact ordered-TED family: Tai 1979; **Zhang–Shasha 1989**; Klein 1998; Chen 2001;
Demaine et al. 2007; **RTED 2011 / APTED 2016** and the TODS/IS journal versions; Touzet 2005 and the whole
bounded-k line (Akmal–Jin 2021, FOCS 2022 Õ(n+poly(k)), Kociumaka–Shahali 2025); Mao 2021 subcubic;
Dudek–Gawrychowski; Nogler et al. 2024/2025 (also proves _weighted_ TED ≈ APSP, so rich label costs lock us
to ~n³ — a reason to reject, stated in `tree-edit-distance.md`). Tree alignment (Jiang–Wang–Zhang),
tree inclusion (Kilpeläinen–Mannila, Bille–Gørtz), unordered TED (NP-hard, Zhang–Statman–Shasha) and its
ILP/parameterized escapes; Zhang 1996 constrained unordered TED (closest survivor of the family, still
one-to-one + ancestry-preserving — the per-sibling Hungarian inside it is subsumed by our global assignment).
Our data violates all three assumptions at once: Figma z-order ≠ DOM order ≠ visual order; wrappers break
ancestry; text→spans breaks injectivity. `tree-edit-distance.md`'s own closing analysis concedes every one
of these breaks; see §5 for the disagreement with its recommendation.

Same reason, AST-differ branch: GumTree as a whole (type-equality precondition: FRAME never equals div —
`ast-diffing.md`: "every one of these matchers returns the empty mapping on your input"; only the dice phase
survives, §1.6); ChangeDistiller; MTDIFF; IJM; iASTMapper; GumTree 3 simple/hybrid; HyperAST/HyperDiff
(their entire win is cross-grammar-impossible subtree hash sharing); SoliDiffy; BDiff; difftastic,
diffsitter, `@ossl-dev/differens-core` and the npm tree-diff tier (`implementations.md` reality check:
keyed recursive comparison, no optimal mapping); Chawathe 1996 edit scripts (the _script_ output is
meaningless for us — we never apply it); DEPTA partial alignment (template-specific); XML diff line
(X-Diff etc., per `surveys.md`).

Revision 2 adds, same order/isomorphism reason: the synchronous-grammar line (ITG — Wu 1997
https://aclanthology.org/J97-3002.pdf, synchronous TAG/TSG, GHKM, Hiero; `linguistics-alignment.md`) —
ITG's straight/inverted bracketing is an _order_ prior our data refuses, and every tree-transducer paper
in that section needed escape hatches (clones, subtree sequences, gaps) exactly where isomorphism broke;
IBM models / HMM aligners / fast_align (asymmetric 1-to-1-per-target channel models over _sequences_);
RNAforester/Sankoff-line tree alignment (`biology.md` — ordered, and Sankoff is O(n⁶)); the Shi et al.
DOM-tree aligner itself (https://aclanthology.org/P06-1062.pdf) — the precedent is noted in §1.8, but the
method assumes same-grammar trees on both sides.

Also here: Gale–Shapley / stable-marriage family, SMTI, Hospitals/Residents, many-to-many stable matching
lattices, Kamada–Kojima regional caps (`assignment.md` §Stable matching) — they optimize preference
stability, not total score, require strict preference orders we don't have, and MAX-SMTI is NP-hard. The
one exportable fact (Rural Hospitals invariance) doesn't survive the transfer to scored matching.
_(Revision 2:)_ `wide-sweep.md` re-raised the family via robust stable matchings (Mai–Vazirani —
https://arxiv.org/pdf/1804.00553; Gangam et al. — https://arxiv.org/pdf/2601.07959) as a "must-not-flip"
objective, and `data-association.md` floated deferred acceptance as "closer to what doesn't flip means".
Re-rejected after explicit consideration: see "What changed" item 8 and §5.6 — `pure-math.md` concurs
("cardinal costs, not ordinal preferences; the lattice fact is a reminder to surface ambiguity, not a
reason to run deferred acceptance").

### 3c. Too slow, too unstable, or wrong scale for 100–2000 nodes recomputed often

Gromov–Wasserstein and **Fused GW** (Mémoli; Vayer et al. — https://arxiv.org/pdf/1805.09114): rejection
upheld in revision 2 against `pure-math.md`'s direct challenge — the full resolution is §5.3. The solver is
non-convex and initialisation-dependent — `graph-matching.md` itself flags that determinism requires pinning
init and ε — and init-dependent optimizers are disqualified by the stability requirement, not just by cost.
Same fate: fused _partial_ GW (https://arxiv.org/pdf/2502.09934), unbalanced/semi-relaxed GW as solvers
(https://arxiv.org/pdf/2009.04266, https://arxiv.org/pdf/2110.02753 — their _marginal relaxation_ idea is
kept, discretely, as the §1.3 dustbin), GW learning, Sinkhorn-family soft couplings as the decider (Cuturi —
fine math, but soft output needs a rounding step that reintroduces ties; ε→0 is "numerically unstable at
ties", quoted in `graph-matching.md`). Spectral/QAP line: SM (Leordeanu–Hebert), RRWM, graduated assignment,
PATH, FGM, FAQ, GRAMPA, Umeyama — affinity matrix over candidate _pairs_ blows up ((n₁n₂)² at our sizes),
eigenvector justification fails row-wise explainability, and `graph-matching.md` §8 rules the family out
wholesale; `pure-math.md` adds that the _convex_ QAP relaxation is an outright trap (provably bad matchings
— https://arxiv.org/pdf/1405.3133). GED exact A*, GED-as-QAP/IPFP, NATALIE ILP; SatDiff (MaxSAT);
X-TED (GPU); Murty k-best / reoptimized k-best (O(Kn⁴) machinery for alternatives we can get from the
margin for free); min-cost-flow formulations beyond what JV gives us (keep in reserve for per-parent
capacities — none needed yet); Hausdorff-under-translation exact (O(mn(m+n)log mn)); Go-ICP, TEASER++,
GNC, FGR, Sparse/Fast-Robust ICP, CPD/BCPD/GMMReg/TPS-RPM (point-cloud registration stacks solving rotation
we don't have; translation voting §1.5 captures the useful part); DeepSORT/StrongSORT/OC-SORT etc. as
systems (tracking infra for video; their _lessons_ are in §2 and §1.2 via ByteTrack/hysteresis/EMA/M-of-N).

Revision 2 adds: survey propagation / 1RSB (`physics.md`'s own verdict: a large implementation cost for a
solution-space-fragmentation regime our strongly-polarized data never enters); simulated annealing and
Ising/QUBO matching (stochastic, or stuck in infeasible minima — `physics.md`: softassign/Sinkhorn
dominates, and non-reproducible is the opposite of the requirement); deterministic annealing / softassign
(Gold–Rangarajan — soft coupling + schedule; our margin+hysteresis achieves the commit/don't-commit effect
deterministically); MHT / fixed-lag smoothing / PMBM-GLMB trajectory filters (`data-association.md` ranks
them "hundreds of lines, last resort" — adopt only if §1.2's five cheap mechanisms measurably fail); PHD
filter (discards identity by construction — `data-association.md`: "the one thing you need"); posterior
regularization, matroid-constrained and ILP decoders for cardinality (`linguistics-alignment.md` — correct
formalisms, but the edge cover in §1.8 plus the dustbin already express our cardinality needs with less
machinery); Bayesian ER MCMC (Sadinle/blink/d-blink as _runtime_ — kept as §1.10's upgrade-path citation);
functional maps / sheaf Laplacians / spectral alignment (`pure-math.md`'s own honesty: no mature tooling,
restriction maps would be invented by us, and a regularized quadratic penalty computes the same thing more
directly); TDA/persistence machinery (trees have no interesting homology; the stability-theorem _mental
model_ is kept); TGG/delta-lens _implementations_ (eMoflon-class rule engines — the framing is adopted in
§1.2, the machinery is Java/Eclipse-world grammar authoring we don't need).

### 3d. No implementation and too costly to port for the value

**Flexible Tree Matching** (Kumar et al. 2011 — https://ijcai.org/proceedings/2011/0445.pdf): written for
almost exactly our problem, which is why it tops two reports' rankings — but strongly NP-complete, solved by
Boltzmann sampling (stochastic ⇒ anti-stability), weights learned from example matchings, and the prototype
is unreleased. The formulation (priced ancestry/sibling violations, priced no-match) is fully absorbed by
§1.3 + §1.6 at a fraction of the cost. SFTM's artifact (dormant C#/.NET) — architecture borrowed in §1.7,
code not. RWS-Diff (prototype only); Mockdown/InferUI/Scout synthesis engines (SMT/LP machinery; insight
kept in §2); MI-GRAAL/GRAAL binaries; NetAlign/FINAL/IsoRank (MATLAB, product-graph scale machinery for a
problem attributes already solve for us — and `graph-matching.md`'s own bio-survey row notes
topology-driven alignment underperforms when attributes carry the signal; `biology.md` concurs: use
IsoRank-style propagation to _score_ anchored candidates at most, never to generate them); Agarwal et al.
2018 min-weight-matching-with-outliers-under-translation (https://arxiv.org/pdf/1810.10466 — "the single
most on-point theoretical result" per `geometric-sets.md`, and it is: it validates the §1.5 + §1.1 + §1.3
decomposition as one problem statement; approximation algorithms, no code, nothing portable).

Revision 2 adds: Lei's unified full/partial many-to-many conflation model (`wide-sweep.md` — DOI
`10.3390/ijgi11070375`, MDPI blocked retrieval; the edge cover in §1.8 is the implementable cousin);
Cassius/VizAssert/Troika formal layout verification (SMT over CSS semantics — right idea, heavyweight
stack; the re-render-and-diff loop in §2's Mockdown entry is the practical form); ACME/LISA/SIAM
connectionist mapping engines (no maintained artifact; similarity flooding in §2 carries the idea);
parametric alignment (Pachter–Sturmfels — the all-optimal-pairings polytope; `biology.md` suggests one
offline run on a small fixture to see which weights are load-bearing — worth an afternoon someday, not a
dependency); HDR-VDP-2 / FLIP as gates (calibrated pixel-difference oracles — no rendered pixels in the
bundler pass; noted for the future verification side).

### 3e. Solves a problem we don't have

Corpus-scale near-duplicate retrieval: MinHash/LSH banding, SimHash + Manku tables, TLSH, ssdeep, Rabin,
content-defined chunking, Deckard, SourcererCC, NSH, HyperLogLog, Count-Min — all answer "find candidates
among millions"; we have two trees per run (Merkle fast-path and the hash-ladder idea kept, §2; `biology.md`'s
Mash-style sketch shortlisting folds into §1.7 if pruning ever needs to be sublinear).
pq-grams (score without a mapping; and the TS `@se2p/pq-distance` is GPL-3.0 — licence-excluded for a
shipped bundler plugin per `implementations.md`); WL kernels / graph kernels / tree kernels
(similarity scores, no correspondence); pHash/PDQ perceptual hashing (no rendered pixels in the bundler
pass); Adapton/salsa incremental-computation frameworks (we memoize by hash, §2 — though `identity-stability.md`
keeps their one lesson: positional memo keys lose identity exactly when the list is edited, which is the
React index-key bug stated formally); document layout analysis as segmentation (RLSA, XY-cut variants,
whitespace cover, Voronoi, Shafait comparison, reading-order line) — input here is already two trees with
boxes (kept on file for grouping _hints_, §2); VIPS/Block-o-Matic/Webis segmentation and its evaluation
framework (same); test-repair matchers (WATER, SITAR, GUIDER, VISTA, CraftDroid, SemFinder line, FrUITeR
metrics — same-ecosystem DOM-to-DOM repair; our sides differ in kind, and their text-descriptor findings
are already reflected in our text weight); near-duplicate page-state detection (Yandrapally); phishing
visual similarity; i18n/X-Fix/Metamorphosis (verification-side, not matching); truth-inference/crowdsourcing
stack (Dawid–Skene, Zheng et al.) — we label our own 10 pages; **(conformal prediction removed from this
group in revision 2 — the first-pass rejection was wrong, see "What changed" item 2; it now lives in §2)**;
deep calibration metrology beyond the small-n warnings we adopted (ECE debiasing as a reported product
number — still out, per `information-theory.md` itself); clustering-stability and consensus-clustering
machinery (von Luxburg caveat noted: stability ≠ correctness — our flap counter measures stability _given_
correctness from the gold labels; `pure-math.md` adds Carlsson–Mémoli's sharper warning — among hierarchical
clustering schemes only single linkage is provably stable, so test any grouping heuristic's stability,
never assume it); online matching with recourse (Bernstein et al. — bounds on a streaming problem we don't
face); Encyclopedia of Distances, Zezula metric-indexing book, and the ~30 orientation surveys across all
reports — background by definition; high-dimensional norm behaviour (Aggarwal) — our features are
low-dimensional; time-series/DTW line (text split handled by shingles at the unit level, §1.8; `wide-sweep.md`'s
MIR angle — structure-aware alignment tolerating skips/repeats — is noted but its decomposition "find
structural disagreement, align within agreement regions" is what §1.6 + anchors already do); shape
correspondence surveys; stereo taxonomy; point-cloud registration surveys; Hopcroft–Karp (unweighted — we
always have magnitudes); auction algorithm (its incremental warm-start is real, but dynamic-Hungarian-class
machinery is unneeded at our n; noted in §2); bottleneck assignment (single-outlier fragility); Shape
Contexts (lovely descriptor, but our nodes carry text+role+box already; revisit if geometry-only regions
underperform — §1.7's token alphabet is the lightweight cousin); OTA label assignment (detector training);
Alpha/Wise/EIoU-family beyond NWD+DIoU (training-loss refinements; NWD covers our failure); Gg/ProbIoU
rotated boxes (everything axis-aligned); Interaction2Code/DesignBench (benchmarks for generation, not
matching).

Revision 2 adds: random-matching exact results (Parisi ζ(2) and proofs — `physics.md`'s own verdict: "zero
operational content for us"); graph-alignment information thresholds (Ding–Du, Ganassali — assume no node
attributes; our problem is attribute-driven); genome rearrangement distances (Hannenhalli–Pevzner, DCJ —
require a signed permutation; dissolves without it, per `biology.md`); phylogenetic inference proper and
DTL reconciliation models (no evolutionary process over designs; the NOTUNG _engineering_ is kept in §1.2);
quartet/RF tree distances as primary metrics (our flap metrics in §1.9 are pair-level; Smith's generalized
RF — DOI `10.1093/bioinformatics/btaa614` — noted as an alternative if we ever score whole-tree mapping
drift); MDL/NID theory (`information-theory.md` — the _audit in bits_ vocabulary informs §1.10; two-part-code
model selection itself is machinery we don't need at 11 items); aesthetics/complexity metric suites (Ngo,
AIM — verification/aesthetics side, not matching); eye-tracking/scanpath and change-blindness lines
(license for importance-weighted hints later; nothing for the matcher); CRDT sequence machinery as such
(`identity-stability.md` — we don't replicate concurrently; Peritext's _anchor discipline_ is kept in §1.2e);
coreference-as-clustering with B³/CEAF/LEA (a real alternative framing, but our §1.9 metrics already cover
partition quality via GOSPA + per-layer reporting; revisit only if the nested-levels output of §1.8 makes
link-level metrics misleading); grammar induction / inverse procedural modeling (facade grammars — layout
_generation_, upstream of a problem we don't have); SUPPLE/GRIDS/C-RWD layout optimization (same);
Gold/Angluin/PAC identifiability (the applied form is already in §2's Mockdown ladder).

---

## 4. What the catalogue is missing

Revised: items 1 and 4 of the first pass are resolved and replaced.

1. ~~Many-to-many as a first-class, implementable method~~ **Resolved.** Edge cover (P06-1146) is the
   portable formulation; §1.8 implements it. The follow-up search the first pass suggested ("entity
   consolidation before matching", text-run alignment) is also answered: chunk-before-align with
   discontiguous units and first-class no-counterpart marks is standard in the alignment literature
   (`linguistics-alignment.md` items 8–12).
2. **CSS visual order vs DOM order.** Still missing after 22 reports. No entry anywhere handles
   `flex-direction: row-reverse`, `order:`, or grid placement decoupling document order from visual order.
   Geometry sidesteps it, but nothing _verifies_ order semantics; a hint like "DOM order reversed relative
   to design" has no literature behind it.
3. **Build-time stable ids as matching anchors.** Still ours. Seeded-matching theory covers seed
   _robustness_, and `identity-stability.md` now supplies the id lifecycle (bundle, orphan, dedup-on-copy)
   and `wide-sweep.md` the generation-log framing — but no paper exploits deliberately injected source ids
   in a UI-matching loop. We remain ahead of the literature here.
4. ~~Cross-run persistence of a mapping as a product requirement~~ **Resolved in the large, open in the
   small.** The TGG/delta-lens literature (`wide-sweep.md`) is exactly this, formally; traceability-link
   maintenance (https://arxiv.org/pdf/1807.06684) covers "decide when a link went stale". What remains
   unwritten: the concrete serialization/invalidation/id-migration engineering for _our_ stack — §1.2 is
   our own synthesis of their contracts.
5. **The accessibility tree as a matching substrate.** Still missing. `design-to-ui.md` §9 searched and
   found nothing; none of the ten new reports touch it. Roles/names are among our strongest signals;
   untouched academically.
6. **Design-token / spacing-scale inference.** Newly confirmed as a gap by `layout-inference.md`: no paper
   infers a spacing scale, type scale or token set from artifacts; the mining corpora (Rico, Webzeitgeist)
   supply raw material but nobody fits the scale. Its suggested route (fit observed gaps to a base-grid
   hypothesis, report residuals) is an invention, not a borrowing.
7. **An empirical benchmark of pq-gram vs TED vs FGW on attributed trees** — `surveys.md` flags this gap
   itself; irrelevant to v1 but it means every cross-family performance claim in the reports is
   extrapolated, not measured. (This also bounds how much weight §5.3's FGW resolution can put on
   published numbers: there are none for our data shape.)

---

## 5. Disagreements with the obvious choice

1. **APTED / exact tree edit distance.** The most famous name in the field, and `graph-matching.md` §8
   recommends it as "the right default" primary matcher. We disagree, and so do two other reports in the
   same catalogue: `tree-edit-distance.md`'s closing analysis lists five breaks (order, moves, one-to-one,
   weighted-TED hardness, stability-by-tie-breaking), and `distance-measures.md` ranks classical TED last —
   "avoid as the primary measure... ancestry preservation is precisely the assumption your data violates."
   The internal contradiction between the catalogue's own reports is itself the warning: `graph-matching.md`
   evaluated TED as a _graph algorithm_ (deterministic, polynomial, explainable — all true) without weighing
   the Figma↔DOM data violations. Weighted-TED ≈ APSP (Nogler et al. 2024) additionally caps it near n³
   with rich costs. _(Revision 2: unchallenged by the ten new reports; `pure-math.md` lists Zhang–Shasha
   without advocating it, `biology.md`'s tree-alignment section is ordered-trees-only and says so.)_
2. **Flexible Tree Matching.** "Written for exactly this problem" per two reports and ranked #1 by
   `distance-measures.md`. For a stability-constrained production matcher, an NP-complete formulation solved
   by stochastic sampling with learned weights and no maintained implementation is the _opposite_ of what we
   need. Take its pricing vocabulary (§1.3, §1.6); build none of it.
3. **Fused Gromov–Wasserstein — the revision-2 resolution.** `pure-math.md` states it plainly: "FGW is
   literally our objective... This should be the baseline formulation, not a hand-rolled scoring
   heuristic." The first pass rejected FGW; the two positions are resolved as follows, taking a side.
   **We keep the rejection of FGW as the production solver, and we adopt its decomposition reading of the
   problem.** The decomposition — per-node feature cost plus intra-side structure-distortion cost, with
   relaxed marginals for unmatched mass — is the correct formal statement, and our pipeline implements a
   tractable, deterministic surrogate of exactly that: feature cost = the §1.10 log-LR matrix; structure
   cost = seeds, §1.6 descendant dice and parent-context terms (local, not all-pairs); relaxed marginals =
   the §1.3 dustbin. What we refuse is the non-convex quadratic solver: (a) init-dependence violates the
   determinism requirement directly (`graph-matching.md`'s own caveat); (b) `physics.md` supplies the
   principled version of the objection — near-degenerate optima ⟺ perturbation sensitivity (Chatterjee),
   and dense all-pairs couplings import mean-field chaos while tree-local energies can be chaos-free
   (Arguin–Hanson) — i.e. the FGW _objective class_ is structurally more flip-prone than a local surrogate,
   independent of solver quality; (c) `pure-math.md`'s own recommended mitigations (pin init and ε, soft
   coupling + one projection) concede the problem rather than solve it — a soft coupling still needs a
   rounding step, and rounding reintroduces exactly the ties §1.2 exists to manage. **What would reopen
   this:** if, on the §1.9 harness, the linear+local pipeline plateaus measurably below gold specifically
   on pages where _structure_ carries the signal (attributes sparse or repeated — the FGW sweet spot), run
   POT's `fused_gromov_wasserstein` offline on those pages with pinned init/ε, and compare (i) accuracy
   gap and (ii) the Mohanty–Louis perturbation curve against the production matcher. FGW wins only if it
   closes the accuracy gap _without_ a worse flip curve. Until that experiment exists, the published record
   contains no FGW-vs-anything benchmark on attributed trees at all (§4.7), and elegance of formulation is
   not evidence.
4. **GumTree.** The production-template reputation is earned — for same-grammar ASTs. Its load-bearing
   phase (top-down isomorphic-subtree hashing) is structurally impossible across Figma/DOM grammars
   (`ast-diffing.md`: "two different grammars never hash equal"). Only the dice phase crosses over (§1.6).
   Any plan that starts with "port GumTree" ports mostly dead weight — plus an LGPL trap.
5. **Optimal assignment as a stability fix.** Tempting to believe Hungarian/JV _alone_ cures the near-tie
   flip. It cures the greedy _loss_ (picking the globally worse pairing) but not the _flip_: LSAP has
   multiple optima under ties, and `geometric-sets.md` notes DETR's own literature documents assignment
   instability. Stability comes from §1.2's margin + history term, which no famous matcher provides.
   _(Revision 2: this first-pass position is now the best-confirmed claim in the document — four new
   reports land on it independently: `physics.md` (Chatterjee's equivalence, RFIM return-point memory),
   `data-association.md` (Dixit's optimal band, Morse's margin, M-of-N), `biology.md` (NOTUNG's
   only-rearrange-weak, posterior-not-argmax), `wide-sweep.md` (TGG repair-don't-rederive). The one new
   caveat they add is the accretion failure mode, folded into §1.2.)_
6. **Stable matching, second round.** Two new reports disagree with each other: `wide-sweep.md` ranks
   robust stable matching its #2 transfer ("the directly correct formal answer to must-not-flip");
   `pure-math.md` rejects the family ("wrong problem shape"). We side with `pure-math.md`, for reasons the
   first pass already had and one new one: our costs are cardinal, so preference orders would be fabricated
   from the very scores whose perturbation we fear; ties make MAX-SMTI NP-hard; and the robustness radius
   the economists prove over preference _profiles_ is delivered on cardinal costs directly by the §1.2
   margin test (Michael et al. 2020) — same guarantee, no fabricated ordinal layer. What would change our
   mind: a result transferring the Mai–Vazirani robustness guarantee to score-derived preferences with
   ties; neither report cites one.
7. **"Match the trees" as the frame at all.** The strongest cross-report convergence is that the two
   leaf-level, geometry-and-text-driven, assignment-based systems built for exactly our problem — GVT 2018
   and GUIPilot 2025 — both _abandoned_ tree-to-tree matching after trying it, because designer grouping and
   developer nesting disagree systematically. The baseline's flat leaf-first architecture is, structurally,
   already the published state of the art; the catalogue's job was to upgrade its components
   (assignment, box distance, abstention, stability), not to replace its shape. That is what §1 does.
   _(Revision 2 refinement: one amendment to the frame did land — the output is no longer a flat mapping
   but a persisted, nested (leaf + container level, §1.6/§1.8), stateful (§1.2) correspondence store. The
   matcher stays leaf-first; what changed is what we keep between runs.)_
8. **Belief propagation as the matcher** (`physics.md`'s central proposal). A genuinely strong candidate —
   local messages, free marginals, a convergence-based instability alarm — and the one new-report proposal
   we came closest to adopting. Not taken, because every one of its advertised benefits has a cheaper
   equivalent already in §1: marginals → §1.2 margin + §1.10 posteriors; instability alarm → margin floor;
   incremental locality → Merkle fast-path + (if ever needed) dynamic Hungarian; and JV is exact where BP
   on loopy graphs is exact only under the BBCZ uniqueness condition — precisely the condition our near-tie
   pages violate. Named switch triggers in §2. The report's non-matcher contributions (perturbation curve,
   Chatterjee, Arguin–Hanson, RFIM) are adopted throughout.
