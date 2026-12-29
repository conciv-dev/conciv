# Several designs keep to their own part of one page

Twelfth measurement of the design-pairing instrument, and the first in which the two designs passed
in one `external_design_get` are **not** two renderings of one section. Every acceptance run before
this one passed a desktop frame and a mobile frame of the same section; this one passes two designs
whose regions are disjoint parts of a page, which is what a composed page is.

The page is `/features` in `apps/examples/design-playground`, on `main` at **f814bfe680**
(`chore(design-experimental): a page measurement names the page it measured`, #1871), served at
`http://localhost:3029/features` in one headless authorised page at 1440x1000, tab
`tab_fb8cf326-b307-44f9-87cd-b153af6d890f`.

The designs:

- **Features Section**, `OeGlUQ32uOTCQS1uxqMzTL` node `2570:1747`, 1440x796 — the design `/features`
  was built from.
- **Team Section**, `OeGlUQ32uOTCQS1uxqMzTL` node `2683:1097`, 1440x864 — a section `/features` does
  not contain. Its own page is `/team`.
- **Pricing**, `YEMLsU38sLNpNXfJbUQmmj` node `1:8`, **390**x1907 — a second Figma **document**, for
  the cross-file case the maintainer asked for. Its width turns out to matter more than its file key.

The correct answer is unambiguous: the features design seats and the other refuses everything. The
instrument gives that answer. What it does not do is say which of the two designs any pooled number
in its answer belongs to.

## The verdict, first

**The pairing keeps to its own part. The `external_design_get` answer does not keep the two designs
apart, and `external_design_check` does.** A composed page is supported for one region at a time —
one `external_design_get` per design, then `external_design_check` per region — and is not supported
as one call over several designs, because every list of that call's answer either reports the first
design only or pools the two with no column naming which is which.

Two defects found here are fixed in this branch; the rest are reported and not touched, because
fixing them is a change to the answer's shape and that is the maintainer's call.

## What each design says about the page

`external_design_query from: 'edges'` for each design, route `/features`, after one
`external_design_get` passing both. `fom-dom` is the design node seated on a page element — the
pairing proper. `fom-src` is the design node seated on a source opening. `fom-com` is the design node
answered by a component the project renders.

```
                     fom-dom              fom-src             fom-com   total rows
2570:1747 features   38 matched 4 orphan  36 matched 4 orphan  5          217
2683:1097 team        0 matched 66 orphan  2 matched 64 orphan  5          267
```

**The absent design seats nothing on the page: 0 of 66, every node orphan.** That is the answer the
brief wanted and the instrument gives it without being asked twice. The wrong-page control of the
eleventh run (`/about-us`, 0 of 54) said a design refuses an unrelated page; this says a design
refuses a _neighbouring section of the right page_, which is the harder claim and the one a composed
page rests on.

`external_design_check` says the same thing in its own terms, per region, in one run:

```
region      verdict    score  nodes  seated  missed  departures  served.readerFormat
2570:1747   broken     0.9230    40      36       4           3  2, current
2683:1097   not-yet    0.5000    66       0      66           0  1, older
```

0.5 is what the skill says refusing every node scores. `not-yet` is what a region with no compared
pair answers. Both are right, and each carries its own `quality`, its own `served` and its own
`pairing`, because `external_design_check` takes one `region` and answers about one frame.

### The two seats that do leak, and the five that are not seats

The team design's two `fom-src` matches of 66:

```
2662:1012    (a social icon instance)  ->  src/routes/features.tsx:36:7
2682:18887   (the Team badge)          ->  src/components/ui/badge.tsx:35:5
```

Both openings are **already claimed by the features design**: `src/routes/features.tsx:36:7` carries
the features design's `2570:1506`, `2570:1720` and `2570:1723`, and `src/components/ui/badge.tsx:35:5`
carries `2570:1485` and `I2570:1485;2547:739`. So two designs do claim one element, and **nothing in
either answer says so** — `places` is read for the primary design alone, and no field of either
answer names a second claimant.

The five `fom-com` matches are a different thing and are not a leak: `2682:18887` answers
`src/components/ui/badge.tsx#Badge`, and four `Icons` instances answer `lucide-react#Globe`. A Globe
instance in the Team design _is_ that component whether or not `/features` draws one; that row is
about component identity, not about a seat on this page.

## What the answer of one call says about two designs

Measured on `external_design_get({design: [FEATURES, TEAM], document: null, limit: 1000})`, and again
with the two in the other order. The whole answer is order-dependent:

```
field              [features, team]            [team, features]
design             2570:1747                   2683:1097                 first ref only
regions            both, own verdict each      both, own verdict each    per design
accounted          90 rows, features first     90 rows, team first       pooled, no design column
unpaired           4 keys, all features'       66 keys, all team's       first ref only
served             readerFormat 2, current     readerFormat 1, older     first ref only
unread             1 entry                     1 entry                   first ref only
declared           19                          0                         first ref only
places             22                          22                        of the primary design
intervals          14                          14                        both, 7 widths each
```

- **`regions` is the one list that is per design**, one entry per frame with its own `verdict`. In
  every run both read `unsettled`, which is correct for a region with pairs and no check.
- **`accounted` is pooled**: 36 features rows and 54 team rows flattened into 90, in the order the
  designs were passed, and an `accounted` row carries `key`, `parent`, `name`, `role`, `units`,
  `state`, `identity`, `at` and `covers` and **no column naming its design**. Two Figma documents can
  and do use one node id, so the key is not a substitute for that column.
- **`served` names one door for the call, not one per ref**, and the three runs make that visible
  because the three frames happen to have been read through three different doors: features
  `readerFormat 2 / current / age 11.3e6`, team `readerFormat 1 / older / age 61.2e6`, pricing
  `readerFormat "unknown" / "unknown" / age 332.8e6`. Whichever design is first is the one `served`
  describes; the other's door is invisible.
- **`unread` is the first frame's too.** With `document` carrying both frames' `get_metadata` answers
  and no code answer for either, the answer carried four `unread` entries and the two that name an
  `instead` both named `{file: OeGlUQ32uOTCQS1uxqMzTL, node: 2570:1747}`. The team frame is missing
  the same two calls and says so nowhere, so a reader who follows `instead` fetches the first frame's
  answers and never learns the second frame wants its own.
- **`unsent` counts the pool.** At the default limit the same call answered
  `{field: 'accounted', held: 4, left: 86}` and `{field: 'declared', held: 4, left: 15}`. The 4
  accounted rows held are all the first design's, and nothing says 54 of the 86 left belong to a
  design the reader did not ask about.

So on a composed page, every number of a multi-design `external_design_get` other than `regions` is
either about one of the designs without saying which, or about both without saying which is which.
That is the answer to the brief's question, and it is why the verdict above is "one region at a time".

## The cross-file case, and the thing that actually breaks

The maintainer's addition was two refs with **different file keys**. Measured, with Pricing
`YEMLsU38sLNpNXfJbUQmmj` `1:8`:

```
                            [features, pricing]    [pricing, features]
regions                     2570:1747, 1:8         1:8, 2570:1747
accounted                   36 rows (features)     36 rows (features)
unpaired                    4 (features)           135 (pricing)
served.designSource         the Figma REST API     unknown
declared                    19                     0
ungoverned widths           1                      1
```

Two things, and the second is the real one.

**Pricing contributed zero `accounted` rows.** Its `served` reads `designSource: "unknown"`,
`readerFormat: "unknown"`, `read: "stored"`, age 332 828 334 ms — 3.85 days. That is the documented
behaviour of a design answered from an old stored read that verified nothing, and the skill already
tells a reader to fall back to `unpaired`, which held the 135 keys. Not a composed-page defect and
not a new one.

**The frame widths decided that the two unrelated designs were a responsive pair.** Pricing `1:8` is
named "Pricing / 390" and is 390 wide; features is 1440. `governFrames` built a band per distinct
frame width, so the Pricing design of another document was given the whole 390–1439 band of the
`/features` page and features kept 1440 and up. The instrument did not notice, and `unreached` was
empty.

This is where the same-file pair breaks too, and it is worse there:

```
call                                               measured widths  intervals  ungoverned
features alone, first call of the run                           25         25           0
[features, team]  (both 1440)                                   25         14          18
[team, features]  (both 1440)                                   25         14          18
features alone again, after the pair                            25          7          18
```

**Adding a second design drawn at the same width removed 18 of the 25 widths the page was measured
at.** One frame at 1440 governs `EVERY_WIDTH`; two frames at 1440 each got the band `1440..∞`, and
every reading from 362 to 1325 was filed in `unserved` with the reason "no frame of this target is
drawn at or below 362px". That sentence is true of the frames and false of the question: both frames
_are_ drawn at 1440, and nothing about the second one makes the page below 1440 less measurable than
it was with the first one alone.

The last row of that table is the part that outlives the call. `Targets.recall` remembers every
design a route has paired, in memory and then from `store.designsFor(route)`, and a call naming one
design reads the rest as siblings for exactly this banding. So **a later single-design call on the
same route inherits the loss**: the identical `external_design_get` that answered 25 intervals and 0
ungoverned widths at the start of this run answered 7 and 18 after a pair had been passed once.

### Fixed

`src/pairing/governs.ts`: a frame's band is `EVERY_WIDTH` when the frames of the target state one
distinct width between them, as it already is when there is one frame. Two frames drawn at one width
are not two renderings of one section, so neither takes a band off the other; two frames drawn at two
widths still split the page at the width they differ at, which is what a band is for. Pinned by
`test/unit/frames-of-one-width.unit.test.ts`, which also pins the responsive split so the fix cannot
be read as removing banding.

Measured before, live, at the numbers in the table. **Not measured after**: the plugin is loaded from
`packages/plugins/design-experimental/dist/index.js` and the playground's dev task does not rebuild
it, and this lane does not run builds. The unit test is the evidence for the after.

## The handed-in document, per ref

`document` is one payload for the whole call, and `readFrames` asks the design source for each ref in
turn against it. #1870 fixed the case where two frames of one document had their code answers joined
and all but the first discarded. Measured again here, with both frames' `get_metadata` answers in one
untagged array and both refs named:

```
accounted: 10 rows  ->  2570:1747 2071:11912 2071:11913 2071:11914 2570:1485
                        2683:1097 2652:3040  2682:18885 2682:18886 2682:18887
```

Five rows per frame, each frame read from its own answer. **Two frames of one document do not
overwrite or merge each other.** #1870 holds.

Then the same two refs with the same two answers, tagged
`{figma: 'mcp', file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2570:1747', metadata: [...]}`:

```
regions:   2570:1747 unsettled,  2683:1097 unsettled
accounted: 5 rows   ->  2570:1747 2071:11912 2071:11913 2071:11914 2570:1485
unreached: []
```

**Both refs read the features tree, and the answer claimed a region for `2683:1097` anyway.** The
reference's own promise for this path is that "the region you get back is never silently a different
one than you think", and `unreached` was empty. The tag's `file` and `node` were applied to every ref
of the call: `figmaMcpPayloadSource` read `handedIn.ref ?? input.ref`, so a tag won over the ref the
caller asked for, every time, however many refs there were.

### Fixed

`src/figma/mcp-payload.ts`: the ref a call asks for is preferred, and the tag answers for a frame the
handed-in answers state nothing about — which is what the tag is for, a caller saying which design the
answers are about when the `design` argument cannot. And a read that lands on another node now says
so in `unreached` whether the tag put it there or not, which the `asked === null` test used to skip
for exactly the tagged case. Folded into the existing payload test case in
`test/unit/one-fact-two-design-sources.unit.test.ts`.

### Read, not fixed: one payload has no file key

`readPayloadDesign` picks its frame with `pickShape(shapes, ref.node)` over the `get_metadata`
answers joined together (`src/figma/mcp-payload.ts:185-197`), and matches on the node id alone. No
`get_metadata` answer carries a file key, so there is nothing in the payload to match a file against:
two documents that both use one node id cannot be told apart from the answers, and the first answer
stating that id wins. Ids are numbered per document, so `1:8` is an ordinary id in any of them.

This is not fixable inside the reader, so it is stated in
`skills/design/references/absences.md` instead of left silent: pass the frames of one document per
call where the ids could collide. The store is not the problem — `designs.file`/`designs.node`,
`targets.designFile`/`targets.designNode` and `objectId`'s `fom` branch all key on file **and** node
(`src/store/design-cache.ts:108`, `src/store/mapping-store.ts:143-145`, `src/store/objects.ts:18`),
so nothing collides once a frame has been read. Only the choice of which frame to read does.

## What a region is, and what partitions the page between regions

Nothing does.

- A `region` is `{model: 'fom', key}` — a node of a **design** frame, never a part of the page
  (`src/tools/schemas.ts:24`). `external_design_get` defaults it to the node its URL names
  (`regionOfFrame`, `src/tools/design-get.ts:46-52`).
- `Measurer.read` takes a `region` (`src/services/measurer.ts:25`) and **the browser measurer never
  uses it**: `src/measure/browser-measurer.ts:41-56` sends the page operation
  `{widths, boundaries}` and nothing else. The page side of every call is the whole document.
- `settleFrame` pairs one frame against that whole document: `runPairing({kind: 'fom-dom', left:
  input.frame.tree, right: first.dom, ...})` (`src/pairing/settle.ts:579-592`), once per governed
  frame, each from its own stored pairing and its own `store.read` (`:512-515`).

So **each design is paired against the whole DOM independently, and nothing stops two designs
claiming the same element.** For a composed page that means two designs may both seat on one element
and no field of either answer would say so — which is not a prediction: it is the two `fom-src` seats
measured above.

It also means the `fom-dom` result is earned rather than arranged. The team design refused all 66 of
its nodes against a page that was free to accept them, with no partition protecting it and the
features design's seats written into the same tables. That is a stronger result than a partition
would have given.

## Would an invariant have caught it

- **The band.** Yes, and a cheap one: _the widths a target governs never shrink when a frame is added
  to it._ `governFrames` is a pure function of frames and readings, so the invariant is a property
  test over it and needs no page. It would have failed the moment a same-width frame was added.
- **The tag.** Yes: _a region the answer reports is a region some design source read._ The call
  answered a `regions` entry for `2683:1097` while no tree of `2683:1097` was ever read, and
  `unreached` — the field whose job is to say so — was empty. An invariant over the answer, that
  every `regions[].region.key` is a key of some frame's tree, would have caught it in the schema.
- **The pooled fields.** No invariant catches these, because every one of them is internally
  consistent. `accounted` with 90 rows is 90 true rows; `served` describes a real read; `unpaired`
  lists real refusals. What is missing is a column, and no refinement over the present shape can ask
  for a fact the shape cannot hold. That is why they are reported here and not fixed.

## What should change, for the maintainer

In rough order of how much a composed page needs it:

1. **An `accounted` row names its design.** Without it the pooled list is unreadable across frames,
   and the node id cannot stand in for the file.
2. **`served` and `unread` are per frame.** Both already exist per frame inside `SettleAnswer.frames`
   (`src/pairing/settle.ts:85-106`); `design-get.ts` reads them off `settled.design`, which
   `joinedFrames` sets to the first settled frame's tree (`:820`). Moving them beside `regions` costs
   the schema and nothing else.
3. **`unpaired` and `declared` cover every frame.** Both read `settled.value`, the first frame's
   mapping (`src/tools/design-get.ts:172` and `:171`). With two designs the second's refusals are
   not truncated — they are absent, and `unsent` does not mention them.
4. **A seat two designs both claim is named.** The page's objects are keyed per route rather than per
   design (`src/store/objects.ts:19`), so the rows to find a double claim are already there; nothing
   reads them that way.
5. **`unsent` counts per frame** once the lists above do.

Only (4) is about the pairing. (1), (2), (3) and (5) are all one shape: the answer of a call over
several designs is shaped like the answer of a call over one.

## The calls, in order

1. `pnpm install` in the fresh worktree; branch `test/several-designs-keep-to-their-own-part` at
   f814bfe680, clean.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3029`;
   `node ../../../packages/cli/dist/bin.js auth link http://localhost:3029/features --json` from
   `apps/examples/design-playground` (the repo root links no `conciv` bin and
   `node_modules/@conciv/cli/dist/bin.js` does not exist in a worktree — `packages/cli/dist/bin.js`
   does); a Playwright persistent profile at `/tmp/sdkp-run/profile` holding one 1440x1000 page,
   authorised first time, `innerWidth` read as 1440 before anything was trusted.
3. Four Figma MCP calls: `create_session`, then `get_metadata` and `get_variable_defs` for
   `2570:1747` and `2683:1097`. No `get_design_context`: the document-bearing runs here hand back the
   metadata answers alone, which is enough to decide which frame each ref reads and is what the two
   document questions are about. Every other run passed `document: null` and read the configured
   source, which is why `served` names the REST API in most of the tables above.
4. `external_design_get` features alone (the 25-interval baseline), then `[features, team]`, then
   `[team, features]`, each `limit: 1000`.
5. `external_design_query from: 'edges'` for each design, route `/features`, tallied by `kind` and
   `state` — the table at the top.
6. `external_design_get` `[features, pricing]` and `[pricing, features]`;
   `external_design_query from: 'stated'` on `1:8` for its width and its 135 nodes.
7. `external_design_get` team alone and features alone again — the row that shows the loss outliving
   the call.
8. `external_design_get` with the two metadata answers untagged, then tagged.
9. `external_design_get` `[features, team]` at the default limit for `unsent`, and
   `external_design_check` per region for `quality`, `verdict` and `served`.

Every number above was read off one of those calls. Nothing here is reasoned from a mechanism without
a count beside it, except where it says so: the "after" of the band fix is the unit test and not a
live call, and the cross-file node-id collision is read off the code and stated as read, because the
two Figma documents to hand share no node id and none was invented.
