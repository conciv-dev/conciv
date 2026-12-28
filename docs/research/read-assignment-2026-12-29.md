# Reading the assignment papers

What the December catalogue (`papers/assignment.md`) claims, checked against the PDFs themselves.

Every claim below is tagged **[read]** when it comes from text I read in the paper (quoted where it
matters) or **[inferred]** when it is my reasoning from what I read. Nothing is tagged from an
abstract alone unless the tag says so.

Extraction note: no `pdftotext`, `pypdf`, `pdfminer`, `mupdf`, `mutool` or `gs` on this machine. I
wrote a zlib + ToUnicode + raw-stream extractor and ran it over all 38 matched PDFs. It drops the
`fi`/`fl` ligatures, so quoted text shows `nd` for "find", `signicant` for "significant", `oat64`
for "float64". Quotes are otherwise verbatim; I have not silently repaired them.

---

## 1. How much I actually read

**Matching.** 51 distinct URLs appear in `papers/assignment.md`. 36 of them resolve to a file in
`~/Public/research/design/pdfs/` under `grab.py`'s naming rule. I added the two adjacent papers the
brief names, Padó & Lapata 2006 (`P06-1146.pdf`) and DeNero & Klein 2008 (`P08-2007.pdf`), both
present. **38 PDFs matched.**

**The 15 unmatched URLs** are mostly not papers: 5 GitHub repos, 2 PyPI pages, the SciPy docs page,
a Google Books page, Bertsekas's `net.html` book page, a Semantic Scholar landing page, a paywalled
Springer chapter and two paywalled ScienceDirect articles. Two are real papers the catalogue marks
with a green check that are **not in the download set**:

- `http://conference.nber.org/confer/2013/MDf13/Kamada_Kojima.pdf` — catalogue says ✅
- `https://dspace.mit.edu/server/api/core/bitstreams/5139b677-.../content` (Bertsekas 1979 LIDS
  report) — catalogue offers it as the original auction source

Only the AEA _appendix_ to Kamada–Kojima (`20101552_app.pdf`) is present, so the AER paper's own
argument was not available to check. **[read: the file listing; inferred: why each is absent]**

**Read substantively** (several sections each, quoted in this report) — 18:

Padó & Lapata 2006 · DeNero & Klein 2008 · Bertsekas 1992 auction survey · arXiv 2610.35948 ·
Jonker & Volgenant 1987 · Kuhn 1955 · Kuhn 2012 · Mills-Tettey, Stentz & Dias 2007 · Hanke &
Hougardy · Duan & Pettie JACM 2014 · Cuturi 2013 · Irving, Manlove & Scott 2008 · Irving, Manlove &
O'Malley · Evrendilek et al. MWTM · Chen et al. 2022 · Gabow & Tarjan 1989 · Devanur, Jain &
Kleinberg · Morgenstern CIS 700 Lecture 7

**Skimmed** (abstract plus targeted search for the specific claim, not read through) — 18:

