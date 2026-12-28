# Reading the information-theory papers

What the December catalogue (`papers/information-theory.md`) claims, against what the PDFs say.

Every claim below is marked **[read]** — I read it in the paper and can point at the page — or
**[inferred]** — I reasoned it from a paper plus our code, and nobody wrote it down anywhere.

The December catalogue drew its "Method" and "Complexity" columns from abstracts. This pass reads
the primary sources for section 3 (Fellegi–Sunter and record linkage), the parts of sections 1, 2,
4, 5, 6, 7 and 8 the pairing design leans on, and checks the specific questions the maintainer
asked: what the two thresholds should be, how to get the m-probability without labels, whether
Wald's SPRT is the right frame, and what the `max(0, ...)` in `readLogRatio` costs.

## Counts, exactly

- Catalogue URLs: **84** distinct. Matched to a downloaded PDF by the `grab.py` filename rule: **80**.
- **Not on disk** (4). All four are marked ✅ verified in the catalogue, so these are download
  failures, not bad links:
  - `home.cs.colorado.edu/~mozer/.../Platt1999.pdf` — Platt scaling, the primary source for §5's
    central recommendation.
  - `stat.washington.edu/mmp/Papers/compare-colt.pdf` — Meilă 2003 COLT (the 2007 JMVA version
    _is_ on disk).
  - `journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0224365` (§10).
  - `osti.gov/servlets/purl/1724461` (§10).
- **Could not extract text: 1.** Kass & Raftery 1995 is a pure scan with no text layer. I read it by
  pulling the embedded page images and reading them directly, so it counts as read, not as lost.
- **Read in substantial part** (multiple sections, enough to quote and to check the catalogue row):
  **14** — Fellegi & Sunter 1969; Winkler 2000; Dasylva et al. 2019; Sadinle 2017; Enamorado,
  Fifield & Imai 2019; Ranbaduge, Christen & Schnell 2021; Angelopoulos & Bates 2021;
  Niculescu-Mizil & Caruana 2005; Cebrián, Alfonseca & Ortega 2005; Grünwald & Roos 2019;
  Mudgal et al. 2018; Sadinle, Lei & Wasserman 2019; Hand 2006; Vinh, Epps & Bailey 2010.
- **Read in part** (the sections that bear on a catalogue claim, not the whole paper): **3** —
  Winkler 2006 (§3.5 and §4 only; it is a 70-page survey), Binette & Steorts 2022 (§6, §8),
  Kass & Raftery 1995 (§3.2 and p. 775).
- **Skimmed only** (text extracted, identity and abstract checked, targeted greps run, not read):
  **63**. I extracted all 80 to text and ran corpus-wide greps for `sequential probability ratio`,
  `SPRT`, `Wald`, `optional stopping`, `test martingale`, `anytime-valid`, `e-value` and
  `supermartingale`, plus identity checks on every §2 NID/NCD row. Those greps are how I can say
  what the corpus does and does not contain; they are not reading.

Tooling note: there is no `pdftotext`, `pdftk` or `mutool` on this machine and `pip install` is
blocked by PEP 668. I made a venv at `/tmp/itscan/venv` with `pypdf` and `pillow`, extracted text
to `/tmp/itscan/txt/`, and rendered scanned pages to PNG for the two papers with no text layer.

---

## 1. Where the catalogue is wrong

### 1.1 §3, "Large Scale Record Linkage in the Presence of Missing Data" (arXiv 2104.09677)

Catalogue: _"FS with principled missingness handling"_, implementation _"explicit third agreement
level per feature"_.

**[read]** The paper is not a Fellegi–Sunter paper. It is Ranbaduge, Christen & Schnell, and the
method is attribute signatures plus a record graph: _"We first generate a set of attribute signatures
for each record, where each signature is formed by concatenating one or more tokens (substrings)
extracted from QID values"_ (§3, Definition 3.1), then _"we use the relationships between records in
a database, as identified through some attributes such as family relationship, address, or phone
number"_ (Definition 3.2, record graph). There is no m-probability, no u-probability, no likelihood
ratio and no decision rule in the paper. "Fellegi" occurs three times in the whole file: once in the
references, once citing Winkler 2000, and once as _"(Link) as proposed by Fellegi and Sunter [15] as
a baseline"_ — it is a **comparison baseline they beat**, not the method.

The "third agreement level per feature" implementation note is not in this paper either. That idea
belongs to Sadinle (2014, 2017) and is what fastLink implements; see 1.2.

This row is the worst in the section, because it is the row that says how to handle a Figma node
with no counterpart feature, and the paper behind it has nothing to say about that.

### 1.2 §3, fastLink (Enamorado, Fifield & Imai 2019)

Catalogue: _"a battle-tested, documented reference implementation of the FS/EM estimator… read it as
a spec"_, under a section headed by the two-threshold decision rule.

**[read]** fastLink does not implement the two-threshold rule. It computes a single posterior match
probability per pair (their eq. 4) and then _"we call a pair (i, j) a match if the match probability
ξij exceeds S"_ — one cutoff, no possible-link band. The thresholds are not derived from stipulated
error rates: _"Researchers typically select, at their own discretion, the value of S such that the
FDR is sufficiently small."_ Their footnote 8 is explicit that the principled version is out of
reach: _"A more principled solution to the threshold S selection problem would require data for
which the true matching status M(i, j) is known… However, in record linkage problems, only in rare
occasions do labeled data sets exist."_ What they offer instead are **post-hoc estimators of FDR and
FNR** from the fitted model (their eqs. 5 and 6) — you pick S, then read off what it cost you.

The missingness handling the catalogue attributed to 2104.09677 is here: _"researchers often treat
missing data as disagreements… This procedure is problematic because a true match can contain
missing values"_, and instead they assume missing at random conditional on the latent match
indicator, _"we can simply ignore missing data"_. That is the row that should have carried the
"don't let missing read as disagree" note.

