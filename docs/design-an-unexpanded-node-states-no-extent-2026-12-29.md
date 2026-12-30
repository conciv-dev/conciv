# An unexpanded node states no extent, measured at both doors

Third attempt at the twelfth acceptance run's one standing instrument defect, I1: `extent` reads
**0** on an `<svg>` and **1.0143** on every one of its `<path>` children, so a design icon keeps its
seat only when it leads its own largest child on geometry by more than a point. Two attempts were
refuted before this one — [#1868](https://github.com/conciv-dev/conciv/pull/1868) (page side
inherits its children's extent, **−7 seats per frame**) and
[#1888](https://github.com/conciv-dev/conciv/pull/1888) (a graphic is one unit on both sides,
**1275 → 1249, net −26**).

This one measures **+15 seats at the MCP door and not one seat moved at the REST door**, with every
icon of the four measured frames seating on the `<svg>` that draws it, and an A‑B‑A that returns the
baseline byte-identical on all 30 frames read back.

Two things the brief for this lane got wrong are recorded first, because both were established by
measurement rather than by argument.

## Route A is refuted, and the brief had it backwards

The brief offered two routes and asked which was true to the code. Route A was: "make the REST
door's tree expand to the same node set the MCP door produces, and `extent` needs no special case at
all."

**The MCP door's node set is the broken one.** Measured by running the product's own `runPairing`
from source under plain `node`, on the fixture
`test/unit/an-icon-seats-on-the-svg.unit.test.ts` committed, at both doors, on `origin/main`:

| the design states                  | door      | what happens to the icon                                                   |
| ---------------------------------- | --------- | -------------------------------------------------------------------------- |
| an `instance` holding one `vector` | REST API  | `icon → svg` **by vote**, extent 0.1874 on the `<svg>`                     |
| one childless 32x32 `instance`     | Figma MCP | `icon → path0` at margin **0.1195**, refused `crowded`, **no seat at all** |

Under the REST door the design spends two nodes on the icon, so it reads 1 against the `<svg>`'s 3
(0.333, which the extent term turns into +0.1874) and 1 against a childless path (0.000). The
`<svg>` wins. Under the MCP door the design spends one, so it reads 0 against 3 — **total
disagreement with the element that draws it** — and 0 against 0, which
`readExtentAgreement`'s `widest === 0 ? AGREES` turns into **full agreement with every one of its
own paths**.

So collapsing the REST door onto the MCP door's node set spreads the defect to both doors instead of
closing it. Route A is refuted on the fixture it was proposed for, and no code was written for it.

The brief's second correction is in the guard clause, below.

## The gate refuted the first shape of this fix, and the numbers below are the second

The first shape of this fix marked **every node under an `<svg>`** unstated. It measured +54 at the
REST door and +15 at the MCP door, and **it was wrong**: the gate came back red with four failures,
and reading them showed all four were the change and not a stale expectation.

`cover.unit.test.ts > pairs a wide row by its icons and names their owners when the page omits the
row` is the one that reads clearest. Its design spends a `frame` holding one `vector` on each icon
and its page spends an `<svg>` holding one `<path>`: **the two sides spend the same number of nodes
on that graphic**, extent was correctly agreeing 1 against 1, and marking the page side unstated
threw a true agreement away. Measured, same fixture, before and after that first shape:

```
baseline   icon0..3 → svg0..3  matched by residue      vector0..3 → shape0..3  matched by residue
           row  orphan `contested` by icon1 and icon2
first fix  icon0..3  orphan `priced-out`               vector0..3  orphan `priced-out`
           row  orphan `priced-out`, contestedBy undefined
```

Eight seats lost on one fixture. The three `pricing-journeys.e2e` failures are the same decision
reaching the fixture page, one of which asserts no departure is reported.

**The count below a graphic is unstated only where the design source declined to say** — a childless
`instance` or `component`, which `inventory.ts` already names
`drawsWhatThisDesignSourceDidNotExpand` and already treats as a unit of its own. Where the design
states the vector under the instance, the design does say how many nodes it spends, and extent still
reads it. The page side needs no rule at all, because a pair declines when either side does.

That is the shape measured from here down. It keeps the whole MCP-door gain (161 either way) and
costs the REST door nothing at all.

## The cause, stated as the code states it

`extent` is `descendants.get(key)` — a count of nodes below a node, a reading of structural size.
**The nodes under an `<svg>` are not structure.** They are the drawing instructions for one graphic,
and each exporter spends a different number of them on the same icon: one node from the Figma MCP,
two from the REST API, three or nine from the page.

The design reader already says exactly this. `isGraphicUnit` calls a node whose children all draw
only vectors one graphic, and `accountedNodes` counts it as one unit and **walks no further**
(`src/model/inventory.ts`). The pairing was the last reader still counting the ink below it.

**Why reporting zero on both sides does not work, and declining does.** `readExtentAgreement(0, 0)`
is `AGREES`. So a graphic that reports zero agrees with every childless node in the frame, not only
with the paths of its own icon — which is why [#1888](https://github.com/conciv-dev/conciv/pull/1888)
measured the term's weight fall from **1.0143 to 0.3241** frame-wide and lost 26 seats. A term reads
its weight as a log-ratio of the mean agreement over the frame against the mean over randomly drawn
pairs, so a reading written in where there is none is counted in **both** means.

An unstated reading is counted in neither. That is the whole of the fix:

- `weights.ts`: a term returns `number | null`, and an unstated reading leaves the chance mean, the
  agreement mean and the score rather than scoring zero.
- `sides.ts`: a node whose design source did not expand it states no extent.

`isGraphicUnit` is not what this reads. The MCP door's icon is not a graphic unit by that predicate
at all — a childless `instance` is `drawsWhatThisDesignSourceDidNotExpand`, role `surface` — and that
is exactly the predicate that holds, because what is unstated is not "this is a graphic" but "this
reader did not say what is inside it". The page side needs no rule, because a pair declines when
**either** side holds an unstated reading.

**The fit of no other term moves.** `drawPairs` returns exactly `SAMPLES` pairs whenever both sides
hold a node, and a left node with no candidate contributed nothing before and contributes nothing
now, so for a term stated on every pair the new per-term denominator **is** the old `SAMPLES` and the
old `counted`. Read off `noise.ts:14-24`, not assumed.

## The fixture, before and after, at both doors

Ballots for the icon, from the solve itself. `extent` is absent from a ballot the term declined.

```
origin/main, door REST (instance + vector)
  svg    total 2.3887  chosen  geometry 0.9950  family 0.7064  structure 0.5000  extent 0.1874
  path0  total 1.5342          geometry 0.8278  family 0.7064  structure 0.0000  extent 0.0000
origin/main, door MCP (one childless instance)
  icon → path0 at margin 0.1195, refused `crowded`, no seat

with the change, door REST — unchanged from origin/main, to the digit, because the design
                              states the vector and extent still reads it
  svg    total 2.3887  chosen  geometry 0.9950  family 0.7064  structure 0.5000  extent 0.1874
  path0  total 1.5342          geometry 0.8278  family 0.7064  structure 0.0000  extent 0.0000
with the change, door MCP
  svg    total 2.2715  chosen  geometry 1.0662  family 0.7052  structure 0.5000  (extent unstated)
  path0  total 1.9258          geometry 0.8872  family 0.7052  structure 0.3333  (extent unstated)
```

The extent weight does **not** collapse. At the REST door nothing moves at all. At the MCP door the
term keeps its weight over the pairs it does read, because an unstated reading leaves the fit instead
of raising chance — which is the whole difference from the refuted change, whose weight fell 1.0143
→ 0.3241 frame-wide.

## The live corpus, A → B → A

`apps/examples/design-playground` on port 3049, two headless authorised pages at 1440x1000 and
375x900, every section's desktop and mobile frame passed to `external_design_get` in one array with
`repair: true` from the 1440 tab, read back with `external_design_query({from: 'edges'})` filtered to
that call's own revision. The count is **design nodes with a standing seat** (`matched` or
`tentative`), and every frame's full seat set is hashed so identity is checked and not inferred from
a count. 13 routes, 26 frames. The plugin was rebuilt and the engine restarted between phases.

### The REST door, `document: null`

**Nothing moved.** All 26 frames answer the baseline's own seat count **and the baseline's own
seat-set hash**, frame for frame: 1529 → 1529, 0 won and 0 lost, with the change built and the engine
restarted. The rule reads a childless `instance`, and the REST reader states the vector under one, so
this door never meets an unstated extent.

| door            | frames |        A |        B |     Δ |
| --------------- | -----: | -------: | -------: | ----: |
| all 13 sections |     26 | **1529** | **1529** | **0** |

Per-frame, identical in A and B: `/features` 38, 36 · `/hero` 120, 109 · `/bento` 156, 122 ·
`/team` 70, 16 · `/pricing-02` 97, 102 · `/pricing-01` 78, 93 · `/testimonials` 53, 52 ·
`/login` 40, 42 · `/navbar` 22, 7 · `/footer` 48, 47 · `/contact` 25, 12 · `/faq` 10, 35 ·
`/services` 50, 49. Every one of those 26 seat-set hashes matches across A and B.

`served.designSource` read `the Figma REST API` on eleven routes and `unknown` on the desktop frame
of `/pricing-01` and `/pricing-02`, whose stored read is older than its reader — the same two rows
the previous lane saw, unchanged by this.

The first shape of this fix moved this door by 79 won against 25 lost, net +54. That is the number
the gate refuted, and it is not this change's.

### The Figma MCP door, measured live

`get_metadata` for each frame, handed back verbatim as `document`. Every program recomputed the four
lengths and refused to make a design call unless all four matched the ones taken off the MCP answer:
`[3278, 3083, 4092, 4004]`. The first two are byte-identical to the lengths the twelfth run
recorded. `served` read
`{designSource: "the Figma MCP the agent holds", read: "fresh", age: 0}` on all four frames of every
call. **This is the first time this effort has measured the MCP door live rather than reasoning
about it**; the previous lane's corpus was REST only and said so.

| route       | frame     |       A |       B |       Δ | icons seated on their `<svg>`, A → B |
| ----------- | --------- | ------: | ------: | ------: | ------------------------------------ |
| `/services` | 2683:2123 |      44 |      49 |      +5 | 4 of 5 → **5 of 5**                  |
| `/services` | 2683:2122 |      40 |      47 |      +7 | 2 of 5 → **5 of 5**                  |
| `/features` | 2570:1747 |      32 |      33 |      +1 | 0 of 3 → **3 of 3**                  |
| `/features` | 2570:1746 |      30 |      32 |      +2 | 0 of 3 → **3 of 3**                  |
| **total**   |           | **146** | **161** | **+15** | **6 of 16 → 16 of 16**               |

The baseline rows reproduce I1's own counts exactly: on the desktop frame `2670:12774`
(wand-sparkles) seats on `…#1/tQuUAw/0`, a `<path>`; on the mobile frame `2683:2048` and
`2683:2057` seat on paths and `2683:2054` (image) has no seat at all. With the change all five seat
on `…/tQuUAw`, the `<svg>` itself, on both frames.

**`/features` is worse at the MCP door than the previous lane could see.** Under REST its icons
already seated, which is why that lane measured no gain there; under MCP the baseline seats
**0 of 3** on the mobile frame and 1 of 3 on the desktop one, on a path. That section loses 6 seats
to the door alone (74 at REST against 62 at MCP), and the change recovers them.

The icons seat on their `<svg>` at the REST door both before and after the change — checked on
`/services`, both frames, all five icons each. That door is where they already seated, and this
change leaves every seat of it exactly where it was.

### The A‑B‑A control

A → B → A on the same pages, the same doors and the same tabs, with the plugin rebuilt and the engine
restarted between phases. **The baseline returns to a byte-identical seat set: the four MCP frames at
44, 40, 32 and 30, hashes 3056334120, 1168646779, 1536908298 and 3504991818 — the same four they
answered before B — and all 26 REST frames unmoved.** The +15 is the change's and not the
stabiliser's.

The MCP-door baseline has now been read four times across three builds and answered byte-identical
hashes every time. The REST door's 26-frame identity, read on the change's own build, is a second
control: it shows the rig and the rebuild are stable where the change is designed not to reach.

## The guard clause, kept — and a claim of mine that measurement withdrew

[#1868](https://github.com/conciv-dev/conciv/pull/1868)'s clause — _a path reaches the mapping only
as a part carried under the seat its own svg took_ — **still holds under this change, at both
doors**, and it is kept rather than narrowed away.

This is a correction to what the first shape of this fix reported. Under that broader rule the clause
did turn red: with the `<svg>` free and the page side declining, the design's own `ink` vector took
`path0` by vote as an `equivalent`. On that basis the clause was replaced by two narrower ones. The
narrowed rule does not free the vector that way, and measurement says so plainly — every path edge,
at both doors:

```
door REST (instance + vector)   icon>path0 contains carried,  icon>path1 contains carried
door MCP  (childless instance)  icon>path0 contains carried,  icon>path1 contains carried
```

No `equivalent` on a path at either door. So the clause was never in conflict with the change that
shipped, and deleting a guard that passes is not something a measurement authorises. It is back in
the file, now asserted at both doors instead of one.

The two narrower properties the brief named are kept beside it, because they are worth stating in
their own right and both were measured to hold at both doors:

- the icon seats on the `<svg>` — both doors, and live on all 16 icons of four frames;
- no `<path>` of that `<svg>` outscores it — both doors (2.2715 > 1.9258 > 1.6269 at the MCP door,
  2.3887 > 1.5342 > 1.2551 at the REST one).

A third step states the reading behind them, per door: no ballot over the svg subtree carries an
`extent` term where the design source left the instance unexpanded, and every such ballot carries one
where it stated the vector.

The store-wide census that shows the clause is **not an invariant** in general — 2,803 `equivalent`
seats on a node under an `<svg>` over 550 revisions, 1,965 where the design node's own parent holds
that `<svg>`, 182 inside `/team` — is inherited from the previous lane's record and was not
re-measured here. It remains the reason a future change in this area should not be held to the clause
as written; it is simply not this change's problem.

## The CTA run says the defect is wider than icons, and it is — the fix already covers that

A thirteenth acceptance run measured this same cause on `/cta`, **on an `<a>` and a `<div>` with no
`<svg>` anywhere in the section**: the design's `Advance Round Buttons` is one `<instance … />` with
no children, the page renders it as `<a>` + text + `<span>` + `<svg>` + two `<path>`s, and the
instance loses its seat to a blurred gradient `<div>`. The record is
`docs/design-the-cta-section-is-built-from-its-design-2026-12-29.md` on
`feat/the-cta-section-is-built-from-its-design`. Its reading is right and it is wider than the title
of the first two commits of this branch suggests: it is not a graphic problem, it is **any design
node the reader left unexpanded**.

**The rule that shipped is already that rule, not a graphic rule.** It fires on
`drawsWhatThisDesignSourceDidNotExpand` — a childless `instance` or `component` — and reads nothing
about graphics, `<svg>`, vectors or ink. That it was found on icons first is an accident of where it
was looked for.

Measured rather than assumed, on the CTA's own shape, with no `<svg>` in either tree: a design
`frame` holding a childless 204x48 `instance`, the gradient and a call; a page `div` holding a
childless decorative `<div>` over the whole banner, a `<p>` and an `<a>` of 203.81x48 with a
`<span>` inside it.

```
origin/main, the instance left unexpanded
  → `button would pair to link at a margin of 0.1775801474924612`, below the 0.2 band,
    refused `crowded`, NO SEAT — the same outcome the CTA run reports
with the change, the instance left unexpanded
  <a>         total 2.1663  chosen  geometry 1.0339  structure 0.5000  family 0.6324  (extent unstated)
  decorative  total 1.1658          geometry 0.0334  structure 0.5000  family 0.6324  (extent unstated)
  → the <a> seats by vote, a clear 1.0005 ahead of the decorative div
control: the instance expanded (what the REST reader states)
  <a>         total 3.5076  chosen  geometry 1.0400  structure 1.0000  family 0.6838  extent 0.7838
  → identical on origin/main and with the change
```

That is a reproduction of the CTA mechanism at unit scale, and the test in this package now runs its
one case over **both** shapes — the icon against its `<svg>` and the button against its `<a>` — at
both doors. On `origin/main` it fails on the first of them.

**What it is not: the CTA page itself.** `/cta` is on another worktree and another session's dev
server, so it was not re-measured live from here. The live corpus on this branch does not reproduce
the CTA case either, and that was checked rather than hoped: `/services` holds the very same
`Advance Round Buttons` component, stated childless by the MCP, and at the MCP door it **already
seats on its button element at the baseline**, because that section has no full-bleed decorative
sibling to steal the seat. So the live evidence here shows the predicate fires on a non-graphic
childless instance; the evidence that it changes the outcome in a section with a thief is unit-scale.

```
/services at the MCP door, the non-graphic childless instances
  baseline       2682:18949 Badge → …/yvRjUw matched ; 2682:13457, 2682:14152 → …/NbnIVQ matched
  with the fix   the same seats, with two carried part rows moving `lost` → `matched`
```

### The sub-case this does NOT cover, measured

The CTA record's second row is a different cause and the fix does not touch it. `2683:1149`
(`Rectangle 1896`, the gradient) reads `extent` **0.9526 against both** a blurred 343x264 rectangle
and a five-line paragraph, so the term "cannot tell them apart at all and only geometry does any
work".

**`rectangle` is not a `FomKind`.** Both readers map a Figma `RECTANGLE` to **`vector`**
(`figma/fom-reader.ts:68`, `figma/mcp-metadata.ts:26`), so that gradient reaches the pairing as a
childless `vector`. A `vector` is a leaf in **every** reader, so its descendant count of 0 is a fact
about the design and not about the reader, and this rule correctly leaves it alone. Measured on the
fixture above with that kind: with the fix, the gradient's winning ballot still carries
`extent 0.667`.

That correction is why the numbers in this section moved. An earlier pass of this record built the
fixture around `kind: 'rectangle'`, a name the model does not have; typecheck caught it. The reading
is unchanged — a childless leaf still reads extent, and the instance still gains its seat — but every
figure above was re-measured with `vector` and the ones quoted before (a 0.1808 margin, 2.1272
against 1.1267, a 3.4729 control) belong to a node shape that cannot occur and should not be cited.

What is wrong there is the other half of `readExtentAgreement`: `widest === 0 ? AGREES` scores
**two leaves of any kind as perfect agreement** — a `vector`, a `text` or an `image` against any
childless element — when "both sides have no children" is near-zero evidence rather than full
evidence. Closing that is a change to what a 0-against-0 reading is worth,
not to who states one, and it is not attempted here. It is the next thing to measure in this area.

The CTA record also names a second, independent defect — a refusal that leaves the `<a>` claimed by
no design node at all — which is about the refusal bookkeeping and not about `extent`. Untouched.

## The skill said `terms.extent` is always there, and it no longer is

Making a term nullable made a documented field untrue of itself, which is the defect family this whole
effort exists to close. `references/rows.md` is the only document that mentions the term, in three
sentences, and they did not all change in the same way.

**One changed meaning** — `rows.md:58`, "`terms.extent` compares descendant counts. The smaller count
divided by the larger gives the agreement, with full agreement for two leaves." A reader following
that sentence looks for a number and, on an unexpanded node's ballot, finds nothing. It now says the
term is absent there, that an absent reading takes no part in the total or in the agreement and
chance the weight is fitted from, and — the part a reader most needs — that **a missing `extent` is
the term declining to compare and is not a zero**, because a zero is a real reading that the two sides
spend very different numbers of nodes. It also states that every other term of a `fom-dom` ballot is
always there, so the absence is one field's and not a general caveat.

**Two only needed the absent case added**, and measurement says their rules are unchanged —
`rows.md:60` ("each ballot agrees with its alternative on every term except `extent`") and
`rows.md:62` ("When each agrees on every term except `extent`, the two parents and the two children
each get one structural vote"). Both compare two ballots **cast by one design node**, and absence is
a property of the design node rather than of the candidate: `readRaw` reads the term unstated when
either side is, and a page node is never unstated, because `wasLeftUnexpanded` answers only for a
node with no `tag`. So the term either sits on both compared ballots or on neither, and the
"every term except" exclusion does the same work it always did.

Measured rather than argued, on a frame holding an unexpanded instance and an expanded one side by
side, over every ballot every node of it cast:

```
banner      7 ballots   extent on 7, absent on 0   UNIFORM
call        7 ballots   extent on 7, absent on 0   UNIFORM
expanded    7 ballots   extent on 7, absent on 0   UNIFORM
leaf        7 ballots   extent on 7, absent on 0   UNIFORM
unexpanded  7 ballots   extent on 0, absent on 7   UNIFORM
nodes with a mixed ballot set: 0
```

and again with four unexpanded instances in one frame, still **0 mixed**. That second run also shows
the only other absence the code admits does not arise in practice: `readWeights` returns the term
unstated if no sampled pair stated it, but a region's own root is a frame rather than an instance, so
some sampled pair always states it. The absence a reader meets is therefore exactly one thing — the
design node was left unexpanded.

**What `skill-values` could not catch, and is not fixed here.** That test asserts field _paths_ in
both directions — every name the prose writes is a real field, every `got.`/`checked.` path exists —
and says nothing about whether a field can be **absent**. An assertion that a documented field which
can be missing says so would have caught this, and would be worth having, but it is a change to the
shape of that test and to what every reference document must state. Not built here, per the
maintainer's instruction; named as its own lane.

## What this does not close

- **Two leaves of any kind still read as perfect agreement.** `readExtentAgreement`'s
  `widest === 0 ? AGREES` is untouched, which is the CTA record's gradient row and is named above as
  the next thing to measure.
- **An expanded graphic is still compared by its node count.** Where the design states the vector
  under the instance, extent reads 1 against the `<svg>`'s 3 and 1 against a childless `<path>`, and
  that reading is a fact about the exporter as much as the unexpanded one is. It is left alone here
  because it is what the REST door's seats currently rest on: the cover fixture's eight residue seats
  are carried by it, and the first shape of this fix measured what removing it costs.
- **Every childless `instance` declines, not only an icon.** A `Badge`, a `Buttons`, an
  `Advance Round Buttons` read as unexpanded too, which is the same fact about the reader and is why
  the rule is written that way rather than around graphics. That is what makes the CTA case fall
  inside it; the MCP-door corpus is the measurement that it gains seats rather than costing them, and
  it is four frames wide.
- **`agreesApartFromExtent` in `settled.ts` still names the term by string.** It is untouched and
  still correct for non-graphic nodes, but it exists because extent was the one term worth ignoring
  in a comparison; with an unstated reading available, that reader may now be expressible without
  naming a term.
- **`/pricing-01` and `/pricing-02` desktop frames still answer `designSource: "unknown"`.** Older
  than their reader, as before, and untouched by this.

## Reproducing the unit-scale measurement

No build needed. `runPairing` imports from source under `node` with a synchronous resolve hook
(`module.registerHooks`, not `--import` alone: Node 26 strips types on a synchronous resolve path
that the async hooks never see) mapping a `.js` specifier to its `.ts` file and a workspace `dist/`
path to its `src/` one, restricted to paths under `packages/` so a third-party `dist` is never
rewritten into someone else's `src`, and resolving symlinks so the type stripper does not refuse a
path under `node_modules`.
