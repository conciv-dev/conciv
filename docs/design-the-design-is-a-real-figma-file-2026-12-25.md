# The design is a real Figma file, and the fixture is an edited copy of it

Measured 2026-12-25. This supersedes the two claims in
`design-the-fixture-is-a-synthesis-2026-12-25.md` that turned out to be wrong, and records the real
payload so nobody reads the file again to learn the same four facts.

## The design exists

`test/fixtures/figma/pricing.json` is a copy of node `1:8` of Figma file `YEMLsU38sLNpNXfJbUQmmj`.
The earlier note concluded that "the design exists only as this synthesis" because the journeys
named file key `pricing`, which is not a Figma file key. The key was a placeholder; the file is real
and was read live through the plugin's own REST door.

Two other details of that note were also wrong. The playground captures do have a file key recorded:
the design store holds them under file `OeGlUQ32uOTCQS1uxqMzTL`, nodes `2547:18348` and `0:0`.

## How it was read

The plugin's own door, no hand-rolled fetch:

1. `apps/examples/design-playground` on a free port, its widget logged in through
   `conciv auth link` per `docs/agents/dev-server.md`. The engine picks the key up from
   `FIGMA_API_KEY`, which `declareFigmaKey` declares as an env method.
2. `design_get` on `https://www.figma.com/design/YEMLsU38sLNpNXfJbUQmmj/Pricing?node-id=1-8`,
   region `{model: 'fom', key: '1:8'}`, then again with `reread: true`. It answered
   `served: {door: 'the Figma REST API', read: 'fresh', age: 0}`, `unreached: []`, `unread: []`.
3. The payload itself was taken from the row the REST path persisted, `designs.document` in the
   plugin's store. `keepCachedDesign` is the only writer of that table and only the REST path calls
   it, so the row is what the door answered, parsed once by `FigmaNodesDocumentSchema` — the same
   schema a fixture on disk is parsed by, which makes the two directly comparable.

## What the real payload carries, against the fixture

Same 135 nodes, same ids, same types (FRAME 36, INSTANCE 34, TEXT 50, VECTOR 12, RECTANGLE 3), same
coverage of every other field. Four differences, and only four:

| difference                               | real                                                           | fixture                  |
| ---------------------------------------- | -------------------------------------------------------------- | ------------------------ |
| `clipsContent`                           | 70 nodes: `true` on all 36 frames, `false` on all 34 instances | absent from all 135      |
| `cornerRadius`                           | 28 nodes                                                       | 1 node                   |
| `paddingLeft` / `paddingRight` on `1:14` | 24                                                             | 48                       |
| `absoluteBoundingBox`                    | 37 nodes differ, every one inside the `1:14` subtree           | follows from the padding |

The radii the fixture does not state: `1:14`, `1:53`, `1:96` (the plan cards) state 14; `1:51`,
`1:94`, `1:141` (the primary buttons) state 24; 24 inner `Badge` instances state 6. The one it
states differently: `1:10`, the pricing badge, states 6 in the file and 8 in the fixture.

The entry also carries a `styles` key, an empty table; the fixture has no `styles` key at all.

### The predicted fields, confirmed or corrected

- `clipsContent` — confirmed, and undercounted. It is on 70 containers, not on 36 frames.
- `boundVariables` — wrong. Zero occurrences. This design binds no variable.
- `styles` on a node — wrong. Zero occurrences; the only `styles` is the empty entry-level table.
- `opacity` — wrong. Zero occurrences. `opacity` is declared in `FigmaNodeSchema`, so this is a fact
  about the file, not about the door.
- `blendMode`, `scrollBehavior` — not observable through this door, either way. `FigmaNodeSchema`
  declares neither, and `z.object` strips unknown keys, so whatever the HTTP body carried the
  plugin's door drops it before anything is stored, served or compared. Answering this would take a
  raw body capture.
- Missed by the prediction: `cornerRadius`, the `1:14` padding, and the 37 boxes that follow from it.

### The node has not moved

Two reads four days apart, 2026-12-21T21:39:55Z and 2026-12-25T21:21:49Z, both minted render digest
`O9U12A`. `mintRender` digests the raw `nodes["1:8"].document` with its keys sorted, so an equal
digest means an equal raw document. Figma's file version did move,
`2435399306168374453` to `2435563391609972015`, because a file version bumps on any edit anywhere in
the file.

The older row carries neither `clipsContent` nor `cornerRadius` despite that equal raw digest. The
plugin store is shared machine-wide per plugin id, under
`~/Library/Application Support/conciv/state/plugin-storage/<plugin>/store/mapping.db`, so a build
other than this branch's wrote it. Which one was not established. What is established is the part
that matters: the raw node is unchanged.

## The fixture is not only stripped, it is tuned

The earlier note's headline claim was that "the fixture makes the tool stricter, never laxer", and it
is wrong in three places, all of them in the laxer direction:

- `1:10` states radius 8 in the fixture and 6 in the file. 8 is `--radius-badge`, the token the
  page declares. The fixture's value agrees with the page; the file's does not.
- `1:14` states 48px horizontal padding in the fixture and 24 in the file. 48px is
  `calc(var(--space) * 24)`, what `dx-pl-24` renders. Again the fixture agrees and the file does not.
- 27 radii the file states are absent from the fixture, so the tool is asked nothing about them.

That claim held for `boundVariables`, which the note measured. It does not hold for the three
differences the note did not look for.

## What a replacement measures

The real payload was written to `test/fixtures/figma/pricing.json`, the six journeys left untouched,
and `pnpm vitest run test/e2e/pricing-journeys.e2e.test.ts` run in the package: **3 passed, 3
failed**. The fixture was restored afterwards; the three failures are recorded in
`~/.claude/inbox/design/dxreal.md` with their before and after.

The shape of them is the point. `pricing-corner` asserts the tool names the project's token for the
radius the design states; against the file no token names any radius the design states, 6, 14 and 24
against a lone `--radius-badge: 8px`, so the finding degrades from a `radius` hint carrying a token
to an `escape` hint carrying none, and the journey has no subject. `pricing-radius` stays green while
its premise dies: it is titled for a design that "states none", and the file states 14 on every card
— the same 14 the scenario renders. `pricing-complete`'s `departures === []` goes to four groups at
once, so it stops isolating any single cause.

## The decision: keep the synthesis

Kept, with this record, because the three failures are not numbers that moved — two journeys lose
their subject and a third stops isolating anything, and rewriting what three journeys are about is a
larger change than the one that prompted it.

Keeping the real payload beside the fixture was the other candidate and was rejected because nothing
would read it: `designSource` names one document and all six journeys share it, so a second fixture
would be a file no test opens.

Size was not the argument and should not be quoted as one. The real payload is 69,723 bytes as the
store holds it, smaller than the 172,695-byte fixture.

What keeping costs, stated plainly: `pricing-complete` reporting no departure is in part a tuned
result, because two of the values it compares against were moved to agree with the page.

## What was changed

Only the placeholder. `pricing-journeys.e2e.test.ts` now names `YEMLsU38sLNpNXfJbUQmmj` in the design
URL and asserts `design.file` against it, so a reader is told where this design lives. The door is
still `the design document on disk` and the payload is still the synthesis; nothing reads that key
over the network.