Read as a spec it is still the best thing in the section, but it is a spec for a _different_
decision rule than the one the catalogue says we are adopting.

### 1.3 §3, "Revisiting the Probabilistic Method of Record Linkage" (arXiv 1911.01874)

Catalogue: _"re-derivation/critique of the FS decision rule"_, gives us _"sharpens what the
thresholds actually guarantee"_.

**[read]** Dasylva, Goussanou, Ajavon & Abousaleh (Statistics Canada) do not re-derive the decision
rule and never touch the thresholds. They change the estimand. The paper models **the number of
neighbours** of a record — _"the proposed model is a finite mixture where each component is the sum
of a Bernoulli variable with an independent Poisson variable"_ (abstract) — and recovers the linkage
parameters from that distribution instead of from agreement patterns. Their motivation is
identification, not thresholds: _"Since log-linear models with interactions are not generally known
to have the identification property, some of them may lack it. In such a model, there are simply too
many parameters to estimate from the data at hand, no matter how large the sample."_

The row is mislabelled but the paper turns out to be the single most applicable thing I read; see
3.1.

### 1.4 §3, "(Almost) All of Entity Resolution" (Binette & Steorts 2022)

Catalogue: _"covers why pairwise F1 misleads and how to propagate linkage uncertainty downstream"_.

**[read]** The second half is right — §7.2 and the discussion cover propagating linkage uncertainty
into downstream analysis. The first half is invented. The strings `F1`, `F-measure`, `F-score`,
`adjusted Rand` and `variation of information` do not appear in the paper. What it says about
pairwise metrics is milder and different: _"the corresponding false match and false non-match rates
(or precision and recall) are pairwise evaluation metrics of performance. With the exception of
Bayesian FS, these methods treat record pairs as being independent of one another, without
accounting for the consequences of transitivity or other constraints on the linkage structure."_ The
objection is to pairwise _independence_, not to F1 as a score.

### 1.5 §6, conformal prediction: "the guarantee holds with tiny calibration sets"

Catalogue section header: _"the guarantee holds with tiny calibration sets (exchangeability only, no
model assumptions)"_, and the Vovk cross-conformal row: _"**the one to use at 10 labelled pages**"_.

**[read]** Angelopoulos & Bates say the opposite about sizing, in their own §3.2: _"Roughly
speaking, our conclusion will be that choosing a calibration set of size n = 1000 is sufficient for
most purposes."_ The reason is that coverage conditional on the calibration set is random:
`P(Ytest ∈ C(Xtest) | calibration) ~ Beta(n + 1 − l, l)` with `l = ⌊(n + 1)α⌋`. Their Table 1, for
α = 0.1 and δ = 0.1, gives the calibration size needed for coverage slack ε:

| ε    | 0.1 | 0.05 | 0.01 | 0.005 | 0.001  |
| ---- | --- | ---- | ---- | ----- | ------ |
| n(ε) | 22  | 102  | 2491 | 9812  | 244390 |

So: the _marginal_ guarantee holds at any n, which is the true statement the catalogue garbled, but
with n = 10 the realised coverage is a draw from a Beta that is nowhere near 0.9.

**[read]** And a hard precondition the catalogue omits entirely, from their Appendix D:
`q̂ = s_⌈(n+1)(1−α)⌉` only _"when α ≥ 1/(n+1) and q̂ = ∞ otherwise"_. At n = 10 and α = 0.05,
1/(n+1) = 0.0909 > α, so q̂ = ∞ and **every prediction set is the whole candidate list**. The method
does not degrade at 10 pages; it returns a vacuous answer.

### 1.6 §4, Vinh, Epps & Bailey 2010

Catalogue: _"use AMI, not NMI, for small pages"_.

**[read]** The paper's own top-line recommendation is NID, not AMI: _"We therefore advocate the NID
as a 'general purpose' measure for clustering validation, comparison and algorithm design"_, and
_"One of the theoretical advantages of the NID over the popular adjusted Rand index is that it can be
used in the non-adjusted form (when N/K is large), thus enjoying the property of being a true
metric."_ The catalogue inverted which measure the paper is for.

It also dropped the constant that makes the advice actionable: _"if the number of data items is
large compared to the number of clusters, for example, N/K ≥ 100, then the expected mutual
information is fairly close to zero"_. **[inferred]** For us that constant is damning in the other
direction: a page's pairing is near-bijective, so K ≈ N and N/K ≈ 1 — the worst possible regime,
three orders of magnitude from where unadjusted MI is safe. Chance correction is not optional here,
it is the whole measurement.

### 1.7 §1, Grünwald & Roos 2019

Catalogue: _"shows naive two-part MDL is often wrong"_ and _"NML regret term is a principled
replacement for 'how many weights may I tune on 10 pages'"_.

**[read]** The paper does not say two-part MDL is wrong. It says two-part codes have no special
status: _"after 30 years it turned out there is nothing either conceptually or mathematically that
indicates the need for 2-part codes and countable sets: for any luckiness function v, the resulting
procedure has a code length interpretation, and Grünwald and Mehta [2019] show that all consistency
and convergence results that hold for 2-part estimators also hold for general MDL estimators."_

More to the point for us, their eq. (14) says all six universal codes — two-part, Bayes, NML,
prequential, switch, RIPr — share the same asymptotic expansion for sufficiently regular
k-dimensional models: `−log p̄(zⁿ) ≤ −log p_θ̂ml(zⁿ)(zⁿ) + (k/2)·log n + C`. **[inferred]** So to
first order NML's regret _is_ the BIC penalty `(k/2)·log n`. At six fitted terms and a few hundred
candidate pairs per page, that is roughly `3·log n` nats and it is the same number whichever
universal code you reach for. Reaching for NML specifically buys nothing here; the catalogue
presented it as a distinct and better answer.