Bertsekas 1988 `TheAuctionAP` (I read the 1992 survey's fuller treatment instead) · Duan & Pettie
2011 scaling (1112.0790) · Hanke weight reduction (1012.5911) · ApproxMWM conference version ·
Chuzhoy & Khanna (2405.20861) · Hamada & Miyazaki regional caps (2107.03123) · Garrido-Lucero et al.
(2502.14690) · Aoi (2504.17467) · Hamada, Miyazaki & Yanagisawa (1902.05678) · Bobbio et al.
(2205.01302) · Lorünser et al. (2205.03048, though I read §3.4 in full) · Martínez, Massó, Neme &
Oviedo · Sethuraman, Teo & Qian · Schwarz PTAS (1009.4529) · Csáji (2409.16173) · Zwick lecture
notes · Kamada–Kojima AEA appendix · Peyré & Cuturi COT book (1803.00567)

**Could not get usable text** — 2:

- `Gale.Shapley.pdf` — a JSTOR scan. The extractor returns single letters per line (`Q K E Q W X`);
  the font has no usable ToUnicode map. I did not read Gale & Shapley 1962 and make no claim from it.
- `LIPIcs.ICALP.2023.2.pdf` — extracts to 2.3 KB, and that is the whole document: it is a one-page
  **talk abstract** by Kyng, not the paper. The catalogue lists it beside arXiv 2203.00671 as an
  "ICALP talk paper" without saying it carries no content.

So: **18 read, 18 skimmed, 2 unreadable, of 38 matched.** I did not read the remaining 13 catalogue
rows at all, because they have no PDF.

---

## 2. Where the catalogue is wrong

Ordered by how much it would cost us to believe.

### 2.1 Maximum Weight Tree Matching is not our problem, and its NP-hardness does not apply

The catalogue calls arXiv 1404.0783 "**the closest**" paper to our hierarchy constraint and builds a
whole conclusion on it:

> If subtrees are not disjoint, or the hierarchy is deeper with "assigning a parent forecloses its
> descendants", the problem is NP-hard — exactly the Maximum Weight Tree Matching result.

The paper's constraint is the opposite of ours. **[read]**

> When a task is assigned to an agent, no other assignment can be made to its sub-entities, as they
> are assumed to be a part of an agent already assigned. […] if an agent is assigned to a task, none
> of its ancestors in the tree can be assigned at all. In a more general term, on every path from
> the root to a leaf in a tree, there could be at most a single assignment.

MWTM selects an **antichain** of the tree: matching a node forbids every ancestor _and_ every
descendant. Our constraint is the reverse — a Figma frame paired to a DOM node does not forbid its
children from pairing, it is the precondition for them pairing inside it. MWTM's hardness comes from
the antichain packing (reduction from E3-SAT), which we do not have. **[read for the construction;
inferred for the non-transfer]**

Second problem: in MWTM only one side is a tree. **[read]** "one task is assigned to one agent" —
tasks are a flat set. It is tree-against-flat-set, not tree-against-tree. Calling it "the closest"
is wrong twice over.

Two things the catalogue leaves out that _are_ in the paper and are useful: **[read]**

- No PTAS either, via MAX-E3-SAT: "MWTM cannot have a polynomial-time approximation scheme (PTAS).
  Otherwise, we could use it to obtain a 7/8+ε approximation algorithm" for satisfiable MAX-E3-SAT.
- Their LP-relaxation heuristic BOA "returns in polynomial time almost optimal solutions that are
  within 1% of even the upper bound." If a hierarchical assignment ever _does_ go NP-hard on us,
  iterative LP relaxation is the measured answer, not greedy.

### 2.2 Two rows point at the wrong paper

**Row "Hospitals/Residents (many-to-one)"** cites `eprints.gla.ac.uk/25737/1/25737.pdf` as Irving,
Manlove & Scott 2008 on Hospitals/Residents. The file is **[read]**:

> Irving, R.W, and Manlove, D. F. and Scott, S. (2008) **The stable marriage problem with master
> preference lists.** Discrete Applied Mathematics, 156 (15). pp. 2959-2977.

A paper about master preference lists, not about HR. It discusses HR in passing. The row's
complexity cell "O(m) for HR" is not a result of this paper.

**Row "SMTI (ties + incomplete lists)"** offers `dcs.gla.ac.uk/~davidm/pubs/8279.pdf` as "Manlove et
al., approximability of MAX-SMTI". The file is **[read]** "Stable Marriage with Ties and **Bounded
Length Preference Lists**", Irving, Manlove & O'Malley. Adjacent topic, different paper, and the
actual result is sharper than the catalogue's bare "MAX-SMTI: NP-hard":

> We show that this problem is solvable in polynomial time if each man's list is of length at most 2
> (even for women's lists that are of unbounded length). However if each man's list is of length at
> most 3, we show that the problem becomes NP-hard and not approximable within some δ > 1, even if
> each woman's list is of length at most 4.

The hardness boundary is at candidate-list length **3**. That is an actionable number — see §4.5.

### 2.3 Kuhn 1955 states no complexity bound, and requires integer costs

Catalogue: "O(n⁴) as stated; O(n³) in modern form".

Kuhn 1955 states nothing of the kind. Its termination argument is: **[read]**

> Starting with any adequate budget […] either it is optimal, and Theorem 6 applies, or it can be
> decreased by Theorem 7. Since it can be improved at most **a finite number of times**, we have
> provided the following answer to the General Assignment Problem […] It can be found by solving a
> **finite sequence** of associated Simple Assignment Problems.

"Finite", not O(n⁴). The O(n⁴) figure belongs to Munkres 1957. And the whole argument depends on a
precondition the catalogue's "ties: yes (arbitrary tiebreak)" cell hides: **[read]** "Given an n by
n matrix R = (r) of **positive integers**" and "Find non-negative **integers** u₁…uₙ and v₁…vₙ". The
decrease-by-a-positive-integral-amount step is what makes it terminate. Our costs are float64.
**[inferred: the integrality precondition matters to us]**

The same row's own retrospective undercuts its title. Kuhn 2012 **[read]**: "the posthumous papers
of Jacobi contain an algorithm that, when examined carefully, is essentially identical to the
Hungarian Method. Since Jacobi died in 1851, this work […]" — and the method is named for Kőnig and
Egerváry, not for Kuhn. The catalogue calls the row "Hungarian method (Kuhn)" and files the
retrospective as "historical context", which inverts what the retrospective says.

### 2.4 Dynamic Hungarian is about changed costs, not about pinning

The Stability table says: "**Dynamic Hungarian** | Yes — this is its purpose | Keep the primal
assignment and duals, re-augment only from affected rows".

Pinning is not its purpose and the paper never mentions it. **[read: the paper nowhere contains
"pin", "force" or "fix an arc"]** Its purpose is cost change:

> In the initialization phase of the dynamic Hungarian algorithm, the affected node is unmatched,
> decreasing the cardinality of the matching by one: if a row i\* of the cost matrix changed, the
> affected node is v_i\* whereas if column j\* changed, the affected node is u_j\*. A new feasible
> value is then computed for the corresponding dual variable α_i or β_j respectively.

The O(kn²) bound is correctly reported **[read: "resulting in a computational complexity of O(kn²)"
and Theorem 3]**, and one detail the catalogue omits is in our favour: **[read]** "Hungarian trees
are grown from all unmatched nodes simultaneously when searching for an augmenting path in each
stage. As such, **no decisions need to be made about the order in which to re-match the unmatched
nodes**." That is an order-independence guarantee, which is exactly what a flapping-prone pipeline
wants.

Two preconditions the catalogue does not state **[read for both]**: the paper assumes a square,
feasible instance throughout (it never discusses rectangular or unbalanced problems, and it
"result[s] again in a complete matching"), and the dual repair step `α_i* = min_j(c_i*j − β_j)`
needs finite costs. **[inferred]** Pinning by setting a pair to −∞ and its row/column to +∞ — the
mechanism the catalogue's own Hungarian/JV row recommends — breaks that step. If we want Dynamic
Hungarian repair _and_ pinning, pinning has to be done by deleting rows and columns, not by cost
surgery.

### 2.5 Hanke & Hougardy does not prove the greedy 1/2 bound, and is not about bipartite graphs

The catalogue's greedy row cites it as "analysis in Hougardy–Hanke" and the Cost section says
"greedy's worst case is exactly 1/2 of optimal total weight for max-weight matching, and the bound
is **tight** (Hougardy–Hanke above)".

The paper states the 1/2 ratio as known background, with no proof and no tightness claim
**[read]**: "A very simple such algorithm is the greedy algorithm. This algorithm has running time
O(m log n) and always finds a matching of weight at least 1/2 of the maximum possible weight." Its
own contribution is 3/4 and 4/5 approximations. Author order on the paper is Hanke, Hougardy.

More consequential: the paper is about **general graphs**, not bipartite. **[read]** "The weighted
matching problem in graphs is to find a matching of maximum […]" and its baseline exact bound is
"O(mn + n² log n)", a general-graph figure. The catalogue places it in a bipartite-assignment map
without saying so, so a reader takes the general-graph running times as bipartite ones.

The one place the 1/2 bound _is_ proved in this set is Morgenstern's Lecture 7, and it proves a
different theorem **[read]**: "The online matching algorithm which matches vertices in U greedily
with weighted vertices in V is a 2-approximation" — **vertex**-weighted, where "the weight of a
matching [is] the sum of the weighted vertices in V who are matched". Not edge-weighted. So across
my whole read set, **the tightness of greedy's 1/2 on edge-weighted bipartite matching is
unsourced.** I believe it; I could not source it here.

### 2.6 Sinkhorn: the authors say the thing the catalogue implies they want

Catalogue complexity: "O(n²/ε) per iteration, GPU-friendly".

The paper's own operation count is **[read]** "These O(d²N) linear algebra operations can be very
quickly executed by using a GPGPU" — d bins, N histograms. There is no 1/ε in the per-iteration
cost; ε in the paper is a convergence **tolerance** on successive iterates ("We use a tolerance of
0.01 on the norm of the difference of two successive iterations"), and the iteration count is
governed by λ, not ε.

The thing the abstract hides and the catalogue repeats as a virtue is that Sinkhorn is _not_ trying
to be the optimal transport solution **[read]**:

> For practical values of λ such as λ = 9 selected above we do not expect the Sinkhorn distance to
> be numerically close to the EMD, **nor believe it to be a desirable property.**

And the constants, which appear only in §5 **[read]**: λ selected by cross-validation from
{5, 7, 9, 11} × 1/q₅₀(M) where q₅₀(M) is the median pairwise distance; "We set the number of
fixed-point iterations to an arbitrary number of **20** iterations"; the recommendation is "setting
a fixed number of iterations that only depends on the value of λ".

**[inferred]** The catalogue's "many-many: yes (fractional)" is true but incomplete: the output is a
soft coupling matrix, not an alignment, so a rounding step is still required and the paper supplies
none.

### 2.7 arXiv 2205.03048 is not a usable secondary source for LAPJV

Catalogue: "Contains a clean restatement of LAPJV; useful secondary source for the algorithm's
steps."

It contains one paragraph. The whole of it **[read]**:

> Another important category of algorithms are shortest augmenting path algorithms such as the
> **Jonker-Volgenant-Castanon (JVC)** (Jonker and Volgenant, 1987). These algorithms are somewhat
> similar to Hungarian method, but apply a better way to update solutions together with a number of
> pre-processing techniques, including column reduction, reduction transfer, and reduction of
> unassigned rows.

That names the three initialization procedures and stops. It also attributes the 1987 paper to a
"Castanon" who is not an author of it (Castañón co-wrote the forward/reverse _auction_ paper with
Bertsekas). Sending someone here for the steps wastes their time; Jonker & Volgenant 1987 itself is
in the download set and carries full Pascal.

### 2.8 The PTAS row solves a different objective

"Scheduling with tree assignment restrictions (PTAS)", arXiv 1009.4529, sits under
"Constrained / hierarchical / structured" with "hierarchy: yes".

The objective is **makespan**, not weight sum **[read]**: "Scheduling on unrelated machines to
minimize the makespan […] the objective is to find a schedule, i.e. an assignment
s : {1,…,n} → {1,…,m} of the jobs to the machines that minimizes the makespan C_max = max Σ…". And
the tree is on **machines only** **[read]**: "we impose that the sets M_j must correspond to the
machines on a path from a node to the root." **[inferred]** Min-max over one side's load has no
reading in our problem. Nothing transfers.

### 2.9 Many-to-many stable matching needs substitutable preferences, which we cannot supply

The row for Martínez et al. says "many-many: yes" with no qualifier. The paper's premise is that
this is conditional **[read]**:

> Unfortunately the set of stable matchings **may be empty**. […] An agent has substitutable
> preferences if he continues to want to be partners with an agent from the other side of the market
> even if other agents become unavailable. […] if [agents] have substitutable preferences then:
> (1) the set of stable matchings is non-empty […]

**[inferred]** A score-additive preference over _sets_ of partners is generally **complementary**,
not substitutable — in a tree, a parent together with its children is worth more than the parts, and
removing the parent's partner devalues the children's. So this formulation does not apply to us, for
a reason the catalogue never raises. Also, the paper gives no complexity bound anywhere; the
catalogue's "exponential (enumerates the lattice)" is an inference presented as a fact.

### 2.10 Integrality preconditions dropped in three rows

**Gabow & Tarjan 1989** **[read]**: "costs are assumed to be integral" and, from §1, "This requires
the costs to be integral-valued. Further, **for the algorithms to be efficient, costs should be
polynomially bounded in the number of vertices, i.e., at most n^O(1)**." The catalogue's
"integer costs ≤ N" covers half of this; the polynomial-boundedness half is hidden.

**Chen, Kyng, Liu, Peng, Probst Gutenberg & Sachdeva 2022** **[read]**: "exact maximum flows and
minimum-cost flows on directed graphs with m edges and **polynomially bounded integral demands,
costs, and capacities** in m^{1+o(1)} time." The catalogue lists m^{1+o(1)} under "Min-cost max-flow
(general formulation)" as if it were a formulation we could adopt. **[inferred]** At n ≤ 2000 with
float64 costs, the m^{o(1)} factor and the integrality requirement make this unusable; it belongs in
the rejected pile, not in the main table.

**Kuhn 1955**, as above.

---

## 3. What the abstracts hid

### 3.1 Jonker & Volgenant's tie-break is explicitly arbitrary — in the pseudocode

This is the best evidence in the whole set for the flipping question, and the catalogue does not
have it. Figure 5, procedure AUGMENT **[read, verbatim from the paper's Pascal]**:

```
if SCAN = { } then
begin  # = min {d [j] [j ~ TODO} ;  SCAN: = {j [ d [3] = p} ;  TODO: = TODO - SCAN;
       for all je SCAN do if y [3] = 0 then go to augment end;
select any j* ~ SCAN;  i: = y [j*];  SCAN: = SCAN- {j*} ;  READY: = READY + {j*} ;
```

`select any j* ∈ SCAN` — at a distance tie the algorithm picks arbitrarily, and the set SCAN is
built from _all_ columns at the current minimum. The "for all j ∈ SCAN do if y[j]=0 then go to
augment" line takes whichever free column iteration order reaches first.

There is a second, deliberate ordering bias in the initialization **[read]**:

> The first procedure is standard column reduction. An implementation detail is considering the
> **columns in reverse order**. So, the low indexed columns are most likely to remain unassigned. As
> a consequence, if minimum reduced costs in a row occur at an unassigned column, this column is
> automatically selected as the first in which the minimum occurs.

**[inferred]** Two consequences for us. First, JV's output on a tied instance is a function of
column index order, so our assignment is a function of whatever order `costs.right` happens to be
in. Second, the choice is made _inside_ the solver, so no amount of post-hoc hysteresis in
`stabiliser.ts` reaches it — hysteresis can only keep an incumbent that the solver already offered.
I did not read our actual solver (`linear-sum-assignment@1.0.9` is not installed in this worktree),
so whether it inherits JV's `select any` or imposes its own order is **unverified**. That is a cheap
check someone should make.

The catalogue's claim that "LSAP has multiple optima under ties" is, across my whole read set,
**asserted nowhere in a paper**. It is true and elementary, but the catalogue sources it to nothing,
and the concrete mechanism — arbitrary selection at distance ties plus a reverse-order column scan —
is in a paper the catalogue already links and apparently nobody opened.

### 3.2 JV's initialization is 60–70% of its runtime

**[read]** "This initialization phase takes 60% to 70% of total run time, whereas simple column and
row reduction would take about 20%." And the measured effect, Table 1 at n=100: reduction sum
reaches 96.6% of optimum (cost range 1–100) or 98.0% (1–1000) against 87.2% for plain column-and-row
reduction, with 90–95 of 100 rows already assigned before augmentation starts.

**[inferred]** If we ever warm-start, the duals are where the value is, not the primal assignment.

### 3.3 The refusal boundary is where the optimum is provably non-unique

arXiv 2610.35948, §3.2, with its own counterexample **[read]**:

> Equation (2) is **not equivalent to solving a required assignment and then discarding expensive
> pairs**. For example, let [C] = [0, 0.9; 0.9, +∞], L = 1. Two real pairs cost 1.8. Selecting only
> the zero-cost pair leaves two unmatched vertices and costs 1.0 under (2). Both nonzero finite
> edges are below the threshold, yet the smaller matching is preferable.
>
> At equality, a real edge of cost L can tie with rejecting both endpoints. **The objective does not
> impose maximum cardinality among equal-cost optima.** Applications that require a particular
> inclusive-threshold or cardinality rule must specify it separately.

This is the proved version of the flipping claim, and it lands exactly on our boundary: a pair whose
score equals the refusal price is tied with refusing both of its endpoints, and the solver is free to
go either way, run to run. **[inferred]** Any refusal price we pick needs an explicit tie convention
beside it, or the accept/refuse boundary itself is a flap source independent of the scores.

### 3.4 The clean refusal reduction, and its float caveat

Same paper, §§3.3 and 3.5 **[read]**:

> Proposition 1. In exact arithmetic, minimizing (2) is equivalent to minimizing P(A) = Σ C_ij +
> L(r − …) […] every smaller-side row can either select a real column or take a rejection option
> costing L. **No separate dummy column is needed for each possible rejection.**

> Proposition 3. […] Define a capped matrix on the original r × c dimensions: Ĉ_ij = min(C_ij, L)
> […] Let B be a minimum-cost required matching of all r rows under (7). Retain only its pairs whose
> original cost is **strictly below** L. The retained matching minimizes (3); **rejecting equality
> ties is one valid optimality convention.**

So with a _uniform_ refusal price, refusal needs no dummy columns at all: cap every cost at L, solve
the ordinary rectangular problem, drop pairs at or above L. That is a strictly smaller matrix than
what `buildMatrix` in `solver.ts:89` constructs today (it builds `(rows+columns)²` with a
`refuse(node)` on the diagonal and a `blocked` big-M fill). **[inferred]** The reduction only holds
for uniform L, and our prices are per-row, so it does not apply as-is — but it tells us the per-row
price is what forces the square expansion, and a uniform price would remove it.

And the caveat that only appears in §4.5 **[read]**:

> For a finite limit L, the interface rounds L/2 to the selected cost dtype, doubles that value, and
> converts the result to the float64 row penalty p. **The effective row penalty p need not equal the
> supplied L.** The theoretical equivalence therefore applies to the represented costs and effective
> penalty. […] Native output does not apply a raw C_ij ≥ L post-filter, so **computed-tie preference
> does not guarantee rejection whenever the raw cost equals the supplied limit**.

Honest reporting worth noting, also from §5.4: "The saved preflight contains 4,195 passed
fixture/method results, 2,864 unsupported combinations and **11 numerical-boundary limitation
records** per environment […] all 11 records concern a **threshold-adjacent** fixture or its
transpose." Every one of their recorded numerical failures is at the refusal boundary. **[read]**

The preprint also disclaims what the catalogue's "claimed better than square-expansion JV" implies:
**[read]** "The contribution is **software integration and reproducible performance
characterization** […] no algorithmic priority, statistical significance or universal solver ranking
is claimed" and "we claim no new optional-assignment objective, null-terminal principle, algorithmic
priority or asymptotic improvement over the compact predecessors." The catalogue's "verify claims
before relying on them" warning is fair but points at the wrong risk: the authors are not
overclaiming, they are explicitly *under*claiming, and the real predecessor is Bougleux & Brun's
LSAPE (2016), which the catalogue does not list at all.

### 3.5 Edge covers cannot refuse — at all

The brief asks what the non-learned literature does about refusal. Padó & Lapata's answer is: edge
covers **cannot**, and that is the paper's own stated limitation. **[read]**

> An edge cover is a subgraph of a bipartite graph so that each node is linked to **at least one**
> node of the other partition. […] all source and target nodes have to take part in some alignment.
> We argue that this is desirable in modelling constituent alignment, since important linguistic
> units will not be ignored. […] Since each node of either side has to participate in at least one
> alignment, **edge covers cannot account for insertions** arising when constituents in the source
> language have no counterpart in their target language, or vice versa, as is the case for
> **deletions**.

And in their conclusion **[read]**: "it falls short of modelling translational divergences such as
substitutions or insertions/deletions."

Their actual refusal mechanism is in the _matching_ variant, not the cover, and the price is zero
**[read]**: "In such cases, **dummy nodes** are introduced in the smaller partition to enable perfect
matching. **Dummy nodes are assigned a similarity of zero** with all other nodes. Alignments to
dummy nodes […] are ignored during projection."

Complexity, correctly reported by the catalogue and worth having the source for **[read]**: edge
covers reduce to perfect matching on an auxiliary graph with two partitions of size |U_s| + |U_t|
(Eiter & Mannila 1997), "This allows the computation of general minimum weight edge covers in time
O((|U_s| + |U_t|)³)."

### 3.6 Padó & Lapata's own numbers argue against the cover

The catalogue calls edge cover "the formal answer to many-to-many" and `cover.ts` cites it. The
paper's measurements put the cover **second** in every condition. **[read, Tables 1 and 2]**

| Condition           | Forward  | PerfMatch | EdgeCover |
| ------------------- | -------- | --------- | --------- |
| No filter (dev)     | 60.9     | **62.1**  | 61.2      |
| NA filter (dev)     | 63.9     | **67.2**  | 66.5      |
| NC filter (dev)     | 54.8     | **64.0**  | 61.8      |
| Arg filter (dev)    | **65.0** | 60.2      | 64.8      |
| Intersective (test) | 67.5     | **69.2**  | 68.7      |
| Manual (test)       | 70.4     | **71.4**  | 70.6      |

> PerfMatch yields a significantly higher precision (using a χ² test, p < 0.01) than Forward and
> EdgeCover. […] In general, PerfMatch seems less sensitive to the type of filtering used; it yields
> best results in three out of four filtering conditions.

And the diagnosis of _why_, which is the sentence we should have read a year ago **[read]**:

> EdgeCover, which can model one-to-many-relationships, **acts confidently** and aligns the NP to
> the German S to maximise the overlap similarity, incurring both a precision and a recall error.
> PerfMatch, on the other hand, cannot handle one-to-many relationships, **acts cautiously** and
> aligns the English NP to a dummy node, leading to a recall error.

The cover trades precision for recall by construction, because the obligation to cover every node
means a node with no good partner takes its least-bad one. **[inferred]** `coverResidue` in
`cover.ts` guards this with `chosen.score.total <= input.price` so it is not the paper's unconditional
cover — but that guard is doing all the work, and with the price below chance (`measured.ts:167`) the
guard is off and we are running the paper's worse model.

One more thing the catalogue omits entirely: the paper's gains come mostly from **filtering**, not
from the formulation. NA filtering lifts PerfMatch 62.1 → 67.2 while the formulation change lifts it
60.9 → 62.1. **[read]** "we have shown that tree-based noise filtering techniques are **essential**
for good performance." Their best filter is the cheap one: remove words left unaligned by the
automatic word alignment, and prune non-terminals whose terminals are gone. The aggressive
`Arg` filter _hurt_ PerfMatch badly (precision 80.4, recall 48.1) **[read]** "the filter removes the
majority of nodes in the target partition causing a proliferation of dummy nodes. The resulting edge
covers are relatively unnatural, thus counterbalancing the advantages of global optimisation."

### 3.7 DeNero & Klein's NP-hardness is about segmentation, not multiplicity

The catalogue (in `linguistics-alignment.md`, carried into the reasoning here) frames P08-2007 as
proving "unconstrained many-to-many segment alignment is NP-hard" and concludes "edge cover, or
matching plus controlled fertility — never unconstrained many-to-many search."

What is actually proved **[read]**: the space is "**bijective** phrase alignments" — "those
a ⊆ {e_ij} × {f_kl} that use each word token in **exactly one** link", where phrases are contiguous
spans and the alignment must **partition** both sentences. The reduction from SAT works by making
`assign(v)` words consume _all_ tokens of a literal, so the hardness comes from choosing the
segmentation. The paper is explicit that multiplicity alone is not the problem:

> This result holds **despite** the fact that the related problem of finding an optimal matching in a
> weighted bipartite graph (the ASSIGNMENT problem) is polynomial-time solvable using the Hungarian
> algorithm.

**[inferred]** Our node sets are fixed — Figma nodes and DOM nodes are given, we do not choose
spans — so we are never in this problem. The catalogue uses the result as a fence around our design
("never unconstrained many-to-many search"), and the fence is around a different field. Many-to-many
over a _fixed_ node set with multiplicity bounds is polynomial (it is b-matching).

Also missed: their positive result. **[read]** "exact solutions to the Viterbi search problem can be
found by highly optimized, general purpose ILP solvers. While ILP is of course also NP-hard, we show
that, **empirically, exact solutions are found very quickly for most problem instances**."

### 3.8 Online RANKING's 1/2 bound is about _deterministic_, not about greedy

Catalogue: "greedy/deterministic online is only 1/2". Devanur–Jain–Kleinberg says **[read]** "any
deterministic algorithm cannot be better than 1/2-competitive in the worst case" — correct as
reported, but the catalogue's Cost section reuses the same 1/2 for _offline_ greedy on weighted
matching (§2.5), which is a different theorem from a different literature. Two unrelated 1/2s are
doing one job in the catalogue.

---

## 4. What applies to us, ranked

Each entry says what it needs as input and whether we have it.

### 4.1 Auction with similar objects — the one real answer to flipping, and it is not in the catalogue

Bertsekas 1992 §5.1 names our exact failure mode and gives a non-learned fix. The catalogue cites
this paper twice and never mentions the section. **[read]**

Figure 8's caption: "Typical example where a transportation problem is converted into an equivalent
assignment problem and the **duplicate objects induce price wars** in the auction algorithm. […] The
persons 1, 2, and 3 will keep on bidding up the prices of objects 1 and 1' by 2ε increments until
one of the prices reaches or exceeds the minimum of a₁₁, a₂₁, and a₃₁."

Price wars are defined as **[read]** "protracted sequences of small price rises resulting from
groups of persons competing for a smaller number of **roughly equally desirable objects**." That is
a list of interchangeable DOM nodes — repeated cards, table rows, nav items — competing for Figma
nodes that cannot tell them apart.

The mechanism:

> For each object j, we maintain a **contention threshold**. If j is unassigned, the contention
> threshold is equal to the initial price p_j; each time j is assigned to a new person i, the
> contention threshold is set to ε plus the minimum level to which p_j should rise before i finds an
> object from a **different similarity class** equally attractive to j. The prices are determined by
> the contention thresholds. In particular, the price of an object j is the minimum contention
> threshold over the objects of the similarity class M(j) of j. Thus, **all objects in a similarity
> class have the same price** but possibly different contention thresholds.

And the earlier framing: "a_i1 may be viewed as a contention threshold to be reached by the prices
of **all** the similar objects before person i becomes interested in an object outside their
similarity class."

**What it needs**: an equivalence relation on one side grouping interchangeable nodes.
**Do we have it**: partly. `canonical.ts` already computes absorbed units (`pageUnits`,
`designUnits`, `unitKeys`) and groups inline runs and filler wrappers. That is an equivalence
relation of the right shape, built for a different purpose. **[inferred]** The transferable idea
does not require adopting auction at all: it is "collapse interchangeable columns into one column
with a multiplicity, assign to the class, then distribute within the class by a deterministic key."
That removes the tie _before_ the solver sees it, which is the only place a tie can be removed
reproducibly — see §3.1 on why hysteresis cannot reach it.

### 4.2 Capped-cost refusal with a uniform price

arXiv 2610.35948 Proposition 3, quoted in §3.4. **What it needs**: one uniform refusal price L.
**Do we have it**: no — `measured.ts` computes a per-row price. **[inferred]** The trade is explicit:
a uniform price buys a matrix of r×c instead of (r+c)², an exact cap-and-filter equivalence, and a
stated tie convention; a per-row price buys sensitivity to how distinctive each node is. Given that
the per-row price is currently the live defect, a uniform price is worth pricing as an option rather
than assumed away.

### 4.3 Refuse at zero, not at a fraction of chance

**[read]** Both non-learned refusal prices in this literature sit at _no evidence_:

- Padó & Lapata: "Dummy nodes are assigned a **similarity of zero** with all other nodes."
- Bertsekas 1992 §9.2, for the two-sided case where either side may go unmatched: "This problem can
  be converted to an asymmetric assignment problem where all persons must be assigned by introducing
  for each person i an artificial object i' and a **zero benefit** pair (i, i')."

**[inferred]** In our scoring, zero already means "no better than chance": `readLogRatio` in
`weights.ts:143` is `max(0, log(agreement/chance))`, fitted against a sampled null, so a score of 0
_is_ the chance level. The `meanAgainstAnyone` price in `measured.ts:160` then estimates the chance
level a second time and divides it by `lenience`. That is not only below chance (the known defect) —
it double-counts chance, because the log-ratio weights already divided it out. The literature's
price, translated into our units, is **0**. The per-row refinement over 0 would be a _margin_ above
chance, which is a different quantity from a _fraction_ of a mean.

I am flagging this as design input to the lane already fixing `measured.ts:167`, not as a second fix.

### 4.4 Bertsekas's reserve-price condition, and why it is derived not declared

The brief asks whether auction algorithms use reserve prices. They do, and the price is a _solution
property_, not a parameter. Proposition 8's third ε-CS condition **[read]**:

> p_j ≤ min over k assigned under S of p_k, ∀ j : unassigned under S

An unassigned object's price must be no more than the cheapest assigned object's price. The paper
explains what goes wrong without it **[read]**:

> forward auction cannot resolve whether the objects that were left unassigned upon termination are
> **intrinsically undesirable** because they offer relatively low benefit to the persons, or whether
> they were left unassigned because **their initial prices were high** relative to the initial
> prices of the assigned objects.

That distinction is exactly the one our refusals confuse: a Figma node left over because nothing
matches it, versus one left over because the solver spent its partner elsewhere. The fix is modified
reverse auction, which lowers unassigned objects' prices until (37c) holds, with λ = min assigned
price held fixed and only objects with p_j > λ participating.

**What it needs**: a price vector, i.e. an auction solver. **Do we have it**: no, we call
`linearSumAssignment`. **[inferred]** But the _diagnostic_ transfers without the solver: after an
assignment, a refused node's best available score compared against the weakest accepted pair's score
tells us which of the two kinds of refusal it is. `cover.ts`'s `readMutual` already computes
something adjacent (`chosen.score.total <= max(refuse(node), refuse(partner))`). Reporting the
distinction would make refusals explainable, which the catalogue correctly lists as greedy's one
advantage over LSAP.

### 4.5 A master list on one side makes the optimum unique

The mislabelled row (§2.2) hides the most useful stability result in the set. Irving, Manlove &
Scott **[read]**:

> for a given instance of smi-1ml (or smi-2ml) there is a **unique** stable matching, which may be
> found in **linear time** using Algorithm Greedy-SMI-1ML.

A "master list" is a single global ranking from which one side's preferences are derived by deletion:
"each woman's preference list contains her acceptable partners ranked precisely according to the
master list." The algorithm is four lines **[read]**: `for i in 1…n: if m_i's list contains an
unmatched woman w := first unmatched woman on m_i's list; M := M ∪ {(m_i, w)}`.

**What it needs**: one side's preferences derived from a single global order.
**Do we have it**: no — our scores are pairwise, so each left node ranks right nodes differently.
**[inferred]** Nor should we force it; a global ranking of DOM nodes would throw away the geometry
term. But it names the exact property that buys uniqueness, which is worth knowing when we reach for
a tie-break: a tie-break derived from one global key is uniqueness-preserving in a way that a
pairwise tie-break is not. `cover.ts`'s `readBest` already falls back to `partner.key` order, which
is a global key — that instinct was right.

The same paper gives the invariance result the catalogue attributes to the Rural Hospitals Theorem,
with the correct citation and the correct scope **[read]**: "Gale and **Sotomayor** showed that every
stable matching for a given **smi** instance has the same size and matches exactly the same set of
people." The catalogue states it for Hospitals/Residents and cites nobody. Different theorem,
different setting; Roth 1986 is the HR one and is not in the set.

### 4.6 The median stable matching — a canonical choice among optima

Sethuraman, Teo & Qian **[read, abstract and §1]**: the fractional stable matching polytope has a
geometric structure "view[ed] as a generalization of the lattice structure (for integral stable
matchings) to fractional stable matchings", used to deduce "the existence of a **median** stable
matching". The catalogue's row says only "LP/polytope view of many-to-one stable matching" and never
mentions the median, which is the paper's headline and the only transferable piece.

**What it needs**: a lattice of optima to take the median of. **Do we have it**: not in LSAP — the
lattice is a stable-matching structure, not an LP-optima structure. **[inferred]** The _idea_
transfers: when several optima exist, a canonical function of all of them is stabler than an
arbitrary one. This is the principled version of what `stabiliser.ts` approximates with hysteresis,
and it is why §4.1 (remove the tie) beats both.

### 4.7 Dynamic Hungarian, for the pattern we actually have

O(kn²) repair for k changed rows or columns **[read, Theorem 3]**, with order-independence of the
re-match (§2.4). **What it needs**: the previous assignment, its duals, and a square feasible
instance. **Do we have it**: we keep the previous _assignment_ in `Mapping`, not the duals, and
`linear-sum-assignment` does not return them. **[inferred]** This is the right shape for incremental
re-pairing after a small DOM edit, and the blocker is a solver that exposes duals — the same blocker
as §4.4. One solver choice unlocks both.

### 4.8 What does not apply

- **MWTM** (§2.1) — opposite constraint, one side flat.
- **PTAS for tree assignment restrictions** (§2.8) — makespan objective.
- **Almost-linear min-cost flow** (§2.10) — integral polynomially bounded costs, galactic constants.
- **Gabow–Tarjan** (§2.10) — integral, polynomially bounded costs.
- **Many-to-many stable matching** (§2.9) — needs substitutable preferences; ours are complementary.
- **Regional-cap family** (2107.03123, 2502.14690, 2504.17467) — **[skimmed]** all three are about
  _distributional_ caps (a region's hospitals share a quota). We have no quota. The catalogue's
  "hierarchy: regions = a one-level hierarchy" is a strained reading of a constraint that has nothing
  to do with ancestry.
- **Online RANKING** — irrevocable decisions. We re-solve every run, so the 1−1/e ceiling is a
  ceiling on a problem we are not solving.
- **Sinkhorn** (§2.6) — produces a soft coupling the authors do not intend to be near-optimal, with
  no rounding step supplied.

---

## 5. What I would check next

1. **Read `linear-sum-assignment@1.0.9`'s tie behaviour** (§3.1). One file, and it decides whether
   flipping originates in the solver or upstream of it. `node_modules` is not installed in this
   worktree, so I could not.
2. **Bougleux & Brun 2016, LSAPE** — named by 2610.35948 as the real predecessor for optional
   assignment with per-element insertion/deletion costs, which is _our_ price model, not the uniform
   one. Absent from the catalogue entirely. **[read: 2610.35948's Table 1 comparing the two designs]**
3. **Roth 1986** for the Rural Hospitals Theorem, if we keep citing it (§4.5).
4. **Eiter & Mannila 1997**, _Distance measures for point sets and their computation_, Acta
   Informatica 34(2):109–133 — the actual source of the edge-cover-to-matching reduction that
   `cover.ts` depends on for its complexity claim. Cited by Padó & Lapata, not in the catalogue.
   **[read: Padó & Lapata's citation of it]**

---

## 6. Corrections the catalogue should carry

Smallest diff that stops the next reader being misled:

| Row                                          | Change                                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hungarian method (Kuhn)                      | Complexity "finite (no bound stated); O(n⁴) is Munkres 1957". Add "requires integer costs".                                                             |
| Maximum Weight Tree Matching                 | Drop "the closest". State the antichain constraint; note one side is flat.                                                                              |
| Hospitals/Residents (Irving, Manlove, Scott) | Retitle to _The stable marriage problem with master preference lists_. Add the uniqueness-under-master-list result.                                     |
| SMTI (ties + incomplete lists)               | Retitle the linked PDF to _Stable Marriage with Ties and Bounded Length Preference Lists_; record the length-2/length-3 boundary.                       |
| Greedy (heaviest-edge-first)                 | Hanke & Hougardy assert, not prove, 1/2, and the paper is general-graph. Drop "tight (Hougardy–Hanke)".                                                 |
| Sinkhorn / entropic OT                       | Replace "O(n²/ε) per iteration" with "O(d²N) per iteration, ~20 fixed iterations, λ ≈ 9/q₅₀(M)". Add that the authors do not intend convergence to EMD. |
| Verifiable MPC solver                        | Drop "clean restatement of LAPJV".                                                                                                                      |
| Min-cost max-flow / Gabow–Tarjan             | Add "integral, polynomially bounded costs".                                                                                                             |
| Many-to-many stable matching                 | Add "requires substitutable preferences; the stable set may be empty without them". Mark the exponential bound as inferred.                             |
| PTAS for tree assignment restrictions        | Note the objective is makespan and the tree is on one side only.                                                                                        |
| Many-to-one geometry / fairness              | Add the median stable matching result.                                                                                                                  |
| Dynamic Hungarian (Stability table)          | "Pinning: not addressed by the paper; its subject is changed costs."                                                                                    |
| ICALP talk paper (2203.00671 row)            | Mark as a one-page talk abstract.                                                                                                                       |
| Kamada–Kojima, Bertsekas 1979 LIDS           | Links marked ✅ but the files are not in the download set.                                                                                              |
| Stability section                            | "LSAP has multiple optima under ties" is unsourced here; cite JV 1987's `select any j* ∈ SCAN` and 2610.35948 §3.2 for the refusal-boundary tie.        |

---

## 7. One-line summary

The catalogue's conclusions about _which algorithm_ are mostly sound; its conclusions about _why_
are not, because the two papers it leans on hardest for the hierarchy and many-to-many arguments
(MWTM and the edge cover) say something different from what the summaries say — MWTM forbids the
nesting we rely on, and Padó & Lapata measured the cover as the _worse_ model and said so. The
answer to the refusal question is in a section of a paper the catalogue cites twice and nobody
opened: Bertsekas 1992 §5.1, which names "duplicate objects induce price wars" as our failure mode
and resolves it by giving interchangeable objects one shared price.
