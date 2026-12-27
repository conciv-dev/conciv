# A row names what made it

The store records what was produced and never what produced it. Three times in one day that gap
turned correct data into a confident wrong conclusion, twice by me and once by a lane. This states
the problem, the evidence, and what a row would have to carry for none of the three to be
reachable.

## The asymmetry, as the schema has it today

```
runs:    run_id … trace_id at checkout branch head dirty  code_version code_commit code_dirty code_unread
designs: file node version render document reclaimed at
assets:  seq digest role run region file node render scale pictured_node cut registered reclaimed at
images:  digest bytes width height at reclaimed
```

A `runs` row names the commit of our code that produced it, whether that tree was dirty, and which
checkout it ran in. It is the one table that can answer "what made you". The three tables that hold
what a reader actually looks at — the design document, the crop rows, the bytes — answer nothing.

`designs.version` is **Figma's** version of the file. It is not ours and it does not move when our
code changes, so it cannot tell a document read by old code from one read by new.

## What it cost, three times, on 2026-12-27

**A document read before its reader understood it.** `dbbc00dd7e` taught the design door to read
`absoluteRenderBounds`. A document cached at `12-26 01:16:18`, twenty-three hours earlier, carries
no ink. `design_check` reuses the stored document, so a run on that document cuts every crop at the
bounding box and answers `grew: nothing`. I measured exactly that, concluded a correct fix had not
fired, and sent it back. The two `designs` rows are indistinguishable: same `file`, same `node`,
same Figma `version`, different era of our own code, and nothing in the row says so.

**A picture painted rather than rendered.** `designSource` selects `fileDesignSource`, whose
`shoot` is `paintedShoot` — a local painter that substitutes its own font and silently drops shapes
it cannot outline. Its output is written as a `design`-role asset, the same role a Figma render
gets. A lane measured 14–15px card gaps against a page's 20px and reported a departure; the
difference was its own painter's font. Figma's own render of that node differs from the painted one
by 93,351 pixels. Nothing in the asset row says which of the two it is.

**One store, two doors, two worktrees.** The store is shared across every worktree on the machine.
A lane that set `designSource` in its own config wrote painted assets into the same store a session
on another branch was reading as evidence. I then relayed that lane's "every crop is a local
painting" across runs it did not cover, because neither of us could tell the runs apart from the
data. Run 112 was a real REST render; runs 113–117 were paintings; the rows look identical.

Each failure has the same shape: a reader takes a row at face value, cannot see what produced it,
and reasons confidently from it. The data was never wrong. It was unattributed.

## What a row would have to carry

Three facts, and they are not the same fact:

- **which code** read or cut it — a commit, and whether the tree was dirty, exactly as `runs`
  already records in `code_commit` / `code_dirty`.
- **which door** answered — the plugin already names them: `FIGMA_DESKTOP_DOOR`, `FIGMA_MCP_DOOR`,
  `FIGMA_REST_DOOR`, `BROWSER_DOOR`, `DESIGN_FILE_DOOR`. These are strings the code passes around
  today and throws away at the point of writing.
- **what that door can and cannot do** — a painted picture is not a lesser render, it is a
  different kind of artefact. `DESIGN_FILE_DOOR` substitutes fonts and drops shapes. That is a
  property of the door, so it can be derived from it rather than stored per row.

A `designs` row wants the first two. An `assets` row wants the second, inherited from the read that
produced the picture. `images` holds content-addressed bytes shared by many rows and should carry
nothing: two identical crops are identical whatever made them, and attribution belongs to the row
that points at the bytes, not the bytes.

## What it must change at the reading end

A column nobody reads is not a fix. The three places a reader meets this data:

- **the overlay's picture.** A crop from a painter is shown today with the same chips as a Figma
  render. It should say which it is, in the words the plugin already uses for doors.
- **`design_query`.** The tool answers rows; the rows should carry the door, so a reader auditing a
  run can tell a painted crop from a rendered one without reading the engine's logs.
- **`design_check`'s own answer.** A document read by code older than the current build is the case
  that cost the most time. The answer already carries `pairing` with `stored`, `unaged` and
  `unvouched` — `unvouched` exists for exactly this shape, _"the code that settled the pairing is
  not the code this call runs"_. The design document wants the same treatment, and it may be that
  extending `pairing`'s vocabulary is the whole fix rather than new columns.

That last point is the open question of this spec and it should be settled before any migration:
**`runs` already records the code, and `pairing` already reports when the running code is not the
code that settled it.** If a `designs` row can be joined to the run that wrote it, the code half may
need no new column at all — only the door half is genuinely missing. Whoever picks this up should
answer that before adding anything.

## What is deliberately not here

- No change to what any door produces. The painter is a legitimate offline capability and this does
  not propose removing or gating it.
- No refusal on a stale document. Making a door failure refuse rather than fall through is a
  separate decision with its own blast radius; this is only about saying what happened.
- No migration plan. v0, no external users, and a re-read rewrites the rows that matter — but the
  cost of backfilling versus letting old rows answer "unknown" is a real choice and belongs with
  whoever builds it.

## How it would be judged

Replay the three failures against a build that has it:

- a document read before `dbbc00dd7e` is visibly a document read by a different build, and a run on
  it says so rather than answering `grew: nothing` in silence;
- a painted crop is visibly painted, in the overlay and in `design_query`;
- two runs from two worktrees are visibly from two doors.

If a reader could still reach any of the three wrong conclusions from the data alone, it is not
done.