### 1.8 §2, "Common Pitfalls Using the NCD" (Cebrián, Alfonseca & Ortega 2005)

Catalogue: _"gzip's 32 KB window makes NCD meaningless past that size"_, implementation _"use a
large-window compressor (zstd long mode) and test idempotency C(xx)≈C(x)"_.

**[read]** The 32 KB figure is right (_"a strong discontinuity, with a jump to 0.9 at 32 Kbytes"_),
but the paper's own summary table is sharper and worse than the catalogue's one-liner:

| compressor | options | acceptable region | bad region |
| ---------- | ------- | ----------------- | ---------- |
| ppmz       | none    | (0, ∞)            | none       |
| bzip2      | --best  | (0, 450] KB       | (450, ∞)   |
| bzip2      | --fast  | (0, 50] KB        | (50, ∞)    |
| gzip       | --best  | (0, 32] KB        | (32, ∞)    |
| gzip       | --fast  | (0, 32] KB        | (32, ∞)    |

Two things the catalogue hid. First, bzip2's usable region is **half its 900 KB block size** at
`--best` and one eighteenth of it at `--fast` — the failure point is not the window size, so you
cannot predict it from the compressor's documented parameter. Second, the distance is skewed well
_inside_ the usable region: _"NCD(x, x) is between 0.2 and 0.3 in the region where bzip2 can be used
properly"_, where idempotency demands 0. The only clean compressor they test is PPMZ, _"which does
not set any window or block limit, but is much slower"_. The zstd-long-mode recommendation is the
cataloguer's inference, not the paper's; zstd still has a window.

### 1.9 §1, Hand 2006

Catalogue: _"compare against a 2-feature baseline; most of the signal is there"_.

**[read]** The paper's baseline is **linear discriminant analysis on all features**, not two
features. Table 1 reports, over ten randomly selected datasets, the proportion `(m0 − mL)/(m0 − mT)`
of the achievable improvement over the majority-class rule that plain LDA captures: _"The lowest
percentage is 85% and in most cases over 90%."_

And the catalogue dropped the caveat Hand himself prints immediately after, which is the one that
applies to us: _"when the error rates of both the best method and the linear method are small, the
large proportion in achievable accuracy which can be obtained by the linear method corresponds to
the error rate of the linear method being a large multiple of that of the best method"_. **[inferred]**
If our pairing is already at 95%, "90% of the achievable gain" can still mean several times the
residual error, which is exactly the regime the pairing work lives in.

### 1.10 §3, Fellegi & Sunter itself — authorship and venue

**[read]** Minor, but worth fixing since the catalogue claims link verification. The IRS URL is a
1985 IRS/SOI reprint of the 1969 JASA paper, with the reprint line on p. 1: _"Reprinted with
permission from the Journal of the American Statistical Association… December 1969, Vol 64, No 328,
pp 1183–1210."_ The page numbers in the file are the reprint's (51–68), not JASA's, so any citation
of "FS p. 1194" from Winkler will not land where you expect. Attribution is otherwise correct:
Fellegi and Sunter, Dominion Bureau of Statistics.

### 1.11 §5, Niculescu-Mizil & Caruana — right claim, missing half

Catalogue: _"the small-data rule: Platt below ~1000 labels, isotonic above"_.

**[read]** Accurate, and well sourced: _"When the calibration set is small (less than about 200–1000
cases), Platt Scaling outperforms Isotonic Regression with all nine learning methods"_ and _"When
there are 1000 or more points in the calibration set, Isotonic Regression always yields performance
as good as, or better than, Platt Scaling."_

What the catalogue dropped is the sentence that decides whether we calibrate at all: _"For learning
methods that make well calibrated predictions such as neural nets, bagged trees, and logistic
regression, neither Platt Scaling nor Isotonic Regression yields much improvement in performance even
when the calibration set is very large. With these methods calibration is not beneficial, and
actually hurts performance when the calibration sets are small."_ **[inferred]** A correctly fitted
log-likelihood-ratio score is in that family — it is already a probability model, not a margin. If we
fix the score (see §2) and then Platt-scale it on 10 pages, the paper predicts we make it worse.

---

## 2. The four questions

### 2.1 What should the thresholds actually be?

**[read]** Fellegi & Sunter's rule is stated at Corollary 1 (their eq. 19): order the comparison
space by `m(γ)/u(γ)` descending, then

- link if `m(γ)/u(γ) ≥ T_μ`
- possible link if `T_λ < m(γ)/u(γ) < T_μ`
- non-link if `m(γ)/u(γ) ≤ T_λ`

**[read]** There is no closed form from error rates to thresholds. Corollary 2 runs the other way:
_"Let `T_μ` and `T_λ` be any two positive numbers such that `T_μ > T_λ`. Then there exists an
admissible pair of error levels (μ, λ) corresponding to `T_μ` and `T_λ`"_, given by `μ = Σ_{γ∈Γμ} u(γ)`
and `λ = Σ_{γ∈Γλ} m(γ)` where `Γμ = {γ : T_μ ≤ m(γ)/u(γ)}` and `Γλ = {γ : m(γ)/u(γ) ≤ T_λ}`. You
choose thresholds, you read off the error rates, and you iterate. The catalogue's "solve for μ, λ
given target α and β" implies an inversion that the paper does not provide.

**[read]** FS also do not expect you to enumerate the comparison space. Their §3.7 "Calculation of
threshold values" is a Monte Carlo procedure: _"Since the number of total configurations will, in
most practical situations, be too large for their complete listing and ordering to be feasible we
have resorted to sampling the configurations in order to estimate `T_μ` and `T_λ`. Since we are
primarily interested in the two ends of an ordered list of total configurations we sample with
relatively high probabilities for configurations which have very high or very low weights."_ The
estimator is importance-weighted (their eqs. 50–53): sample configurations per component with
probability `z_j^k` roughly proportional to `|w_j^k|`, combine into total configurations, sort by
`w = w_1 + … + w_K`, and accumulate `λ_h = Σ_{h'≥h} m(γ_h')/π(γ_h')`, `μ_h = Σ_{h'≤h} u(γ_h')/π(γ_h')`.
Then _"the threshold values T(λ_h') and T(μ_h') are simply the weights w(γ_h') and w(γ_h')"_ — you
walk the sorted sampled list until the accumulated estimated error reaches your target, and the
weight at that point is your threshold.

