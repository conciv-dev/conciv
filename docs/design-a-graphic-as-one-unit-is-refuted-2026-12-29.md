# A graphic as one unit, measured and refuted

The twelfth acceptance run left one instrument defect standing: `extent` reads **0** on an `<svg>`
and **1.0143** on every one of its `<path>` children (0.9358 on mobile), so a design icon keeps its
seat only when it leads its own largest child on geometry by more than a point. The proposal it
pointed at was to make the graphic **one node on both sides** — collapse a page element whose
descendants are all drawing instructions, for the purpose `extent` is computed over.

That proposal was built and measured. **It loses 26 design-node seats across 24 frames of 12
sections and gains none on the section whose icons motivated it.** The change is not on the branch;
this record is what it measured, so the next lane does not rebuild it.

It is the second refutation in this area, after
[#1868](https://github.com/conciv-dev/conciv/pull/1868), which refuted its own brief the same way.

## The mechanism, measured at unit scale

Measured by running the product's own `runPairing` from source under plain `node`, on the fixture
[#1868](https://github.com/conciv-dev/conciv/pull/1868) committed, at both doors: a design card
holding one icon, one title and one body against a page card holding one `<svg>` of three `<path>`s,
one `<h3>` and one `<p>`.

The two doors differ in the design tree alone, which is the whole of why this is hard:

| door      | the design states                  | `extent` of the icon |
| --------- | ---------------------------------- | -------------------- |
| Figma MCP | one childless 32x32 `instance`     | 0                    |
| REST API  | an `instance` holding one `vector` | 1                    |

`readExtentAgreement` is `min/max`, and `0/0` reads **agrees**. So under the MCP door the icon agrees
with every childless `<path>` and disagrees with the `<svg>` that has three of them. Baseline
ballots for the icon, from the solve itself:

```
door mcp (childless instance), origin/main
  path0   total 2.4692   geometry 0.8758  structure 0.3333  family 0.6847  extent 0.5754
  svg     total 2.2372   geometry 1.0526  structure 0.5000  family 0.6847  extent 0.0000
  -> the <svg> leads on geometry by 0.1768 and loses by 0.2320; the icon is then refused `crowded`
     and ends with no seat at all

door rest (instance + vector), origin/main
  -> icon -> svg by vote; path0 and path1 carried under it; the vector is refused `crowded`
```

With the change (a node that stands for one graphic reports `extent` 0, both sides):

```
door mcp   icon -> svg by vote, extent 0.3241 on the <svg> and on every path, paths carried under it
door rest  icon -> svg by vote, and the design's own vector takes path0 by residue, `equivalent`
```

So the mechanism the eleventh and twelfth runs named is real, and this change does close it: the
icon goes from **orphan** to seated on the `<svg>`, and no path outscores the `<svg>` at either door.

**The side effect that matters is in the same ballots.** The extent term is a fitted log-ratio, and
making every `<svg>`-against-a-childless-node comparison agree raises `chance` for the whole frame:
the term's weight falls from **1.0143 to 0.3241** on every candidate of that frame, not only on the
icon's. That is a frame-wide re-ranking of candidates that have nothing to do with any graphic, and
it is what the corpus measurement below reads.

## The corpus, live, before and after

`apps/examples/design-playground` on port 3047, two headless authorised pages at 1440x1000 and
375x900, every section's desktop and mobile frame passed to `external_design_get` in one array with
`repair: true` and `document: null`, read back with `external_design_query({from: 'edges'})` and
counted per revision. 12 routes, 24 frames. Every phase was run twice and the second pass read, so
every number below is a settled state and not a transient; the two passes of each phase agreed
exactly.

`served.designSource` read `the Figma REST API` on ten routes and `unknown` on `/pricing-01` and
`/pricing-02`, whose stored read is older than its reader. **This is the REST door throughout.** The
MCP door was measured at unit scale only; `/services`, the section the defect was measured on, is not
on this branch, and the six MCP answers `/features` would need were not handed back live.

The count is **design nodes with a standing seat** (`matched` or `tentative`), which is what a seat
is. Counting `matched` rows alone is not comparable across phases: the stabiliser carries a pair the
other phase made as `lost`, and that moves `matched` without moving any seat.

| route           | frame      |  A seats |  B seats |       Δ |
| --------------- | ---------- | -------: | -------: | ------: |
| `/features`     | 2570:1747  |       36 |       36 |       0 |
| `/features`     | 2570:1746  |       35 |       35 |       0 |
| `/hero`         | 2262:8795  |       81 |       81 |       0 |
| `/hero`         | 2262:8883  |       66 |       67 |      +1 |
| `/bento`        | 3678:5045  |      145 |      137 |      −8 |
| `/bento`        | 3678:5042  |      119 |      111 |      −8 |
| `/team`         | 2683:1097  |       66 |       64 |      −2 |
| `/team`         | 2683:1096  |       16 |       16 |       0 |
| `/pricing-02`   | 2547:18355 |       95 |       96 |      +1 |
| `/pricing-02`   | 2547:18354 |       98 |       92 |      −6 |
| `/pricing-01`   | 2547:18348 |       77 |       77 |       0 |
| `/pricing-01`   | 2547:18347 |       83 |       83 |       0 |
| `/testimonials` | 2652:2638  |       51 |       50 |      −1 |
| `/testimonials` | 2652:2637  |       52 |       53 |      +1 |
| `/login`        | 3678:6002  |       35 |       32 |      −3 |
| `/login`        | 3678:6001  |       37 |       37 |       0 |
| `/navbar`       | 2683:3451  |       20 |       20 |       0 |
| `/navbar`       | 2683:3450  |        7 |        6 |      −1 |
| `/footer`       | both       |       81 |       81 |       0 |
| `/contact`      | both       |       36 |       36 |       0 |
| `/faq`          | both       |       39 |       39 |       0 |
| **total**       |            | **1275** | **1249** | **−26** |

32 seats dropped, 6 added. **`/features` gains nothing**: under the REST door its four icons already
seat on their `<svg>`s, because the design states a vector child there and `1` against `3` beats `1`
against `0`. The defect is a Figma-MCP-door effect and the live corpus answers the other door.

A narrower variant — collapse the page side alone, leaving `isGraphicUnit` out of it — was built and
measured on the same corpus for the same reason, and reads the same bottom line: **31 seats dropped,
5 added, net −26.** So the design-side predicate is not what costs the seats; the page side's
`<svg>` is.

### The A-B-A control

A → B → A on the same pages, the same door and the same tabs, with the plugin rebuilt and the engine
restarted between phases. After two intervening builds and 150 intervening revisions, **the baseline
returns to a byte-identical seat set on all 12 frames read back: 0 lost, 0 won.** The −26 is the
change's and not the stabiliser's.

## What this also establishes, and what it conflicts with

[#1868](https://github.com/conciv-dev/conciv/pull/1868)'s guard asserts, over its own fixture, that
`a path reaches the mapping only as a part carried under the seat its own svg took`. The change
turns that assertion red: once the `<svg>` is free, the design's own vector node takes a freed
`<path>` by residue, `equivalent`.

**That assertion is not an invariant of the instrument.** Read over the whole store — 550 revisions
with `fom-dom` edges, 42 862 of them:

| what                                                                                   | edges |
| -------------------------------------------------------------------------------------- | ----: |
| `equivalent` seats on a node **under** an `<svg>`                                      | 2 803 |
| of those, where the design node's **own parent** holds that `<svg>`                    | 1 965 |
| of those, where another design node holds the `<svg>`                                  |   119 |
| of those, where the `<svg>` holds no `equivalent` seat at all (the defect's own shape) |   719 |
| the same pattern inside `/team`, the positive control scored 54 of 54, verdict `done`  |   182 |

So the thing the guard forbids is what the instrument does 1 965 times, inside the run the goal
scores as correct. A future attempt in this area cannot be held to that clause as written, and
narrowing it to what it actually guards — _no path outscores the `<svg>` that draws it, and the icon
seats on the `<svg>`_ — is a maintainer's call, not a lane's. Both of those hold under the change, at
both doors.

## What would have to change

`extent` compares how many nodes each tree spends on the same graphic, and the two doors spend a
different number on the same icon: one node from the Figma MCP, two from the REST API. Nothing on the
page side can make those two numbers agree, because the disagreement is between the two readings of
the design and not between the design and the page. Collapsing the page side makes the MCP door agree
and leaves the REST door one node short; collapsing both sides makes them agree and costs the frame's
whole extent weight.

What would close it without trading seats:

- **the design reader states one unit.** `isGraphicUnit` already says a node whose children all draw
  only vectors is one graphic, and `accountedNodes` already counts it as one unit and walks no
  further. The pairing is the only reader that still counts the vector below it. Making the REST
  door's reading expand to the same node set as the MCP door's — one node per graphic, in the tree the
  pairing is handed — removes the door dependence at its cause, and `extent` then needs no special
  case at all.
- **or an unstated extent.** A term that can read _neither side states this_ would let a graphic
  decline the comparison rather than agree with every childless node, which is what collapses the
  fitted weight. `readRaw` has no such reading today; every term returns a number.

Neither is a pairing change, which is why this lane stopped rather than shipping one.

## Reproducing it

The change measured above, in full:

```diff
--- a/packages/plugins/design-experimental/src/pairing/sides.ts
+++ b/packages/plugins/design-experimental/src/pairing/sides.ts
+const DRAWS_ITS_OWN_INK = 'svg'
+
+const standsForOneGraphic = (node: AnyNode | undefined): boolean => {
+  if (node === undefined) return false
+  if ('kind' in node) return isGraphicUnit(node)
+  return 'tag' in node && node.tag === DRAWS_ITS_OWN_INK
+}
+
+const readExtents = (tree: Tree<AnyNode>, lineage: Lineage): ReadonlyMap<string, number> => {
+  const extents = new Map<string, number>()
+  for (const [key, node] of Object.entries(tree.byKey))
+    extents.set(key, standsForOneGraphic(node) ? 0 : (lineage.descendants.get(key) ?? 0))
+  return extents
+}
+
 export const readSide = (tree: Tree<AnyNode>): readonly AnySided[] => {
-  const {descendants} = readLineage(tree)
+  const extents = readExtents(tree, readLineage(tree))
   ...
-        extent: descendants.get(key) ?? 0,
+        extent: extents.get(key) ?? 0,
```

with `isGraphicUnit` exported from `src/model/inventory.ts`. The page-side-only variant is the same
with `standsForOneGraphic` reduced to the `'tag' in node && node.tag === 'svg'` clause and the import
dropped.

The unit-scale measurement needs no build: `runPairing` imports from source under `node` with a
resolve hook that maps a `.js` specifier to its `.ts` file and a workspace `dist/` path to its `src/`
one, resolving symlinks so the type stripper does not refuse a path under `node_modules`.
