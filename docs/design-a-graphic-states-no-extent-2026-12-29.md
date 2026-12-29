# A graphic states no extent, measured at both doors

Third attempt at the twelfth acceptance run's one standing instrument defect, I1: `extent` reads
**0** on an `<svg>` and **1.0143** on every one of its `<path>` children, so a design icon keeps its
seat only when it leads its own largest child on geometry by more than a point. Two attempts were
refuted before this one — [#1868](https://github.com/conciv-dev/conciv/pull/1868) (page side
inherits its children's extent, **−7 seats per frame**) and
[#1888](https://github.com/conciv-dev/conciv/pull/1888) (a graphic is one unit on both sides,
**1275 → 1249, net −26**).

This one measures **+54 seats at the REST door and +15 at the MCP door**, with every icon of the
four measured frames seating on the `<svg>` that draws it, and an A‑B‑A that returns the baseline
byte-identical on all 30 frames read back.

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
- `sides.ts`: an `<svg>` and every node under it state no extent.

Nothing was added on the design side. `isGraphicUnit` is not exported and not used here, because the
MCP door's icon is not a graphic unit by that predicate at all — a childless `instance` is
`drawsWhatThisDesignSourceDidNotExpand`, role `surface`. The disagreement is on the page side, where
the extra nodes are, and declining is symmetric: a pair declines when **either** side holds one.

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

with the change, door REST
  svg    total 2.2013  chosen  geometry 0.9950  family 0.7064  structure 0.5000  (extent unstated)
  path0  total 1.5342          geometry 0.8278  family 0.7064  structure 0.0000  (extent unstated)
with the change, door MCP
  svg    total 2.2715  chosen  geometry 1.0662  family 0.7052  structure 0.5000  (extent unstated)
  path0  total 1.9258          geometry 0.8872  family 0.7052  structure 0.3333  (extent unstated)
```

The extent weight does **not** collapse: on the REST frame the one candidate still reading it
(`article`) moves 0.0937 → 0.0897, a 4% change, against the 68% fall the refuted change measured.

## The live corpus, A → B → A

`apps/examples/design-playground` on port 3049, two headless authorised pages at 1440x1000 and
375x900, every section's desktop and mobile frame passed to `external_design_get` in one array with
`repair: true` from the 1440 tab, read back with `external_design_query({from: 'edges'})` filtered to
that call's own revision. The count is **design nodes with a standing seat** (`matched` or
`tentative`), and every frame's full seat set is hashed so identity is checked and not inferred from
a count. 13 routes, 26 frames. The plugin was rebuilt and the engine restarted between phases.

### The REST door, `document: null`

| route           | frame      |        A |        B |       Δ |
| --------------- | ---------- | -------: | -------: | ------: |
| `/features`     | 2570:1747  |       38 |       34 |      −4 |
| `/features`     | 2570:1746  |       36 |       34 |      −2 |
| `/hero`         | 2262:8795  |      120 |      124 |      +4 |
| `/hero`         | 2262:8883  |      109 |      111 |      +2 |
| `/bento`        | 3678:5045  |      156 |      156 |       0 |
| `/bento`        | 3678:5042  |      122 |      122 |       0 |
| `/team`         | 2683:1097  |       70 |       70 |       0 |
| `/team`         | 2683:1096  |       16 |       14 |      −2 |
| `/pricing-02`   | 2547:18355 |       97 |       99 |      +2 |
| `/pricing-02`   | 2547:18354 |      102 |       96 |      −6 |
| `/pricing-01`   | 2547:18348 |       78 |       80 |      +2 |
| `/pricing-01`   | 2547:18347 |       93 |       94 |      +1 |
| `/testimonials` | 2652:2638  |       53 |       80 |     +27 |
| `/testimonials` | 2652:2637  |       52 |       81 |     +29 |
| `/login`        | 3678:6002  |       40 |       41 |      +1 |
| `/login`        | 3678:6001  |       42 |       42 |       0 |
| `/navbar`       | 2683:3451  |       22 |       20 |      −2 |
| `/navbar`       | 2683:3450  |        7 |        6 |      −1 |
| `/footer`       | 2683:5670  |       48 |       52 |      +4 |
| `/footer`       | 2683:5668  |       47 |       51 |      +4 |
| `/contact`      | 3678:5033  |       25 |       27 |      +2 |
| `/contact`      | 3678:5034  |       12 |       13 |      +1 |
| `/faq`          | 2683:2700  |       10 |        9 |      −1 |
| `/faq`          | 2683:2698  |       35 |       31 |      −4 |
| `/services`     | 2683:2123  |       50 |       48 |      −2 |
| `/services`     | 2683:2122  |       49 |       48 |      −1 |
| **total**       |            | **1529** | **1583** | **+54** |

**79 seats won, 25 lost.** The two refuted attempts failed exactly here, at −7 per frame and −26.

`served.designSource` read `the Figma REST API` on eleven routes and `unknown` on the desktop frame
of `/pricing-01` and `/pricing-02`, whose stored read is older than its reader — the same two rows
the previous lane saw, unchanged by this.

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
| `/services` | 2683:2122 |      40 |      46 |      +6 | 2 of 5 → **5 of 5**                  |
| `/features` | 2570:1747 |      32 |      33 |      +1 | 0 of 3 → **3 of 3**                  |
| `/features` | 2570:1746 |      30 |      33 |      +3 | 0 of 3 → **3 of 3**                  |
| **total**   |           | **146** | **161** | **+15** | **6 of 16 → 16 of 16**               |

The baseline rows reproduce I1's own counts exactly: on the desktop frame `2670:12774`
(wand-sparkles) seats on `…#1/tQuUAw/0`, a `<path>`; on the mobile frame `2683:2048` and
`2683:2057` seat on paths and `2683:2054` (image) has no seat at all. With the change all five seat
on `…/tQuUAw`, the `<svg>` itself, on both frames.

**`/features` is worse at the MCP door than the previous lane could see.** Under REST its icons
already seated, which is why that lane measured no gain there; under MCP the baseline seats
**0 of 3** on the mobile frame and 1 of 3 on the desktop one, on a path. That section loses 6 seats
to the door alone (74 at REST against 62 at MCP), and the change recovers them.

The icons still seat on their `<svg>` at the REST door after the change — checked on `/services`,
both frames, all five icons each. The 3 seats `/services` loses at the REST door are elsewhere in
the frame and not its icons.

### The A‑B‑A control

A → B → A on the same pages, the same doors and the same tabs, with the plugin rebuilt and the engine
restarted between phases. After two intervening rebuilds and about 75 intervening revisions, **the
baseline returns to a byte-identical seat set on all 26 frames at the REST door and all 4 at the MCP
door: 0 lost, 0 won** — identical counts and identical seat-set hashes, frame for frame. The +54 and
the +15 are the change's and not the stabiliser's.

The MCP-door baseline was additionally read twice before phase B, in two independent calls, and
answered byte-identical hashes both times.

## The guard clause, narrowed and not deleted

[#1868](https://github.com/conciv-dev/conciv/pull/1868)'s clause — _a path reaches the mapping only
as a part carried under the seat its own svg took_ — **turns red under this change**, measured on its
own fixture: once the `<svg>` is free, the design's own `ink` vector takes `path0` by vote, as an
`equivalent`. The brief authorised narrowing it to what it actually guards if both halves hold at
both doors. They do, measured above:

- the icon seats on the `<svg>` — both doors, and live on all 16 icons of four frames;
- no `<path>` of that `<svg>` outscores it — both doors (2.2715 > 1.9258 > 1.6269 at the MCP door,
  2.2013 > 1.5342 > 1.2551 at the REST one).

A third step was added stating the reading behind them: no ballot over the svg subtree carries an
`extent` term at all.

The store-wide census that shows the clause is not an invariant — 2,803 `equivalent` seats on a node
under an `<svg>` over 550 revisions, 1,965 where the design node's own parent holds that `<svg>`, 182
inside `/team` — **is inherited from the previous lane's record and was not re-measured here.** What
was measured here is that the clause turns red under this change, which is enough to retire it as
written.

## What this does not close

- **A design node's own extent is still door-dependent against a page node that is not a graphic.**
  The REST door's icon reads 1 and the MCP door's reads 0, and against a `<div>` holding one child
  that is 1-vs-1 (agrees) on one door and 0-vs-1 (disagrees) on the other. The contest that decides
  an icon's seat is against the `<svg>`, where both now decline, so this costs no seat that was
  measured — but it is a residue of the same cause and the design side is where it would be closed.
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