**[read]** One detail the abstracts always drop: the exactly-optimal rule is randomised. In their
eq. (15), at the two boundary configurations `i = n` and `i = n'` the rule is `(P_μ, 1 − P_μ, 0)` and
`(0, 1 − P_λ, P_λ)` — _"When i = n or i = n' then a random decision is required to achieve the error
levels μ and λ exactly."_ The deterministic Corollary-1 form is a simplification, and the paper's own
footnote says eq. (19) and eq. (18) _"are exactly equivalent only if `m_n/u_n < m_{n+1}/u_{n+1}` and
`m_{n'−1}/u_{n'−1} < m_{n'}/u_{n'}`"_ — i.e. no ties in the likelihood ratio at the boundary.

**[inferred]** Concretely for us: we already draw a 4000-sample null (`noise.ts drawPairs`) and
already compute a mean agreement over candidate sets. That is most of FS §3.7 — the null draw _is_
`u`, the candidate best-match draw _is_ a crude `m`. What is missing is sorting the sampled pairs by
total weight and accumulating the two tails. Two thresholds come out of that for free, in the same
units as `Score.total`, and they replace both `measured.ts`'s refusal price and the solver's implicit
accept-everything behaviour. Our scale is small enough (hundreds of nodes, 4000 draws) that we could
skip the importance weighting and sample uniformly; FS needed it because they were working on 1960s
hardware with `10^10` pairs.

**[inferred]** The one thing to decide before any of this helps: what do μ and λ _mean_ for a design
tool. FS stipulate them from the cost of clerical review. Our analogue is "how often may a shown
pairing be wrong" (μ) and "how often may we refuse to pair a node that does have a counterpart" (λ).
Nothing in the literature sets those; they are a product decision, and the catalogue's framing
("thresholds come from target FP/FN rates, not taste") quietly relocated the taste rather than
removing it.

### 2.2 Estimating the m-probability without labelled data

**[read]** Winkler 2000 is the recipe and it is short. Fit a two-component mixture over binary
agreement vectors by EM. E-step (his eq. 2.6):

```
P(M∧Q | τj) = p̂·Π mᵢ^τⱼᵢ (1−mᵢ)^(1−τⱼᵢ)
              ─────────────────────────────────────────────────────────────
              p̂·Π mᵢ^τⱼᵢ (1−mᵢ)^(1−τⱼᵢ) + (1−p̂)·Π uᵢ^τⱼᵢ (1−uᵢ)^(1−τⱼᵢ)
```

M-step (his eq. 2.7): `m̂ᵢ = Σⱼ P(M∧Q|τⱼ)·τⱼᵢ / Σⱼ P(M∧Q|τⱼ)`, `ûᵢ` likewise with `P(U∧Q|τⱼ)`, and
`p̂ = Σⱼ P(M∧Q|τⱼ) / N`. _"The matrix of second partial derivatives can be shown to be
negative-definite."_ The catalogue's "~40 lines" is fair.

The caveats are all in the papers and none of them made the catalogue.

**[read]** _It need not find M and U._ Winkler 2006 §3.5: _"Although this is a method of unsupervised
learning… that will not generally find two classes C1 and C2 that correspond to M and U, Winkler
(1989a) demonstrated that a properly applied EM algorithm provides suitable estimates of optimal
parameters in a number of situations."_ EM finds two components; calling the bigger-weight one "match"
is an assumption the algorithm does not justify.

**[read]** _The 5% rule._ Winkler 2006, same section: _"Because the EM algorithm is an unsupervised
learning method for latent classes, the proportion of matched pairs in the set of pairs to which the
EM is applied should be above 5%."_ And the pair set matters: _"The best situations are when the
observed proportion of matches P(γ) are computed over suitably chosen sets of pairs that includes the
matches, clerical pairs and upper portion of the nonmatches."_

**[read]** _Local maxima are real._ Winkler 2000 §3.1, on Wu (1983): limiting values _"are stationary
points that can either be saddle points or local maxima"_, so _"several starting points for the EM
Algorithm should be used. The estimated parameters associated with the largest local maximum are the
ones that are used."_

**[read]** _A handful of labels is worth a lot, and the papers say why._ Winkler 2006: _"Winkler
(2002) suggested the use of very small amounts of training data that are obtained from a sample of
pairs representing the clerical review region… This small amount of training data is needed because
the amount of typographical error in fields varies across different pairs of files. The amount of
typographical error cannot be predicted with unlabeled data and significantly affects optimal
estimates of matching parameters."_ Less than 0.5% labelled, drawn **from the ambiguous band**, not
at random.

**[read]** _The 5% rule is contested, with a named precondition._ Dasylva et al. 2019 §5, first
simulation scenario: _"among record linkage practitioners it was believed that unsurmountable
convergence issues would arise with the related E-M algorithm if this condition were not satisfied.
The results from the first scenario clearly demonstrate the need to nuance this opinion, since the
mixing proportion is 1/32,000 and smaller than 5% by three orders of magnitude."_ The precondition is
in the same sentence: _"provided it is a known parameter and conditional independence applies."_ So:
if you can fix `p` from outside the data and the terms really are conditionally independent, EM works
far below 5%. We can do the first (see 3.2); we cannot honestly claim the second.

