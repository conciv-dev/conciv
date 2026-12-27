# A row names what made it

The store records what was produced and rarely what produced it. Three times in one day that gap
turned correct data into a confident wrong conclusion, twice by me and once by a lane. This states
the problem, what is verified, and what a row would have to carry for none of the three to be
reachable.

A first draft of this spec carried two factual errors and left a question open that the code
already answers. Both were found in review. What follows is corrected, and every schema claim below
was read out of `src/store/store-schema.ts` rather than from a reading of the live database.

## The asymmetry, as the schema has it

```
runs:    … trace_id checkout branch head dirty  code_version code_commit code_dirty code_unread
designs: file node version render document reclaimed at
assets:  seq digest role run region file node render scale pictured_node reclaimed at
images:  digest bytes width height at reclaimed
```

A `runs` row names the commit of our code that produced it, whether that tree was dirty, and which
checkout it ran in (`store-schema.ts:155-198`). It is the one table that can answer "what made
you". The tables holding what a reader actually looks at — the document, the crop rows, the bytes —
answer nothing (`store-schema.ts:320-338`, `:340-374`, `:311-318`).

`designs.version` is **Figma's** version of the file, from its file-version endpoint
(`figma/figma-api.ts:317-321`). It does not move when our code changes, so it cannot tell a document
read by old code from one read by new.

## What it cost, three times, on 2026-12-27

**A document read before its reader understood it.** `dbbc00dd7e` taught the design door to read
`absoluteRenderBounds` into `ink` (`figma/figma-schema.ts:76-83`, `figma/fom-reader.ts:361-364`).
A document cached before it carries none. `design_check` reuses the stored document, so a run on
that document cut crops at the bounding box. I measured that, concluded a correct fix had not
fired, and sent it back.

Two qualifications the first draft got wrong. There is a unique index on
`(file, node, coalesce(version, ''))`, and `keepCachedDesign` deletes the matching row before
inserting (`store/design-cache.ts:138-150`), so two such rows cannot coexist. They are successive
states of one cache entry — which is worse, because **a successful reread destroys the earlier
evidence**. And missing ink does not imply every crop answers `grew: nothing`: effects and strokes
cause growth independently (`check/outside.ts:186-196`). It was true of that document, not of all.

**A picture painted rather than rendered.** `designSource` selects `fileDesignSource`, whose
`shoot` is `paintedShoot` — a local painter that substitutes fonts and cannot outline some shape
kinds. Its output is stored as a `design`-role asset, the same role a Figma render gets. A lane
measured card gaps against the page and reported a departure that was its own painter's font.
The painter does collect what it could not draw and which fonts it substituted
(`shots/painted-shots.ts:700-762`), so "silently drops shapes" was wrong: it is silent **to the
stored asset's reader**, not to the log.

**One store, two doors, two worktrees.** Storage is rooted in global plugin state, so one store
serves every worktree. Mapping queries are scoped by project directory
(`store/mapping-store.ts:127-143`) and runs do expose `checkout`, `branch` and `head`, so the runs
are distinguishable — what is missing is which door rendered their pictures. I relayed a lane's
"every crop is a local painting" across runs it did not cover, because the asset rows carry nothing
that separates them.

Each failure has the same shape: a reader takes a row at face value, cannot see what produced it,
and reasons confidently from it. The data was never wrong. It was unattributed.

## The question the first draft left open, now closed

That draft asked whether the code half needs any new column, given `runs` records `code_commit` and
`design_check`'s `pairing` already answers `unvouched` when the running code is not the code that
settled the pairing. It does, and three independent facts defeat the join:

- the document is cached immediately after `api.nodes` succeeds, before any pairing exists
  (`store/design-cache.ts:210-216`), and settlement can return without writing a run;
- several runs can consume one cached document, and a `design_check` can read a different document
  while reusing an existing pairing (`tools/design-check.ts:405-428`);
- `runs.design_hash` hashes node keys and fingerprints (`identity/hashes.ts:6-11`) while
  `designs.render` hashes the raw document (`figma/figma-api.ts:369-371`). Neither identifies a
  producer.

The counterexample that settles it: build A caches a document without render bounds; build B
settles a new pairing from it; build B runs `design_check`. The pairing truthfully answers
`stored`, because the pairing is B's. The document is still A's. **Extending the pairing vocabulary
cannot recover what the cache discarded.**

`served` is the right place instead. It already carries the document's door, freshness and age
(`model/tree.ts:59-65`), and it speaks for the document rather than for the pairing.

## Three events, not one fact

The first draft said an asset inherits its door from the read that produced the picture. That would
stamp confidently wrong provenance: the browser and cloud MCP doors can read a document and
explicitly decline to picture it (`figma/design-source.ts:106-119`), and the fallback machinery
then picks another door for the picture (`:280-316`). A browser document with a REST-rendered
picture is an ordinary supported outcome.

So attribution attaches to three separate events:

- **the document read** — which door answered and which reader format it produced;
- **the pairing settlement** — already covered by `runs.code_*`;
- **the picture production** — captured at the successful shooting boundary, because a successful
  `Exported` carries only `{shot}` and the door survives only on failure
  (`services/design-source.ts:8-19`).

`images` should carry nothing. Content-addressed bytes are identical whatever made them, and two
producers yielding one digest is a real case; attribution belongs to the row that points at the
bytes. That holds only if each **use** keeps its own attribution — findings store digests directly
(`store/findings.ts:44-51`), and named assets can be overwritten, so a digest alone cannot answer
which production event a historical finding relied on. Whether this promises provenance for the
currently retained asset or historical reproducibility is a choice, and the second costs much more.

A `difference` asset has two inputs and a comparison implementation; assigning it a Figma door
would be misleading. `page` assets have their own producer.

## One thing to fix with no migration at all

`design_query`'s run projection lists 56 fields including `checkout`, `branch`, `head` and `dirty`,
and **omits all four `code_*` columns** that exist in SQLite (`store/mapping-store.ts:403-465`,
`model/row.ts:187-199`). The code provenance is already recorded and simply not answered. That is
worth doing whatever is decided below.

## Open question

Does a reader need the exact producer build, or a **reader-format revision** that establishes
whether a document could contain the required facts? The latter avoids warning about unrelated
plugin changes, and is what the stale-document incident actually needed. The acceptance below asks
for the former; it may be more than is useful.

## What is deliberately not here

- No change to what any door produces. The painter is a legitimate offline capability.
- No refusal on a stale document. Making a door failure refuse rather than fall through is a
  separate decision with its own blast radius.
- No migration plan, and no backfill. A legacy row cannot recover its originating build; it can
  only answer `unknown`.

## How it would be judged

1. A current pairing consumes a document cached by older code, and the two statuses disagree
   visibly.
2. A browser or MCP document receives a REST picture, and both producers are named correctly.
3. Two producers yield identical PNG bytes, and each asset retains its own attribution.
4. A later check replaces a crop under an existing revision, and its provenance changes with its
   bytes — including when the bytes are identical.
5. A legacy document or asset answers `unknown` rather than guessing.

If a reader could still reach any of the three wrong conclusions from the data alone, it is not
done.
