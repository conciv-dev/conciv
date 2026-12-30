# The tree expands its instances, measured at the Figma MCP door

`get_metadata` renders a component instance as a self-closing leaf and names none of its parts. The
same call, asked with that instance's own id, answers them. Every instance in every design — every
button, every icon, every repeated card — therefore arrived in the FOM tree childless, and the page
element that draws it competed as a leaf against the `<path>`s inside it.

This record is the measurement of the fix: **+17 design-node seats over two frames, 1 seat lost and 18
won, and both `Advance Round Buttons` instances stop seating on a `<path>` inside an arrow icon and
seat on the `<a>` that renders them.** Every number below is from one rig, with an A‑against‑B control
that is proved byte-identical to `origin/main`.

It is the first change in this area that is not a refutation. The four that came before it are
`docs/design-a-graphic-as-one-unit-is-refuted-2026-12-29.md`,
[#1868](https://github.com/conciv-dev/conciv/pull/1868),
[#1888](https://github.com/conciv-dev/conciv/pull/1888) and the first shape of
`docs/design-an-unexpanded-node-states-no-extent-2026-12-29.md`.

## The defect, measured

Four `get_metadata` calls on file `OeGlUQ32uOTCQS1uxqMzTL`, made for this record:

```
get_metadata 2682:18474
  <instance id="2682:18474" name="Buttons" x="425" y="8" width="137" height="48" />      <- inside its frame
get_metadata 2682:18474, asked by its own id
  <instance id="2682:18474" name="Buttons" x="425" y="8" width="137" height="48">
    <instance id="I2682:18474;2426:654" name="arrow-left"  … hidden="true" />
    <text     id="I2682:18474;2423:2814" name="Button CTA" x="24" y="14" width="65" height="20" />
    <instance id="I2682:18474;2426:768" name="arrow-right" x="97" y="16" width="16" height="16" />
  </instance>
get_metadata I2682:18474;2426:768
  <instance id="I2682:18474;2426:768" …>
    <vector id="I2682:18474;2426:768;2425:4220" name="Vector" x="3.333…" y="3.333…" w="9.333…" h="9.333…" />
  </instance>
get_metadata I2682:18474;2426:654         (the hidden one)
  <instance id="I2682:18474;2426:654" … hidden="true" />                                 <- no parts at all
```

The information was always there. We never asked for it.

The three things the brief said to measure rather than assume, each measured:

1. **The child id form is `I<instance>;<node>`, and it nests**: `I2682:13457;2570:1443;2425:4194`. It
   is a first-class node id of the call — `get_metadata`'s own `nodeId` schema accepts
   `^I\d+[:-]\d+(?:;\d+[:-]\d+)*$` beside the plain `a:b` — and nothing in this package assumes the
   plain form. The two regexes that look like they might are about **source** places, not design
   nodes: `readSourcePlace` (`model/place.ts:18`) splits `file:line:column`, and `AT_POSITION`
   (`pairing/joins.ts:36`) matches the tail of a source path. Design node ids are opaque keys in
   `objects.key`, `places[].source` is a source place and not a node id, and no key in the store
   concatenates on `;` (the one `join(';')` in the package writes a source map's line mappings).
   **One reader did assume the plain form, and it is part of this change** — see the next section.
2. **`hidden="true"` appears on the children, and `opened()` already drops a hidden node and its
   whole subtree.** A hidden node is therefore never a node of the design and never a node this
   change asks about. It is why the button is 137 wide with one arrow and not two, and why the
   `Badge` instance expands to its label alone: both of its arrows are hidden.
3. **Expansion is recursive.** `arrow-right` is itself an instance and answers a `vector`. On
   `/services` it takes three rounds to reach a frame with nothing self-closing left in it.

## The second half of the defect: the code answer already carried what the tree was missing

`get_design_context` on `2683:3326` (`Advance Round Buttons`) writes the parts of the instance into
the React tree under **the same instance-path ids**:

```tsx
<div  data-node-id="2683:3326" data-name="Advance Round Buttons">
  <p    data-node-id="I2683:3326;2523:7255">Let’s Collaborate</p>
  <div  data-node-id="I2683:3326;2523:7256">
    <div data-node-id="I2683:3326;2570:1436" data-name="arrow-up-right">…</div>
```

`mcp-context.ts` keyed node ids with `NODE_ID = /^\d+[:_-]\d+$/u`, which **rejects every one of
them**. Measured on that exact answer, through `readMcpStyles`:

| reader        | styled nodes it keys from that answer                                                   |
| ------------- | --------------------------------------------------------------------------------------- |
| `origin/main` | 1 — `2683:3326`                                                                         |
| this change   | 4 — `2683:3326`, `I2683:3326;2523:7255`, `I2683:3326;2523:7256`, `I2683:3326;2570:1436` |

So the styles of the nodes the tree did not hold were being handed in on every call that passes
`get_design_context`, and thrown away on arrival. Widening that regex is the second half of the fix,
and without it every grafted node would arrive `withoutStyles`.

A gap this does **not** close: where `get_design_context` lifts an instance into a React component of
its own (`function Logo(…) { <div data-node-id="2743:1631">`), it writes the **main component's** id
and gives the usage site no `data-node-id` at all. Those nodes stay unstyled, as they were before this
change. It is not a regression and it is not this change's.

## Where the expansion happens, and why

There are two Figma MCP doors, and the brief's premise — "it does not hold an MCP connection" — is
true of one of them:

- **`mcp-payload.ts`, the agent's door** (`DOCUMENT_SOURCES.agent`). The agent calls its own MCP and
  hands the answers in as `document`. The plugin cannot call anything. Every design call in every
  record of this effort goes through this door or through REST.
- **`mcp-design-source.ts`, the desktop door** (`figmaDesktopServer: true`). The plugin **does** hold a
  connection, to the Figma desktop dev-mode server on `127.0.0.1:3845`, and already makes three calls
  per read.

The grafting is **one function, in the reader both doors share**. `readMcpShapes` already took the
whole metadata payload — both doors join every answer with `\n` and parse it in one call — so grafting
inside it covers both with no call-site change: an answer whose node another answer leaves self-closing
is spliced in under that node, recursively, and is no longer a root of its own. Order in the array does
not matter, and handing the same answer in twice changes nothing.

**The calls are the agent's**, because only the agent has a connection at the door every measurement
uses. `SKILL.md` and `references/absences.md` now say so, and the reader reports what is still
self-closing as one `unread` entry — `facts: ['children']`, `how: 'unspoken'`, every such id in
`nodes`. It carries no `instead`: one `instead` names one node and this names as many as the frame
holds, so the reason text names the call and the field instead.

**The desktop door expands itself**, since it holds the connection and leaving it alone would leave
half the defect standing. It asks `get_metadata` again for every node it is left self-closing by,
eight at a time, round after round, to a ceiling of 64 such calls per read; a node whose call is
refused is logged and retried in the next round, and whatever is still open when the ceiling runs out
is reported in the same `unread` entry. **That loop is unmeasured**: nothing was listening on
`127.0.0.1:3845` on this machine (`curl` answered `000`), so no reading of that door was taken. The
numbers below are all the agent's door.

## Cost: one extra call per instance, and the ceiling that would refuse it

Measured per frame, on `/services`:

| frame                           | `get_metadata` calls before | after | rounds | metadata payload before |       after |
| ------------------------------- | --------------------------: | ----: | -----: | ----------------------: | ----------: |
| `/services` desktop `2683:2123` |                           1 |    11 |      3 |             3 513 bytes | 8 703 bytes |
| `/services` mobile `2683:2122`  |                           1 |    11 |      3 |             3 318 bytes | 8 491 bytes |
| `/navbar` desktop `2683:3451`   |                           1 |     4 |      3 |                       — |           — |

Eight instances on each `/services` frame, two more a round later; the navbar row was counted but its
payload was not kept, so it reports calls and rounds only. An expansion answer is 410–640
bytes, so the whole expansion of a frame costs about as much payload as **one** `get_design_context`
answer (~9 KB for the smallest frame of `/landing`, measured in
`docs/design-one-page-several-designs-is-checked-2026-12-29.md`).

**No ceiling refuses it at the agent's door.** All four ceilings that record traced are on the page
side — `pageReplyTimeoutMs` 5 000 ms, `PROBE_BUDGET` 256 probes, `GET_DEADLINE` 30 000 ms less a
10 000 ms `MEASURE_RESERVE`, and `MEASURE_REPLY_CEILING` 8 MiB — and none of the four reads the design
payload. `document` is carried as program literals, and the skill records answers of up to 6 MB
passing intact, against 8.7 KB here. What bounds this door is the agent's own call budget, not the
plugin.

**At the desktop door the ceiling is real and is the reason for the cap**: those calls are made inside
the design read, which shares `GET_DEADLINE` less `MEASURE_RESERVE` — about 20 s — with
`get_design_context` (bounded at 12 s) and `get_variable_defs`. 64 calls eight at a time is the value
shipped and it is a guess, not a measurement; it is the number to tune once a desktop server can be
read.

## The corpus, before and after

**The store holds no MCP answers**, only REST documents (`designs.designSource` reads
`the Figma REST API` on all 54 rows), so a stored corpus cannot be replayed at this door directly.
What it does hold is the other side of the pairing: `readings.measured`, the full page reading of every
run. So the rig pairs a **real stored page reading** against a **real MCP-door design tree**, offline,
through the product's own `readingOfSaid`, `figmaMcpPayloadSource` and `runPairing` — the same
source-under-`node` rig the extent lane used, with no build, no server and no live run.

**Revision cutoff: 1033.** The store was copied with `sqlite3 ".backup"` while other lanes were writing
to it; every query is bounded at that revision and the copy is what every number was read from. The
page readings are runs **1009** (`/services`, design `2683:2123`) and **1010** (`/services`,
`2683:2122`), 67 page nodes each.

### The control: phase A is `origin/main`, proved and not assumed

`origin/main` ignores every metadata answer but the one that states the asked node: the extras parse
into roots of their own and `pickShape` never reaches them. So phase A hands in the frame answer alone
and phase B hands in all eleven, on one build, and the design tree of A is the design tree
`origin/main` reads from the full payload. Checked directly, by importing **`origin/main`'s own
`mcp-metadata.ts`** beside the change's and comparing `JSON.stringify` of the asked shape:

```
2683:2123   origin/main, every answer handed in  ===  origin/main, frame answer alone   : true
            origin/main, every answer handed in  ===  change, frame answer alone        : true
            roots  base(all) 11  change(all) 1      nodes 30 -> 44      unexpanded 8 -> 0
2683:2122   the same three lines, identical
```

So the Δ below is the change's, and the input is the same payload in both phases.

### The numbers

Design nodes with a standing seat, counted off `runPairing`'s own edges:

| frame                           | design nodes A → B | seats A | seats B |       Δ |  lost |    won |
| ------------------------------- | -----------------: | ------: | ------: | ------: | ----: | -----: |
| `/services` desktop `2683:2123` |            30 → 44 |      30 |      39 |      +9 |     0 |      9 |
| `/services` mobile `2683:2122`  |            30 → 44 |      30 |      38 |      +8 |     1 |      9 |
| **total**                       |            60 → 88 |  **60** |  **77** | **+17** | **1** | **18** |

**No number here is comparable to another record's.**
`docs/design-an-unexpanded-node-states-no-extent-2026-12-29.md` read these same two frames live at this
door and recorded a baseline of 44 and 40; this rig reads 30 and 30. It is a different measurement of a
different thing: one `runPairing` against the page reading run 1009/1010 recorded, with no store, no
stabiliser, no live page claims and no second pass, against a page that has moved on since. Only A
against B inside this rig means anything, and that is what the control above is for. In phase A all 30
design nodes hold a seat; in phase B 39 of 44 and 38 of 44 do.

**Net seats do not fall.** The one lost seat is not lost: `2682:18998` (`Badge`) held the `<span>` that
renders its label, and `I2682:18998;2547:739` — the label itself, which is what that `<span>` is —
takes it instead. Same element, the design node that actually states it.

### The brief's own question: a 48-high `Buttons` on a 9.3-wide `<path>`

| design node                               | A                                         | B                      |
| ----------------------------------------- | ----------------------------------------- | ---------------------- |
| `2682:13457` Advance Round Buttons 189x48 | `…/NbnIVQ/d_D7gA/1KvgNg/1` **`<path>`**   | `…/NbnIVQ` **`<a>`**   |
| `2682:14152` Advance Round Buttons 170x48 | `…/NbnIVQ#1/d_D7gA/1KvgNg/1` **`<path>`** | `…/NbnIVQ#1` **`<a>`** |
| `2683:2062` Advance Round Buttons 189x48  | `…/NbnIVQ/d_D7gA/1KvgNg/1` **`<path>`**   | `…/NbnIVQ` **`<a>`**   |

Three of the four button instances of the two frames seated on a `<path>` inside the arrow icon of
their own button and now seat on the `<a>` that renders them; the fourth (`2683:2063`) already held its
`<a>` and keeps it. The frame that held the two buttons (`2670:846` / `2683:2061`) also stops seating
on the `<svg>` of one arrow and takes the `<div>` that holds both.

Two icons move up from a drawing instruction to the graphic: `2670:13323` and `2683:2057`
(`app-window-mac`) go from a `<rect>` to the `<svg>`. The other icons keep the `<path>` seat they had,
and their own freed `vector` child takes a sibling `<path>` — which is the shape the store-wide census
in `docs/design-a-graphic-as-one-unit-is-refuted-2026-12-29.md` found 1 965 times inside runs the goal
scores as correct.

## What this does to the extent rule, and why it is not a conflict

`docs/design-an-unexpanded-node-states-no-extent-2026-12-29.md` makes a childless `instance` state no
extent, through `drawsWhatThisDesignSourceDidNotExpand`. An expanded instance has children, so it
states an extent again and that rule stops firing for it. **That is the point**: the rule is named for
what it reads — _this reader did not say what is inside it_ — and once the reader does say, there is
nothing to decline. The +17 above is the combined effect of both, measured on one build, and the rule
is left exactly as it is: it still fires for any node a further call cannot expand, including every
instance left over when a ceiling runs out.

## Reproducing it

The rig is at `/Users/omri/measure-instances`, outside the repo, as the extent lane's was:
`answers/` holds the 22 verbatim `get_metadata` answers and the one `get_design_context` answer,
`rig.local.mjs` is the A‑B seat measurement, `control.local.mjs` the `origin/main` identity check,
`styles.local.mjs` the styled-node count and `check.local.mjs` the assertions of the test. Each is run
as `node --import ./register.mjs <file>` **from the plugin package directory**, which is where its
`./src/...` imports resolve from; `ts-hook.mjs` maps a `.js` specifier to its `.ts` file.
`control.local.mjs` and `styles.local.mjs` need `git show origin/main:…` copies of `mcp-metadata.ts`
and `mcp-context.ts` placed in `src/figma/` under the names they import.

The eleven `/services` desktop answers and that code answer are committed as
`test/fixtures/figma-mcp/an-instance-expands.json`, and the extended case in
`test/unit/figma-mcp.unit.test.ts` asserts over them.

## The gates

None was run: no test suite, no typecheck, no build, no lint, no quality. The one test file was not
run either — `pnpm vitest run test/unit/figma-mcp.unit.test.ts` fails to start in a fresh worktree
because the package's `vite.config.ts` imports `@conciv/frontend-plugin-api/vite` from a `dist` no
build has written yet. Its assertions were instead run from source under plain `node`
(`check.local.mjs`) and all hold. The gates to run are:

- `turbo run test --filter=@conciv/plugin-design-experimental`
- `turbo run typecheck --filter=@conciv/plugin-design-experimental`
- `pnpm test:affected`, `typecheck:affected`, `build:affected`
- `pnpm lint`, `pnpm format`

The test budget is unchanged: the new assertions are consecutive steps of the existing case in
`describe('the structure the metadata XML carries')`, and no test case was added.
