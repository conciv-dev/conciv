# A row names the design that owes it

The thirteenth measurement of the design-pairing instrument, and the first that changes the shape of
`external_design_get`'s answer rather than reading it. It follows
`docs/design-several-designs-keep-to-their-own-part-2026-12-29.md` (#1880), which measured what one
call over two designs answers and found that every list of it other than `regions` either reports the
first ref or pools the two with no column naming which is which.

The page is `/features` in `apps/examples/design-playground`, served at `http://localhost:3031/features`
in one headless authorised page at 1440x1000, tab `tab_ccb06c74-5a1b-42ef-89af-e9db479b8459`. The branch
is `feat/a-row-names-the-design-that-owes-it` off `7cf15a1fb9`. The designs are the two #1880 used:
**Features Section** `OeGlUQ32uOTCQS1uxqMzTL` node `2570:1747` (1440x796, the design `/features` was
built from) and **Team Section** `OeGlUQ32uOTCQS1uxqMzTL` node `2683:1097` (1440x864, a section
`/features` does not contain).

## The verdict, first

**The relation is the right model and the change is additive.** A row of this answer is keyed by a
design and an element together, the same element may legitimately appear under several designs, and
nothing in the code that assembles these answers stood in the way: each frame is settled
independently and each design's stored pairing is read under its own key, so the fields a row needed
were already to hand. Nothing refuted the brief.

**And the double claim is real, and is now named.** The two source openings #1880 found by reading
`places` by hand are the two rows `overclaimed` answers, unprompted, from the stored pairings.

## Measured

Every number below was read off a live `external_design_get` against that page, `document: null`,
`limit: 1000`, with the designs passed in the order Features then Team.

### One call over two designs

```
field         before (7cf15a1fb9)                 after
accounted     90 rows pooled, no design column    90 rows: 36 under 2570:1747, 54 under 2683:1097
unpaired      4, the first ref's                  70: 4 under 2570:1747, 66 under 2683:1097
unread        1, the first ref's                  2, one per frame, each naming its own
                                                  instead node (2570:1747 and 2683:1097)
declared      38, the first ref's                 38, all under 2570:1747 — correct, see below
overclaimed   the field did not exist             2 rows
regions       both, own verdict each              unchanged
served        the first ref's door                unchanged — out of scope, see below
```

90 is 36 + 54 exactly, which is the two designs' own `accounted` lengths measured alone, so the pooled
list was already the union and only the column was missing.

`declared` carrying no Team rows is the relation answering correctly rather than a gap. The page
claims 19 FOM keys; the Features design holds all 19, so each is `corroborated` under `2570:1747`,
and 19 nodes of the same frame are `unclaimed`. Measured alone, the Team design answers those same 19
claims as `absent`, because it holds no node under any of those keys — and in the pooled answer an
`absent` row is written only where **no** frame of the call states the key, which is what `frame: null`
means and what the schema now refuses to let any other row say.

### `overclaimed`, the two openings

```
src/components/ui/badge.tsx:35:5
  2570:1747 / 2570:1485            2570:1747 / I2570:1485;2547:739     2683:1097 / 2682:18887
src/routes/features.tsx:36:7
  2570:1747 / 2570:1506            2570:1747 / 2570:1720
  2570:1747 / 2570:1723            2683:1097 / 2662:1012
```

Those are exactly the two openings #1880 reported as claimed by both designs with "nothing in either
answer says so". A row is written only where **more than one frame** claims the element: the three
Features nodes on one opening are a `node-shared` refusal of that frame and no contest between
designs, which the schema enforces with a refinement rather than leaving to the reader.

The field reads the stored pairing of each design the call read, over the two kinds that land on the
page (`fom-dom` and `fom-src`). `fom-com` is left out deliberately: a Globe instance in the Team
design _is_ `lucide-react#Globe` whether or not `/features` draws one, which is component identity
and not a seat on this page — #1880's reading, and this lane did not revisit it.

### A single-design call is unchanged

This is the measurement the brief asked for and it needed care, because the first attempt was
confounded. Settling the pairing makes the stamp pass write `data-conciv-fom` into the modules the dev
server serves, and those claims only reach the DOM on the next page load. The page reloaded when the
dev server restarted between the two builds, so `declared` read 19 before and 38 after for reasons
that had nothing to do with the change.

So the base was rebuilt a second time and measured against the **same stamped page**:

```
                     base (7cf15a1fb9)                       this branch
features alone
  accounted          36                                      36
  unpaired           4                                       4
  declared           38 = 19 corroborated + 19 unclaimed      38 = 19 + 19
  unread             1                                       1
  served             readerFormat 2, current                 readerFormat 2, current
  measured           25                                      25
  intervals          7                                       7
team alone
  accounted          54                                      54
  unpaired           66                                      66
  declared           19, all absent                          19, all absent
  unread             1                                       1
  served             readerFormat 1, older                   readerFormat 1, older
```

Identical in every count, with the `frame` column added to each row and `overclaimed` empty. The
19→38 delta of the first run is accounted for: it is the stamps arriving on the page, and the base
answers 38 there too.

`intervals 7` in both columns is #1880's band defect, which is fixed on that branch and not on this
one: a second frame of the same width took 18 of the 25 measured widths off the target, and
`Targets.recall` carries the loss into later single-design calls. Nothing here touches it.

## `served` is one entry per design ref

The brief left `served` alone as the maintainer's call; he then decided it, and it is a list now. One
entry per design ref the call read, each naming its `frame` beside that ref's own `readerFormat`,
`readerStatus`, `designSource`, `age` and `read` — **one entry per ref always**, so a one-ref call
answers a one-entry list. A shape that changed with the number of refs would make every reader handle
both, and the single-entry case is exactly where a wrong assumption goes unnoticed.

Measured, three refs in one call, `document: null`, `limit: 1000`:

```
frame                             readerFormat  readerStatus  designSource        age          read
OeGlUQ32uOTCQS1uxqMzTL/2570:1747  2             current       the Figma REST API   15 849 610  stored
OeGlUQ32uOTCQS1uxqMzTL/2683:1097  1             older         the Figma REST API   65 754 657  stored
YEMLsU38sLNpNXfJbUQmmj/1:8        unknown       unknown       unknown             337 287 723  stored
```

Three entries saying exactly that, where the same answer carried one before. The same call over the
Features ref alone answers one entry, the first row above. These are #1880's three doors — `2/current`,
`1/older` and `unknown/unknown` — at that run's ages plus the hour and a quarter since; the Pricing
frame contributes zero `accounted` rows here too, which is the documented stale-stored case and not a
defect of this field.

`design_check` takes one `region` and so answers one entry naming the selected frame, and
`design_query`'s `stated` and `drawn` answer one entry for the frame they read, so the field has one
shape across the three tools rather than a list in one and an object in the others. Where no design
arrived the list is empty where it used to be null. A `supplement` carries no frame of its own, being
another read of the same one.

## What this did not touch

**`unsent` per frame.** It still counts the pool. With `frame` on each row a reader can at least see
what a capped page is made of; a row of `unsent` saying "86 left, of which 54 belong to a design you
did not ask about" needs the per-frame counts and is a second change.

**The stamp pass's plan.** `declared`'s `planned` and `refused` are read per design, which is what the
answer did before for one design and now does for each. The stamper itself folds **every** design of
**every** observed route together before deciding what to write (`settledFoms`, `src/identity/stamper.ts`),
so a `corroborated` row still does not promise that the pass agreed with a design this call did not
name. Folding the call's frames jointly would have changed a single-design answer on a route with
remembered siblings, which the brief ruled out, so the divergence is stated in `absences.md` instead.
It is read off the code and not measured.

**The measurement that would settle it.** `/features` with both designs in the store is already the
case: `src/routes/features.tsx:36:7` is claimed by `2570:1506`, `2570:1720` and `2570:1723` of the
Features design and by `2662:1012` of the Team design, so the stamper's fold over that route makes the
site ambiguous and writes nothing there, while a Features-only `external_design_get` plans it from its
own mapping alone. Call `external_design_get` on the Features design alone, read what `declared` says
about those three nodes, then reload the page and read `data-conciv-fom` off the element rendered from
that opening. A `corroborated` row, or a node absent from `unclaimed`, beside an element that carries
no `data-conciv-fom` is the divergence measured: the answer promised a claim the pass refused. An
element that does carry the id means the fold is not reaching that site and the divergence is
theoretical. The controls that make it a measurement rather than one reading: the same two calls on a
route whose store holds one design only, where the two plans cannot differ, and the `unclaimed` count
with the `node-shared` rows tallied before and after the second design is first paired on that route
— `Targets.recall` is what puts it in the fold, so that transition is where the number must move.

## The calls, in order

1. `pnpm install`; branch clean at `7cf15a1fb9`.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3031`,
   which builds the plugin's `dist/index.js` on the way up and does not rebuild it again, so editing
   the source while it runs leaves the base build serving.
3. `node ../../../packages/cli/dist/bin.js auth link http://localhost:3031/features --json` from
   `apps/examples/design-playground`; a Playwright persistent profile at `/tmp/row-names-design/profile`
   holding one 1440x1000 page.
4. Before: `external_design_get` Features alone, Team alone, `[Features, Team]`, Features alone again
   — the last one to reproduce #1880's band loss (25 intervals before the pair, 7 after).
5. The source changed; the dev server was restarted, which rebuilt `dist` from it. After: the same
   four calls, plus one at the default `limit` for `unsent`.
6. The source was reverted to `7cf15a1fb9` and the server restarted a third time, for the control run
   against the stamped page; then restored.

No Figma MCP call was made: every run passed `document: null` and read the configured design source,
which answered both frames from the store (`read: "stored"`, ages 14.0e6 and 63.9e6 ms).

## The eight run records

`docs/design-the-*-2026-12-29.md` and the two from 12-28 quote today's answer. Checked for quotes a
new field could falsify:

- `design-the-navbar-...:97` quotes `unpaired [{model: "fom", key: "2683:4525"}]`. That is
  `external_design_check`'s `unpaired`, which this change does not touch. Still true.
- `design-the-faq-...:184` quotes `design_get`'s `unpaired` at `limit: 6` as `[{"key": ...}, ...]`,
  already abbreviated — it omits `model`. Its claim, that three of six entries are one node so a
  capped page shows four distinct nodes where it claims six, is about keys and still holds.
- `design-the-team-section-...:339` quotes a `declared` row as
  `{says: "corroborated", design: "2682:18885", node: "..."}`. The row now also carries `frame`; every
  field the record names is still there with the same value.
- `design-the-team-section-...:48` (`declared 4, all "corroborated"`),
  `design-the-about-us-...:259` (`declared: 0` on every call), `design-the-bento-...:81` and
  `design-the-testimonials-...:79` (`accounted {on-page: n, unmatched: m}`, `unpaired n`) are counts
  of single-design calls, which the control run above measured unchanged.
- `design-the-team-section-...:136` quotes `Object.keys` of a `design_query` answer. `unread`'s new
  `frame` is optional and `design_query` sets none, so the key list is unchanged.

**`served` is the one shape a record can quote that no longer exists.** Not rewritten — they are
records of runs that happened, and every fact inside each quote is still true of that frame's entry.
The lines that quote `served` as a single object:

- `design-the-about-us-page-checked-a-third-time-2026-12-28.md:115`
- `design-the-bento-grid-is-built-from-its-design-2026-12-29.md:168`
- `design-the-features-grid-is-built-from-its-design-2026-12-29.md:23`, `:27`, `:90`, `:111`, `:404`, `:407`
- `design-the-hero-is-built-from-its-design-2026-12-29.md:196`
- `design-the-login-is-built-from-its-design-2026-12-29.md:125`
- `design-the-footer-is-built-from-its-design-2026-12-29.md:233`
- `design-the-navbar-is-built-from-its-design-2026-12-29.md:23`, `:75`, `:90`
- `design-the-design-is-a-real-figma-file-2026-12-25.md:26`, which already quoted a field named `door`
  rather than `designSource` and so was stale before this

The lines that quote a path rather than a shape — `served.age`, `served.read`, `served.designSource` —
are `design-the-faq-section-...:121`, `design-the-features-grid-...:416` and `:747`,
`design-the-navbar-...:641` and `:732`, and `design-the-login-...:759`. Each names a field that still
exists at the same path under an entry. One of them, `design-the-features-grid-...:416`, quotes
`SKILL.md`'s own sentence about reading `served` before believing `accounted`, and that sentence has
been rewritten to say which entry to read, so the record now quotes prose the skill no longer carries.
`design-the-team-section-...:136` quotes `Object.keys` of a `design_query` answer, where `served` is
still a key.

None of the eight is falsified.

## Would an invariant have caught it

#1880 answered no for the pooled fields, and it was right: 90 rows were 90 true rows and no refinement
over the old shape could ask for a fact the shape could not hold. What is cheap now that the shape
holds it:

- _Every row of a pooled list names a frame the call read._ `accounted`, `unpaired` and `unread` all
  satisfy it by construction; `declared` is the one that cannot, because `absent` is a claim about no
  frame, so it is written as the refinement that `frame === null` exactly when `says === 'absent'`.
- _An `overclaimed` row names at least two frames._ A refinement, in the schema, because the field is
  worthless if one design's own `node-shared` refusal can appear in it.
- _`accounted` pooled over a call equals the union of the single-design calls._ Measured here as
  36 + 54 = 90 and not pinned, because it needs a live page.
