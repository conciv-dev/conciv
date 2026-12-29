# `declared` answers for the design the call named

The fourteenth measurement of the design-pairing instrument, and the first that measures a divergence
an earlier lane read off the code and deliberately left. It follows
`docs/design-a-row-names-the-design-that-owes-it-2026-12-29.md` (#1887), which made the answer a
relation and stated this in `absences.md`:

> The stamper itself folds **every** design of **every** observed route together before deciding what
> to write (`settledFoms`, `src/identity/stamper.ts`), so a `corroborated` row still does not promise
> that the pass agreed with a design this call did not name.

## The verdict, first

**It is real, and it is a silence rather than a wrong row.** `declared` planned from the called
design's own mapping while the stamp pass planned from the fold over every design of every observed
route, so a design node that lost its one source place to a sibling design was in neither
`unclaimed` nor anywhere else in the answer: the reader was told nothing where the pass had refused.
Measured live, a call naming the Features design alone on `/features` answered 19 rows while 19 of its
own nodes were refused unreported, beside a page carrying no `data-conciv-fom` at all.

**The fix is one plan.** `declared` now stands on the plan the pass writes from, so a row answers for
the design the call named against what the pass actually did.

**The cost is `unclaimed` rows a single-design call did not carry before**, one per contested node,
naming in `why` that the node contesting the place can belong to a design the call did not name. On
the playground that is +19 rows on `/features` (both frames), +1 on `/team`, and +0 on `/hero`, which
holds one design.

## Measured on the stored corpus

The store was copied with `sqlite3 ".backup"` first, because it grows while other lanes write:
the snapshot is `/tmp/declared-measure/mapping.db`, **cutoff revision 811**, 787 runs, 71 projects.
For each project the newest revision of each (route, design) was read through the real
`MappingStore`, and `planFoms` was run twice over it: once over that design alone, which is what
`declared` answered, and once over every design of every observed route of that project, which is
what the stamp pass writes from.

```
design frames (route, design)                            219
frames whose two plans differ                            106
sites the design-alone plan names and the fold does not  1133
  of them contested by a design of the same route        1125
  contested by designs of this and another route           8
  contested only across routes                             0
  uncontested                                              0
refusal the fold gives every one of those 1133 nodes     node-shared
frames on a single-design route whose plans differ         0
```

Two further rows differ in which band refusal they carry (`not-equivalent` against `tentative`); both
are an artifact of attributing a refusal by its design and page key, which two frames of one route can
share, and neither is a plan difference.

So the divergence is not a corner: half of the corpus's frames carry it, and every instance of it is
one design node losing the single place the pass writes to a node of another design.

## Measured live

One headless authorised page at 1440x1000, `tab_e8d5666a-fca6-43f3-8064-f68d96e57c65`, the playground
served at `http://localhost:3053` from this worktree, every call with `document: null` and
`limit: 1000`. Both designs of each route were paired first, from the design the store held
(`read: "stored"`), so no Figma call was made.

Before and after were read **against the same stamped page**: the base source was restored and the dev
server restarted for the before column, because a stamp arrives in the DOM only on the load after the
pass runs, and #1887's lane lost a run to exactly that confound.

### `/features`, two Features frames remembered, a call naming one

The page carries 38 stamped sites and **no `data-conciv-fom`**: each frame's own plan names 19 sites
and the fold refuses all 19, because the sibling frame names its own node at every one of them —
`2570:1747` at `src/routes/features.tsx:48:7` against `2570:1746`'s `2288:52`, and so on down the
grid.

```
declared, call naming       before (base)                     after
2570:1747 alone             19 rows                           38 rows
                            place-shared 13                   place-shared 13
                            not-equivalent 4                  not-equivalent 4
                            no-source-place 2                 no-source-place 2
                            —                                 node-shared 19
2570:1746 alone             17 rows                           36 rows
                            place-shared 14, not-equiv 2,     the same 17, plus
                            no-source-place 1                 node-shared 19
```

Before, nothing in the answer accounted for a page with no claim on it. After, every one of the 38
stamped sites is accounted for.

### `/team`, the sibling takes one node of six

The Team design alone plans six nodes. The page carries five of them —
`2683:1097`, `2652:3040`, `2682:18885`, `2682:18886`, `2682:18899` — and carries nothing at
`src/routes/team.tsx:99:13`, where the frame's `2785:1712` and the sibling frame's `2785:1710` both
name the place.

```
declared, 2683:1097 alone   before            after
rows                        69                70
corroborated                5                 5
unclaimed                   64                65
  node-shared               0                 1
the row for 2785:1712       none              unclaimed / node-shared at src/routes/team.tsx:99:13
```

The five written ids are the same five under both builds, which is the seat check on a route where a
contest exists: the pass wrote exactly what it wrote before.

### `/hero`, the control

`/hero` holds one design in this project, so the two plans cannot differ, and the fold over the other
routes took nothing from it either:

```
2262:8795 alone    before            after
planned sites      41                41
written ids        —                 41 on the page
unclaimed          79                79
  not-equivalent   69                69
  place-shared     10                10
  node-shared      0                 0
```

The `corroborated` count moved from 0 to 41 between the two columns, and that is the page's own ids
arriving, not the change: the 41 were planned under both builds and the `unclaimed` composition is
identical.

## The stamp pass

Nothing in what the pass decides changed. `settledFoms` moved out of `src/identity/stamper.ts` into
`src/identity/settled-plan.ts` as `settledMappings`, which answers the mappings rather than the folded
map, and the stamper now folds them itself with the same `fomsBySite`. Pairs changed: none. Seats
gained or lost: none — measured as the same five ids on `/team` and the same 41 on `/hero` under both
builds. `declared` rows added: +19, +19, +1, +0 on the four calls above; removed: none.

`design_get` reads the fold through `settledMappings(store)` and then, per frame, `planAgainst`, which
keeps the frame's own rows: the planned entries whose node that frame's mapping names, and that
mapping's refusals read against the shared plan. The call's own frames are folded in beside the
store's observed routes, so a route the store has not observed yet is not reported as a contest it is
not in.

## What this did not touch

- **`overclaimed`** still answers only over the designs of the call, so a contest with a design the
  call did not name is visible in `declared` and not there. Naming the contesting frame on the row
  would need a column `overclaimed` already has for the other case, and is a second change.
- **`unsent` per frame**, still the pool, as #1887 left it.
- **The two reason flips in the corpus count**, which are an artifact of the measurement's
  attribution and not of the product.

## Would an invariant have caught it

An `unclaimed` row is the product's own answer to "why is this node not claimed", so the invariant
that would have caught it is the one this lane measured: _every design node a call's own plan names is
either claimed on the page or carries a row saying why not_. It cannot be a schema refinement, because
the shape cannot see the fold; it is the live check above, and the unit test in
`test/unit/claim-says-why.unit.test.ts` pins the mechanism — a second design naming the one planned
place leaves the pass nothing to write, and the design the call named answers for it with a
`node-shared` row.

## The calls, in order

1. `pnpm install`; branch clean at `153ee94b0c`.
2. `sqlite3 ".backup"` of the plugin store, then the corpus measurement over the copy, through the
   real `MappingStore` layer.
3. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3053`,
   then `node packages/cli/dist/bin.js auth link http://localhost:3053/features --json` and a
   Playwright persistent profile at `/tmp/declared-measure/profile` holding one 1440x1000 page.
4. Both frames paired on `/features`, `/team` and one on `/hero`; the store read again to name each
   plan.
5. The source changed, the server restarted, the three routes read again.
6. The source reverted to `153ee94b0c`, the server restarted a third time, the three routes read on
   the same stamped pages for the before column; then restored and restarted a fourth time to confirm
   the after column reproduces.