**[read]** _Error-rate estimation without labels mostly doesn't work._ Winkler 2006 on Belin & Rubin
1995: _"Winkler (1999a) observed, however, that the Belin-Rubin methods only worked well in a narrow
range of situations where the curves associated with matches M and nonmatches U were well-separated
and had several other desirable properties."_ This matters because it is the step _after_ fitting m
and u — it is how you'd turn fitted parameters into the FS error rates — and it is the step the
literature says is fragile.

**[inferred]** The practical reading for us. Run EM on the **candidate pairs**, not all pairs: our
candidacy sets are small per node, so the match proportion among candidate pairs is roughly 1/k for
k candidates — comfortably above 5% for any sane k, and exactly the "matches, clerical pairs and upper
portion of nonmatches" set Winkler asks for. Our terms are not binary, so we must either binarise
each term at a cutoff (FS's original comparison space) or use fastLink's multi-level form with `L_k`
levels per term, which also gives us the missing level for free. The `levels` strategy in `text.ts`
already binarises text, so the shape is half built.

### 2.3 Is Wald's SPRT the right frame?

**[read]** The catalogue missed it, and so does the corpus. There is no Wald SPRT paper among the 828
downloaded PDFs. Corpus-wide greps for `sequential probability ratio` and `SPRT` return nothing; the
seven files matching `Wald` match it as a surname in references (Angelopoulos & Bates cite three
unrelated Wald papers, and one hit is the string "Waldo" in a VLDB title). So I have not read Wald and
everything in this subsection is **[inferred]** from what FS and Winkler do say, plus the code.

**[inferred] No — SPRT is the wrong frame, and FS already is the right one.** The SPRT applies when
the sample size is a random stopping time: you keep drawing observations and stop the first time the
cumulative log-likelihood ratio crosses `log A` or `log B`, with Wald's approximations
`A ≈ (1−β)/α` and `B ≈ β/(1−α)`. The whole apparatus exists to control error rates _despite_ optional
stopping.

Our six terms are not a sequence and we do not stop early. Every candidate pair gets all six terms
evaluated, the number of terms is fixed and known before any data is seen, and the sum is a
fixed-dimension statistic. **[read]** That is precisely the setting FS's theorem covers: _"The linkage
rule L is equivalent to the likelihood ratio test and the theorem above asserts this to be the
uniformly most powerful test for either hypothesis."_ Neyman–Pearson at fixed sample size is optimal
here; SPRT would buy expected-sample-size savings we have no use for, at the price of looser
threshold approximations.

**[inferred]** The superficial resemblance that invites the mistake is that both are _cumulative_ log
likelihood ratios with _two_ thresholds and a middle region. But FS's middle region is "defer this
pair to a human", not "take another observation", and his thresholds are exact (Corollary 2) rather
than Wald's approximations. Adopting SPRT's `A = (1−β)/α` as our thresholds would be importing a
bound that is only valid under a stopping rule we do not have.

**[inferred]** There is one place where a genuinely sequential frame _would_ apply and it is not the
scoring: the iterative settle loop in `settle.ts`, where each pass claims more pairs and changes the
evidence available to later passes. If we ever wanted to stop that loop on a statistical criterion
rather than a fixed budget, anytime-valid testing is the right literature — and the corpus has a
pointer to the modern version of it, in Grünwald & Roos's §3.3 on RIPr universal distributions, which
_"lead to improved error bounds and optional stopping behaviour in hypothesis testing"_. That is a
different question from the one the catalogue was asked and I would not chase it now.

### 2.4 `readLogRatio`'s `max(0, …)` and the discarded disagreement

Short answer: the theory says it matters, it is quantifiable, and the `max(0, …)` is the _smaller_ of
the two problems in that function.

**[read]** Fellegi & Sunter are explicit that the weight has three cases, and that disagreement is
negative, p. 61: _"It is clear from (29–34) that an agreement on name will produce a positive weight
and in fact the rarer the name, the larger the weight; a disagreement on name will produce a negative
weight which decreases with the errors e_A, e_B, e_T; if the name is missing on either record, the
weight will be zero. These results seem intuitively appealing."_

**[read]** Winkler 2000 writes the full score out. From his (2.5), with `τᵢ ∈ {0,1}` per term:

```
W(τ) = Σᵢ [ τᵢ·log(mᵢ/uᵢ) + (1−τᵢ)·log((1−mᵢ)/(1−uᵢ)) ]
```

Two terms per feature. We implement one.

**[inferred]** What we compute instead, in `weights.ts:146`, is a per-term scalar
`wₜ = max(0, log(agreementₜ/chanceₜ))` multiplied by a graded `rawₜ ∈ [0,1]`, summed in `scorer.ts`.
So a full agreement scores `wₜ`, a full disagreement scores `0`. The disagreement branch is absent
from the functional form, not merely clamped — removing the `max(0, …)` would not restore it.

**[inferred] How much it costs, exactly.** Write `Aₜ = log(mₜ/uₜ)` and `Dₜ = log((1−mₜ)/(1−uₜ)) ≤ 0`.
The full FS score is

```
Σₜ [τₜ·Aₜ + (1−τₜ)·Dₜ]  =  (Σₜ Dₜ)  +  Σₜ τₜ·(Aₜ − Dₜ)
```

`Σₜ Dₜ` is a constant across all pairs. So the full score is, up to that constant, a weighted sum of
agreements with weights `(Aₜ − Dₜ)`. Ours uses weights `Aₜ`. Three consequences:

1. **The ranking of candidates for one node is distorted, not merely shifted.** The constant cancels
   in an argmax, but `Aₜ` and `(Aₜ − Dₜ)` are not proportional across terms, so the six terms are
   mis-weighted relative to one another. The distortion factor per term is `Aₜ/(Aₜ − Dₜ)`.
2. **The accept/refuse boundary is shifted by a constant we never account for.** `measured.ts`'s
   refusal price is derived from the same broken score, so the constant partly cancels — but only
   partly, because the refusal price averages over a _different_ pair population than the candidate
   score.
3. **The loss is worst for terms with high chance agreement.** Two worked cases:
   - `m = 0.9, u = 0.1`: `A = log 9 = 2.197`, `D = log(0.1/0.9) = −2.197`, `A − D = 4.394`. We keep
     **50%** of the term's discriminating power.
   - `m = 0.9, u = 0.5`: `A = log 1.8 = 0.588`, `D = log(0.1/0.5) = −1.609`, `A − D = 2.197`. We keep
     **27%**.

   The information in a term that agrees often by chance lives almost entirely in its _disagreements_.
   Of our six terms, `family` and `mark` are the obvious high-`u` ones — both are low-cardinality
   booleans/enums — and they are the two we discount hardest.

**[inferred] A second, structural copy of the same bug.** `weights.ts:57`:
`mark: left.marked && right.marked ? AGREES : 0`. "Both unmarked" is an agreement and it scores the
same as a mismatch. Since most nodes are unmarked, the common case for that term is an agreement
recorded as a non-event. This is not the clamp; it is the term definition, and it would survive any
fix to `readLogRatio`.

**[inferred] What the `max(0, …)` itself costs.** It fires when `agreementₜ < chanceₜ`, i.e. the term
is _anti_-correlated with matching on this run. FS's theory says such a term should carry a negative
weight. Clamping to zero makes a mis-specified or inverted term free rather than penalised, which
means a broken term is silent rather than loud. That is a diagnostics loss more than a scoring loss —
but given this is a per-run fit, a term going negative is exactly the signal you want surfaced.

**[read] `text.ts` already computes the right thing and throws it away.** `readLevels` computes
`onAgreement = readRatio(agreeGivenMatch, agreeByChance)` and
`onDisagreement = readRatio(1 − agreeGivenMatch, 1 − agreeByChance)` — that is `Aₜ` and `Dₜ` for the
text term, exactly as Winkler (2.5) specifies. It derives `missing = −onDisagreement/span`, puts all
three in `measured` for logging, and then returns a `text()` function that emits `AGREES` or
`NOTHING`. The two-branch weight is computed, logged, and discarded at the point of use.

**[inferred]** `missingLevel` is the giveaway: `−D/(A−D)` is where zero sits on the `[D, A]` scale
after rescaling to `[0,1]`. Somebody worked out that a missing value should score strictly between
disagreement and agreement — which is FS's three-case rule and fastLink's MAR handling — and then the
score form had nowhere to put it. The fix for the text term is one line: return the three-level value
`τ·A + (1−τ)·D` (and `0` for missing) instead of `τ`, and set that term's fitted weight to 1.

---

## 3. What applies to us, ranked

Ranked by (value if it works) × (probability our data supplies the input).

### 3.1 Dasylva et al. 2019 — match probability from neighbourhood counts. **[read], highest**

What it needs: for each left-side node, the number of right-side candidates in its neighbourhood.
Nothing else. No labels, no agreement patterns, no conditional-independence assumption.

**[read]** The model: for a record `i` with neighbourhood `B_N(v_i)`, the neighbour count splits as
`n_i = n_i|M + n_i|U` with `n_i|M ~ Bernoulli(p_g)` (is the true counterpart among the candidates?)
and `n_i|U ~ Poisson(λ_g)` (how many false ones?), mixed over `G` latent classes (their eqs. 14–16).
Their Theorem 1 proves this mixture **is identified** — `G_0`, `α_(g)`, `p_(g)`, `λ_(g)` are uniquely
determined by the limiting distribution of `n_i` — which is the property the log-linear agreement
mixture is not known to have. From the fitted mixture you get the linkage weight directly, their
eq. (11): `w = log((N−1)·E[p]/E[λ])`, and the conditional match probability, eq. (12):
`P(M | v'_j ∈ B_N(v_i)) = (1 + E[λ]/E[p])^(-1)`.

**[inferred]** Our `candidacy.of(ref)` is literally `B_N(v)`, and the per-node candidate count is
literally `n_i`. We already compute it, we throw it away, and it is the one quantity in this whole
literature that we can measure without labels, without binarising anything and without assuming the
six terms are independent. It gives a per-node prior ("is this Figma node pairable at all?") which is
exactly what `measured.ts`'s refusal price is trying to approximate by averaging scores against
random partners.

**[read]** Three honest caveats. Their estimator is for the _asymptotic_ regime: the sample size is
`m_N = O(N^{2/5})` asymptotically independent neighbour counts, and our `N` is a few hundred nodes,
not 32,000. Choosing `G` needs a parametric bootstrap LRT (their §4.5) because _"the related statistic
does not have the usual chi-squared distribution, because the null hypothesis places the parameter on
the boundary of its space"_. And in their own first simulation, where conditional independence holds,
_"the achieved performance is better with the estimator that is based on the conditional independence
assumption as seen from the smaller relative bias, and from the standard error and mean squared error
that are smaller by one or two orders of magnitude"_ — the classical EM wins when its assumption
holds. The neighbour model only pays off in their scenario 2, where CI is violated and the CI-based
estimator of `E[λ]` carries _"a large relative bias of −27.9%"_.

**[inferred]** Which is still an argument for us: our six terms are plainly not conditionally
independent (geometry and extent both read the box; text and label both read strings).

### 3.2 Fixing the score form to Winkler (2.5). **[read], highest value, lowest cost**

What it needs: a binary or few-level agreement per term, and a `chance` estimate per level. We have
the first for `family`, `mark` and `text` (levels strategy) today, and `drawPairs` already gives the
second.

This is §2.4 above. It is the smallest diff with the largest effect and it is not a new algorithm —
it is finishing the one we started. The `measured` map in `readLevels` shows the numbers are already
in hand.

**[inferred]** It also makes `p̂` available for free as a by-product, which is what Dasylva's "provided
it is a known parameter" clause needs if we want EM below the 5% rule.

### 3.3 Fellegi–Sunter §3.7 thresholds by sampling. **[read], high**

What it needs: a sampled null (`drawPairs`, have it), a sampled match-side population (candidate best
pairs, have it), and a target μ and λ (product decision, do not have it).

Per §2.1. The machinery is a sort and two running sums over a sample we already draw. The blocker is
not technical, it is that nobody has said what error rates a design tool should stipulate.

**[inferred]** Pairs naturally with 3.2: the thresholds are only meaningful once the score is a real
log-likelihood ratio, because FS's `T_μ` and `T_λ` are thresholds _on `m(γ)/u(γ)`_. Thresholding our
current truncated score against FS-derived cutoffs would be numerology.

### 3.4 Sadinle 2017 — bipartite Bayes decisions with a rejection option. **[read], high value, needs work**

What it needs: a posterior over one-to-one matchings, which means Gibbs sampling. We have the
assignment solve but not the posterior.

**[read]** The payoff is that the "ambiguous" verdict falls out of a loss function instead of a
threshold. His loss (eqs. 9–10) has four costs: `λ_R` for refusing to decide, `λ_10` for a false
non-match, `λ_01` for a false match against nothing, `λ_11'` for matching to the _wrong_ partner. The
last one is the interesting one and he says why: _"the error of matching j with a record i when it
actually matches another i' ≠ i implies that record i' will not be matched correctly either, and
therefore it is reasonable to take `λ_11'` to be much larger than the other losses."_ In a bipartite
problem a wrong link costs twice. Our solver does not know that.

**[read]** Theorem 3, under `λ_11' ≥ λ_01 ≥ 2λ_R > 0` and `λ_10 ≥ 2λ_R`, gives a closed-form
three-way rule — link if `P(Z_j = i | γ) > 1 − λ_R/λ_01 + ((λ_11' − λ_01)/λ_01)·P(Z_j ∉ {i, n_1+j} | γ)`,
no-match if `P(Z_j = n_1+j | γ) > 1 − λ_R/λ_10`, reject otherwise — and he notes _"λ_R/λ_01 works as a
control over the probability of a false match"_, with _"only small values of λ_R/λ_10 ... sensible"_.
In his own experiment he fixes `λ_R = 0.1`.

**[read]** And his Figure-2 argument is a direct description of a failure mode we have:
_"if each of these matches is equally likely we necessarily have that P(Z_j = i|γ) < 1/2… the optimal
decision under the entrywise zero-one loss is to not match j with any record. On the other hand, in
the case of the bipartite matching MLE, if the three weights are equal and positive then this estimate
will arbitrarily match j with one of i, i', or i''."_ **[inferred]** `linearSumAssignment` in
`solver.ts:172` is that MLE. Three identical DOM candidates get an arbitrary tie-break today, and the
user sees a confident wrong answer.

**[read]** Also worth stealing even without the Gibbs sampler: his general Bayes estimate is _"a linear
sum assignment problem with a (n_1 + 2n_2) × n_2 matrix"_ where `n_1` rows are real candidates, the
next `n_2` rows are "no match" and the last `n_2` rows are "reject". **[inferred]** That is a padding
of the cost matrix we could do in `buildMatrix` today, turning the refusal price into a proper
no-match column and adding a third, parallel reject column — which is structurally what `measured.ts`
is reaching for.

### 3.5 fastLink's missing level. **[read], medium, cheap**

What it needs: a third comparison level per term, distinct from agree and disagree.

Per 1.2 and §2.4. Figma nodes routinely lack a counterpart feature; today `text` returns `NOTHING`
for "neither said anything", which is the same value as "both said different things". FS's rule is
that missing scores exactly zero and disagreement scores negative. `readLevels` already computes the
right constant (`missingLevel`); it has nowhere to send it.

### 3.6 Frequency-based weights. **[read], medium**

**[read]** FS §3.3.1 derives them and the intuition is the quoted p. 61 line: _"the rarer the name,
the larger the weight"_. Winkler 2000 §2.2.4 gives the EM-compatible version under his assumptions A1
and A2, solving his eqs. (2.9)–(2.10) for the per-value conditional probabilities from directly
countable file frequencies.

**[inferred]** `readFrequency` in `text.ts` is already a hand-rolled version of this, and it is the
one strategy in the file that is shaped like the literature. Winkler's A2 — _"There exists a comparison
k' such that the specific realizations of τ̂_k are pairwise independent of agreement/disagreement in
the k'th comparison"_ — is the assumption to check before trusting it; it is weaker than FS's but it
is not free.

### 3.7 Conformal prediction. **[read], low — we cannot afford it yet**

Per 1.5. At 10 labelled pages the split-conformal quantile is undefined for any α below 0.09, and
even where defined the coverage is a wide Beta draw. **[inferred]** Cross-conformal (Vovk) and
jackknife+ (Barber et al.) recover some of the loss by not spending a split, but they do not change
the arithmetic that coverage slack scales as `n^{-1/2}` — Angelopoulos & Bates' Table 1 needs n = 102
for ε = 0.05. If we ever log which candidate a user accepts in the UI (which §8's Joachims 2005 row
suggests), that number becomes reachable; until then this is a method for later.

Sadinle, Lei & Wasserman is the better pick from §6 **[read]**: their Theorem 1 is a single
threshold `t_α` on the posterior, `H*_α(x) = {y : p(y|x) ≥ t_α}`, proved optimal by a direct
Neyman–Pearson argument (their Lemma 2). **[read]** But it needs the true posterior and it has a
documented wart: _"A potentially undesirable property of the optimal classifiers… the null region"_,
where the set comes back empty because _"minimizing ambiguity can favor making no prediction"_. Same
input gap as 3.4 — we have scores, not posteriors.

### 3.8 NCD as a free baseline. **[read], low**

Per 1.8. The catalogue sold it as "a zero-tuning baseline scorer: gzip the serialized Figma subtree
and the DOM subtree". **[inferred]** Given the table in 1.8, the serialisation of a page subtree will
blow past gzip's 32 KB acceptable region on any real page, and bzip2 `--fast` fails at 50 KB. If
anyone tries this, the only compressor the paper clears is PPMZ, and the first thing to measure is
`C(xx) − C(x)` on our actual serialisations before trusting a single distance.

### 3.9 Learning the weights. **[read], low at current label volume**

**[read]** Mudgal et al.'s crossover is specific and it is in the appendix, not the abstract: on
structured data _"Magellan outperformed the hybrid DL model when the dataset size is less than 50K.
With more data, the hybrid model starts becoming comparable to Magellan"_. On purely textual data
_"It takes nearly 10K data instances before the hybrid model starts outperforming Magellan"_. The
catalogue's "negative result that protects us from over-engineering at 10 pages" is right in spirit;
the number is 50,000 labelled pairs, not "few".

**[read]** Joachims 2002's Ranking SVM is a reasonable shape — linear, regularised, margin — and he
reports results with _"a couple of hundred training examples"_. **[inferred]** But the thing it learns
is a ranking, and FS gives us a calibrated likelihood ratio with an interpretable zero. Trading the
second for the first to save fitting six numbers that `drawPairs` can already estimate is a bad
trade at our scale.

---

## 4. Things I'd want checked before acting

**[inferred]**, all of them — flagged because they are the places where my reading meets our code and
I could not run anything.

1. The fitted `chance` values for `family` and `mark` on a real run. My claim that those two terms
   lose 70%+ of their power to the truncation depends on their `u` being high. The numbers are
   already logged by `fitTermsWith`; one run settles it.
2. Whether `agreement` in `readAgreement` is a usable stand-in for `m`. It takes `bestRaw` over a
   node's candidates, which is `max`, not an average over _true_ matches. If most nodes have a true
   counterpart in their candidate set, it approximates `m`; if many do not, it is biased upward and
   every fitted weight is too large. Dasylva's `p` is exactly the quantity that would tell us.
3. Whether candidate pairs really clear Winkler's 5% match proportion. Depends on typical
   `candidacy.of()` size, which I did not measure.
4. Whether `measured.ts`'s refusal price and the candidate scores are computed over the same pair
   population. §2.4 point 2 turns on this and I only read the code, I did not trace a run.

## 5. Sources read, with what I read

| Paper                              | File                                       | What I read                                                                                                                                    |
| ---------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Fellegi & Sunter 1969              | `irs-gov-...-1985preprintar28.pdf`         | Theorem + eq. 15, Cor. 1–2 (p. 55–56 images), §3.1–3.4, §3.3.1–3.3.2, p. 61 weight interpretation (image), §3.7 + eqs. 49–53 (p. 67–68 images) |
| Winkler 2000, RR2000/05            | `y-working-papers-2000-adrm-rr2000-05.pdf` | whole paper (12 pp)                                                                                                                            |
| Winkler 2006, RRS2006/02           | `-working-papers-2006-adrm-rrs2006-02.pdf` | §3.5 (EM, 5% rule, Belin–Rubin, semi-supervised); greps elsewhere                                                                              |
| Dasylva et al. 2019                | `1911.01874`                               | §1–§5 incl. Thm 1, eqs. 11–16, 23, §4.5, simulation Tables 1 & 3                                                                               |
| Sadinle 2017                       | `1601.06630`                               | §5 loss functions, eqs. 9–11, Thms 1–3, Cor. 1.1, Fig. 2 discussion                                                                            |
| Enamorado, Fifield & Imai 2019     | `s-harvard-edu-...-linkage.pdf`            | model + MAR, eq. 4, thresholding/FDR/FNR eqs. 5–6 + fn. 8, one-to-one section, runtime                                                         |
| Binette & Steorts 2022             | `2008.04443`                               | §6 intro, §8 evaluation; greps to test the F1 claim                                                                                            |
| Ranbaduge, Christen & Schnell 2021 | `2104.09677`                               | abstract, §1, §3 Definitions 3.1–3.2; grep for FS usage                                                                                        |
| Angelopoulos & Bates 2021          | `2107.07511`                               | §1, §1.1, §3.2 + Table 1, Appendix D quantile                                                                                                  |
| Niculescu-Mizil & Caruana 2005     | `...calibration.icml05.crc.rev3.pdf`       | §2.1–2.2, §4 discussion, §5 learning curves                                                                                                    |
| Cebrián, Alfonseca & Ortega 2005   | `CIS-2005-0005-0004-a001.pdf`              | §1, §5.1 bzip2, §5.2 gzip, §5.3 PPMZ, Fig. 15 table                                                                                            |
| Grünwald & Roos 2019               | `1908.08484`                               | §2.1, §2.2 (eq. 14), §2.3 two-part verdict, §3.3 pointer                                                                                       |
| Mudgal et al. 2018                 | `deepmatcher-sigmod18.pdf`                 | §1, conclusions C2–C3, Appendix B.2 training-size curves, small/large table                                                                    |
| Sadinle, Lei & Wasserman 2019      | `1609.00451`                               | §1, §2.1, Thm 1, Lemma 2, null-region discussion                                                                                               |
| Hand 2006                          | `math/0606441`                             | Table 1 and surrounding argument incl. Sauerbrei caveat                                                                                        |
| Vinh, Epps & Bailey 2010           | `vinh10a.pdf`                              | §1, §3 baseline property, §6 conclusion                                                                                                        |
| Kass & Raftery 1995                | `kass1995.pdf`                             | p. 775 (nonnested), §3.2 interpretation scale — via page images, no text layer                                                                 |
