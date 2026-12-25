# The store read as one schema

Twelve tables grew through twenty lanes. This is the first reading of them as a database rather than as the
place each lane put what it needed. Every number below is measured against the only real recorded data this
project has — the live store at
`~/Library/Application Support/conciv/state/plugin-storage/0064*/store/mapping.db`, opened read-only through a
copy, never written to and never migrated in place.

## What the live store actually holds

Seven runs, five targets, three real routes against one real Figma file, 3.0 MB.

| table          | rows | bytes with indexes | per run                        |
| -------------- | ---- | ------------------ | ------------------------------ |
| `ballots`      | 4599 | 1.46 MB            | 657 rows, 318 B each           |
| `edges`        | 3953 | 0.53 MB            | 565 rows, 128 B each           |
| `observations` | 2847 | 0.46 MB            | 407 rows, 163 B each           |
| `objects`      | 2038 | 0.27 MB            | grows with new keys only       |
| `designs`      | 2    | 0.14 MB            | 67.8 kB of document per row    |
| `openings`     | 30   | 61 kB              | per file, rewritten in place   |
| `images`       | 24   | 2.0 MB on disk     | 281 kB                         |
| `runs`         | 7    | 4 kB               | one row                        |
| `settings`     | 2    | 8 kB               | deduplicated by content        |
| `readings`     | 0    | 4 kB               | landed after the last real run |
| `assets`       | 29   | 16 kB              | 23 of a run, 6 exports         |
| `targets`      | 5    | 8 kB               | —                              |

Edge kinds present: `com-dom` 643, `com-src` 643, `dom-cssom` 643, `dom-dom` 133, `fom-com` 274, `fom-dom` 904,
`fom-src` 713. Object models: `fom` 559, `com` 472, `dom` 449, `cssom` 449, `src` 109.

## Fixed in this lane

### 1. `objects` is the identity spine, and no longer claims a target

`object_id` is a digest whose inputs are chosen **per model**: `src` is scoped by project, every other model by
project, route and design ref. The table nonetheless declared `PRIMARY KEY (target_id, model, key)` beside
`UNIQUE (object_id)`, so a `src` node seen from two routes resolved to one `object_id`, the unique index made the
first writer the owner, and `target_id` recorded whichever target happened to mint it first.

Measured on the live store:

- 10 object rows whose `target_id` contradicts every edge naming them.
- 104 `com-src` edges whose right-hand object row belongs to a different target than the edge.
- 25 `src` sightings filed under a target that did not take them, so
  `design_query from: 'observations'` on one route answered with another route's sightings.

`objects` now holds `(object_id PRIMARY KEY, model, key, first_seen, last_seen)` and nothing else. A sighting's
target comes from its revision, which is where it was always recorded: `observations.revision → runs.target_id`.
`readPrints` drops the target filter entirely, because a revision belongs to exactly one target.
`observationsWhere`, `newestCovering` and `observedRoutes` join `runs` instead of `objects`. The
`CHECKOUT_SCOPED` special case in the writer — two insert branches with two different conflict targets — is gone;
there is one branch, keyed on `object_id`.

This also unblocks the re-derivation the plan parks: `fom` by design, `dom` and `com` by route. Those scopes are
each coarser or finer than a target, so no single `target_id` column could have held them, and the table was the
reason they could not be added.

Migration `20261222094029_objects_are_the_identity_spine`, **hand-written, not as generated**. The generated SQL
opens with `PRAGMA foreign_keys=OFF`, which is a documented no-op inside a transaction, and
`drizzle-orm/sqlite-core/effect/session` runs every migration inside one transaction. `node:sqlite`'s
`DatabaseSync` enables foreign keys by default, so the generated rebuild fails at
`DROP TABLE objects` with `FOREIGN KEY constraint failed`; verified against a copy of the live store, and
`PRAGMA defer_foreign_keys=ON` does not save it, because `DROP TABLE` increments the deferred counter and
recreating the parent never decrements it. The order that works, and that was verified end to end on a copy:

1. create `__new_objects`, copy the five surviving columns, collapsing duplicates with `min(first_seen)` and
   `max(last_seen)`;
2. rebuild `observations` with its foreign key pointing at `__new_objects`, drop the old table, rename, recreate
   both of its indexes;
3. the same for `edges`, with its two checks and its unique index;
4. now that nothing references it, `DROP TABLE objects`;
5. `ALTER TABLE __new_objects RENAME TO objects`, which rewrites the two rebuilt tables' foreign-key clauses from
   `__new_objects` back to `objects` — the rewrite that defeats every other ordering is what makes this one work.

Verified on a copy of the live store: 2038 objects, 2847 observations, 3953 edges and `max(seq) = 3953` all
preserved, `sqlite_sequence` intact for `edges`, `pragma foreign_key_check` clean, and every index present.

### 2. Calibration counted the same ballot several times

`calibration` is the query the bench exists for. It left-joins `ballots` to `edges` on
`(target, revision, kind, left_key)` and totalled `count(ballots.seq)`. A design node already holds **several**
edges: the cover stage writes one anchor plus one carried edge per absorbed page node, and the live store has 112
`fom-dom` nodes with more than one row, up to 7. Each extra row multiplies that node's ballots.

Measured, target 1 revision 2, `fom-dom`: the `lost` band reported **288** ballots where **120** exist. The fix is
`countDistinct`. `pairs` was already distinct.

### 3. `designs` could hold two rows for one key, and its render lookup was unindexed

`version` is nullable and part of the primary key. SQLite does not apply `NOT NULL` to primary-key columns of a
rowid table, so `(file, node, NULL)` can repeat — exactly the row `keepCachedDesign` writes when the Figma version
call fails. A unique index on `(file, node, coalesce(version, ''))` closes it, the same trick `edges_pair` already
uses for a nullable right-hand side.

The image sweep's reachability test joins `designs` on `(file, render)`, and `render` was in no index: the plan
searched by `file` and filtered. `designs_render` makes it a covering search. At 67.8 kB of document per row that
matters before the row count does.

### 4. `observations` can be read by revision

`PRIMARY KEY (object_id, revision)` cannot be searched by revision alone, so "every sighting of this run" — the
read behind carry-over, retention and any replay — scanned. `observations_revision` makes it a search, and it is
what keeps the readers above indexed after change 1.

## Query plans, before and after

Measured with `EXPLAIN QUERY PLAN` on the live store and on the migrated copy.

| query                            | before                                                       | after                                               |
| -------------------------------- | ------------------------------------------------------------ | --------------------------------------------------- |
| `edgesWhere`                     | `edges_pair (target_id=?)`, two object lookups               | unchanged                                           |
| `ballotsWhere`                   | `ballots_pair (target_id=?)`                                 | unchanged                                           |
| `runsWhere`                      | `runs_target`, settings by key                               | unchanged                                           |
| `observationsWhere`              | `objects_pk (target_id=?)` then PK per object                | `runs_target` then `observations_revision`          |
| `observationsWhere` with `width` | `objects_pk` then `observations_width`                       | `runs_target` then `observations_revision`          |
| `newestCovering`                 | covering `observations_width`, temp b-tree                   | `runs_target`, `observations_revision`, temp b-tree |
| `readPrints`                     | `objects_pk` then PK per object                              | `observations_revision` then object by id           |
| `observedRoutes`                 | `targets_ref`, `objects_pk (target,model)`                   | `objects_model (model=?)`, PK, rowids               |
| `assetsWhere`                    | covering `runs_target`, `assets_of_run`, image by digest     | unchanged                                           |
| `readRecordedReading`            | covering `targets_ref`, covering `runs_target`, rowid        | unchanged                                           |
| `calibration`                    | `edges_pair (target,revision,kind)`, covering `ballots_pair` | unchanged                                           |
| image reachability               | `SCAN images`, `designs` by `file`                           | `SCAN images`, covering `designs_render`            |

Nothing in the product scans a table today except the image sweep, which scans `images` by design: it is a
whole-table decision, and at 24 rows and a 512 MB ceiling the scan is the cheap half of the work.

What is **not** index-covered, and is not a plan problem but an architecture one: `where`, `grep`, `sort`, `limit`
and `cursor` are all applied in JavaScript. `selected()` loads every row of the target, filters with CEL in
process, sorts in process and slices in process. `limit: 10` on a target with 3953 edges reads 3953 rows. That is
correct and it is cheap at today's sizes; at a month of runs (below) it is 100 000 rows read to answer a
ten-row question. The predicate language was chosen to be CEL rather than SQL deliberately, so the fix is not
"compile CEL to SQL" but "push the window SQL can express — `revision`, `since`, `until`, `kind`, `limit` — into
the statement and let CEL filter what is left". `kind` and `limit` are the two that pay.

## Normalisation: what is justified and what hides a relation

**Justified.**

- `readings.measured` as JSON. A measurement is a document: it is written whole, read whole, and never queried
  into. It also carries the only check constraint in the schema that keeps two columns in step.
- `openings.keys` as JSON. Read and written whole per file, by the spec's own statement, and never asked a
  question.
- `designs.document` as JSON. A cache of what Figma said, keyed by version, replaced wholesale.
- `settings` as a wide row with a 26-column content index. This looks like the worst table in the schema and is
  one of the soundest. `settings_id` is `mintFingerprint(content)`, a 64-bit pair of FNV-style folds — a cache-grade
  hash, not a signature. The content index is what turns a collision into a loud failure (`onConflictDoNothing`
  leaves the other row, the content lookup finds nothing, the write fails with "the settings row was not written")
  instead of silently attributing a run to tolerances it never used. Do not drop it to save a page.
- `edges.reason_detail` as JSON. `DETAIL_OF_REASON` keeps it non-null for exactly two of six reasons — `name` and
  `carried` — and the live store agrees exactly: 394 carried and 280 name rows carry detail, the other 2566 are
  null. The shapes behind the two differ, and nothing queries into them.
- One `observations` table for five models rather than five tables. The read is always "every sighting of this
  revision"; splitting it would turn one search into five.

**Not justified.**

- `ballots.left_key` and `candidate_key` as text, where `edges` carries object references. The same node is a text
  key in one table and a digest in the other, which is why `calibration` has to join `objects` to recover a key
  before it can join `ballots` — and why that join over-counted. 283 kB of the live store is duplicated key text.
  This is the one denormalisation with a measured defect behind it. It is **not fixed here**: see the proposal.
- `observations.appearance` as an opaque string. It is the computed paint of a `dom` node, and the spec's own
  `dom-cssom` section says the attribution of a painted pixel to the rule that painted it is what `appearance`
  cannot be. Today it is a string nothing can ask a question of.
- `runs` carries six counts (`deltas*`, `scored*`) that a later `scored()` writes, and nothing records **that**
  they were written together. The constraint is already true in all seven live rows; it is unenforced.

## Keys and cardinality: what a many-to-one `fom-src` breaks

The brief's premise is that `edges` is written as though each right-hand object is claimed at most once. **That is
already false in the live store**, and the index never required it:

| kind      | max left nodes per right object | right objects claimed more than once |
| --------- | ------------------------------- | ------------------------------------ |
| `com-src` | 22                              | 125                                  |
| `fom-com` | 22                              | 31                                   |
| `fom-dom` | 15                              | 138                                  |
| `dom-dom` | 8                               | 19                                   |
| `fom-src` | 1                               | 0                                    |

`edges_pair` is unique on `(target, revision, kind, left_object, coalesce(right_object, ''))`. Fan-out on the right
is unconstrained, which is correct per the spec's fan-out requirement, and `fom-src` becoming many-to-one needs
**no index change at all**.

What a projection does break is the other direction, and it is already strained. These readers key a node by
`kind|left_key` alone and assume one row there:

- `rows.ts` `votedNodes` and `readBallots` — a node's ballots are attributed by `kind|left`, so every edge at that
  node reads the same ballot list.
- `mapping-store.ts` `mappingOfRows` — the `cast` and `voted` maps are keyed `kind|leftKey`.
- `calibration`'s join — the over-count fixed above.

The live store already has 112 `fom-dom` nodes and 21 `fom-com` nodes with several edge rows, from the cover
stage. A carried `fom-src` projection adds one more producer of the same shape. The index allows it; the readers
divide the evidence wrong. The ballot attribution should be keyed by the **edge**, which is the proposal below.

One further uniqueness assumption worth naming because it reads as a constraint and is not one: `assets_of_run` is
unique on `(run, region, role)` and `assets_exported` on `(file, node, render, scale)`. Every export row has
`run` and `region` null, and every run row has all four export columns null, and SQLite treats nulls in a unique
index as distinct — so each index is inert for the rows the other names. They work, by accident of which columns
are null. They should be partial indexes with the `WHERE` that says so; a partial index also has to be named in
the `ON CONFLICT` target, which is why this is a proposal and not a fix.

## Nullable semantics

The rule is that a thing which says "unknown" must not be shaped like a thing that says something. Measured per
model, `observations` has block structure:

| model   | rows | no box  | no text | no fingerprint | no appearance | no unit | no name |
| ------- | ---- | ------- | ------- | -------------- | ------------- | ------- | ------- |
| `dom`   | 643  | 0       | 317     | 0              | 0             | 515     | 0       |
| `fom`   | 713  | 0       | 515     | 0              | **713**       | 713     | 0       |
| `com`   | 674  | **674** | 674     | 674            | 674           | 674     | 31      |
| `cssom` | 643  | **643** | 643     | 643            | 643           | 643     | 643     |
| `src`   | 174  | **174** | 174     | 174            | 174           | 174     | 174     |

1491 of 2847 sightings — 52% — are `cssom`, `src` and `com` anchors that carry nothing but their revision and a
timestamp. For those models every payload column is **not applicable**; for `dom` and `fom` the same null means
**unread**. Two meanings share each column, and a reader can only tell them apart by joining `objects` for the
model. That is the schema's largest honesty defect and it is a shape change, not a column change — proposal below.

Where the discipline is right: `readings` has
`CHECK ((measured is null) = (reclaimed is not null))`, which makes "reclaimed" a state rather than an absence,
exactly as the retention section requires. `assets` has three checks of the same family. `edges` has
`edges_cover` and `edges_shape`.

Where it is missing, with the invariant verified true on all live rows:

- `edges`: `refused_tests`, `refused_confidence`, `refused_margin` are all-or-none (3936 of 3953 rows null on all
  three, 17 non-null on all three, zero mismatches), and `refusalOfRow` reads them that way. Unenforced.
- `edges`: `moved_from` and `moved_why` are a pair (zero mismatches live), and `edgeOfRow` reads them that way.
  Unenforced.
- `runs`: the six scoring columns are written together by `scored()` and read as a group. Unenforced.
- `runs.width_probes` is nullable to mean "no boundary search ran", which is right, and nothing distinguishes it
  from a search that read zero widths. All seven live rows carry a value, so the case has never occurred.

All three checks are already true and each needs a table rebuild to add. `edges` was rebuilt in this lane's
migration and **the checks were deliberately not added to it**: the rebuild had to reproduce the table exactly so
that a failure could only come from the reordering, not from a new constraint. They are a one-statement follow-up
on the next `edges` or `runs` rebuild.

## The questions people actually ask

| question                                         | answerable in one query?                                                                                                                                                            |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| which component does this Figma node render from | **yes** — `from: 'edges'`, `where kind == "fom-src"`, read `rightKey`                                                                                                               |
| which design nodes render from this component    | **yes** — the same with `rightKey == "..."`; the fan-out needs no change                                                                                                            |
| why was this pair chosen                         | **no** — the edge is one query and its ballots another, joined by the caller on `leftKey`, and with several edges at a node the caller cannot tell which edge the ballots belong to |
| what changed between two runs of the same target | **no** — `MappingStore.moved` computes it and **no tool and no product caller reaches it**; only tests do                                                                           |
| which runs used a given strategy or tolerance    | **only within one route** — `QueryInputSchema.route` is required and `scope()` resolves exactly one target, so "every run that used `gumtree`" cannot be asked                      |
| at margin 0.05–0.1, what share of pairs matched  | **no** — `MappingStore.calibration` computes it and reaches no tool either                                                                                                          |

Two complete store reads, `moved` and `calibration`, are built, correct (one of them now) and unwired. Per this
project's own rule, unused here means unwired, and the job is to wire them: `from: 'changes'` and
`from: 'bands'`, or a `compare` argument on the query tool. The query surface also omits `designs`, `settings`,
`readings`, `openings`, `objects` and `targets` entirely; `settings` is reachable only flattened into a `runs`
row, and the others not at all.

## Retention, with real numbers

Marginal cost of one run, measured per row from `dbstat` on the migrated copy: 657 ballots at 318 B, 565 edges at
128 B, 407 observations at 163 B — **340 kB per run in the database**, plus **281 kB per run of images on disk**.

- 30 daily runs on one route: **9.9 MB** of database.
- 30 days across the live store's five targets: **49.7 MB** of database, **91 MB** with images.
- The same at one run per hour on five targets: 1.2 GB of database a month.

What the sweep reaches: `images` by reachability with a grace period and a byte ceiling, `readings` the same way.
What grows and **nothing sweeps**: `ballots` (the largest table, 48% of the database), `observations`, `edges`,
`runs`, `objects`, `designs` (67.8 kB a version) and `openings`. The retention section of the spec states a policy
per table for all of these and none of it is built. At today's rates `ballots` alone passes 100 MB in a year of
daily runs on five routes.

One concrete defect in what **is** built: `sweepReadings` and `sweepImages` share `MEASURED_RETENTION`, so the
ceiling for JSON intervals and the ceiling for PNG bytes are the same 512 MB constant. A reading will never reach
it; only unreachability will ever take one. The two sweeps need two `Retention` values, which is a one-line change
in whichever lane next touches retention.

## Does the store hold what the algorithms need?

The test applied: can the algorithm's inputs and outputs be written and asked for without changing what an
already-stored row means?

### §1.6 PRANK — supported for the part that matters, needs a shape for the rest

PRANK's storage lesson is already honoured: an insertion once explained must not be re-penalised, and the wrapper
explanation is a stored reason on the edge (`reason = 'carried'`, `reason_detail`, `wrapper_open_cost` and
`wrapper_extend_cost` on `settings`). A later run reads it rather than charging again. **Supported today.**

What PRANK proper adds is an ancestral-sequence state carried between iterations — per-node posterior indel
state, not a score. There is nowhere to put it: `edges` holds one row per standing, keyed by the pair, with no
room for a per-node, per-iteration vector. **Needs a shape the store does not have**: a `run_state` table keyed by
`(revision, model, key, stage)` with a JSON payload, written by the stage and read by the next iteration. That is
additive and collides with nothing.

### §1.8 HOG levels — needs a column, and the column is cheap

Hierarchical orthologous groups want one identity per ancestral level. The spec cut the `level` column with a
reason that still holds: a container pair is a property of the nodes, and once a node row carries its parent,
"which pair does this sit under" is a join. `observations.parent_key` carries it, and `edges.cover_id` and
`cover_level` already carry the one decision's grouping. So a query at a chosen level is a recursive join over
`parent_key` — expressible, but SQLite recursive CTEs are not reachable through the CEL surface, and
`observations.parent_key` is **not indexed**, so the join is a scan per level.

**Supported with an index**: `observations (revision, parent_key)` turns "the children of this node in this
revision" into a search. That is the one index HOG levels need and it is not in this lane because nothing asks for
it yet; adding it is one line when the first level query is written.

### Ballots, and whether a feature matcher needs its features as rows

`ballots.terms` is a JSON object of named contributions, and `score` is their total. For the matchers registered
today — Dice, Fellegi-Sunter levels, Winkler frequency, NGWD, IoU — a term is a measured ratio per named feature
and the set of names is small and fixed per strategy. JSON is right for that: the terms are read back whole to
rebuild a `Score` and nothing asks "which pairs scored above 0.4 on the text term".

It stops being right the moment a question is asked **across** candidates on one feature, which is exactly what
calibration is for: "at margin 0.05–0.1, what share matched" is the scalar version, and the per-feature version —
"which feature's agreement predicts a real pair on this page" — is the thing the spec says must be measured rather
than chosen. That cannot be asked of a JSON column without scanning and parsing every row. **Needs rows**: a
`ballot_terms (ballot_seq, term, value)` table, or a generated column per term, written beside the JSON rather
than instead of it. 4599 live ballots × the terms each carries is the size to decide on; at today's 586 kB of
`terms` text, a term table is roughly the same size again.

A rank rather than a score is the case the spec already decided and accepted: a second-best solution "would have
to enter the edges' unique index, which is a table rebuild, though the rows keep their meaning". After this
lane's migration that rebuild is a known, tested procedure rather than an unknown one.

A histogram — the vote bins behind `modal-centre-offset` and `voted-centre-offset` — is **not stored at all**.
The frame shift those stages conclude reaches no row: `settings` records which nearness strategy ran, and nothing
records what it voted. A page whose vote was thin and a page whose vote was decisive are indistinguishable after
the fact. **Needs a shape**: the same `run_state` table, or a `votes (revision, stage, bin, weight)` table if the
bins are to be queried.

### The score, and its missing gold half

`readRunScore` multiplies `decided` — the share of standings that matched — by `agreed`, the share of verdicts
honoured. Both halves are computable from rows in the store today: `runs.pairs_*` and `runs.deltas_*` hold exactly
those counts, which is why `scored()` writes them onto the run. `writtenRate` prints `unscored` for a null, and a
null arises when the denominator is zero, not when a gold link is missing.

What is genuinely missing is a **gold link**, against which a prediction could be scored rather than self-reported.
Och and Ney's sure/possible sets are, per the spec, `matched` and `tentative` — but those are the matcher's own
output. A real score needs a second opinion on the same pair, recorded independently:

**Needs a shape.** A `gold (target, kind, left_key, right_key, relation, source, at)` table, where `source` names
who said so — a human annotation, another checkout's conclusion, a prior release. It cannot live in `edges`:
`edges` is keyed by revision, a gold link is not, and overloading `reason = 'declared'` would make a judgment
indistinguishable from a stamp. With that table, precision and recall over sure/possible are a `GROUP BY`, and
the corpus stays for judging rather than fitting, which is the property the spec is protecting.

### The `checkouts` table

Specced in full at "One store, per checkout, and a design is nobody's", unbuilt. It would hold
`(id, path, repo, parent, created, last_seen, state)` — the stable facts about a working copy — while the branch,
the head commit and whether the tree was dirty go on `runs`, because a checkout's branch describes today rather
than the run being quoted. `targets` becomes unique on `(checkout, route, design_file, design_node)` and `runs`
carries a checkout of its own so a run stays attributable after its target is reclaimed. Nothing else carries one.

Today `project` is an **absolute directory string**, repeated on `targets` and `openings`, and it is what the live
store proves is wrong: the five targets are three different worktrees of the same repository, each having re-read
the same Figma file into the same `designs` rows and each having built its own `objects` for the same source
components. What `checkouts` unblocks: a fresh worktree seeding from its parent instead of cold-starting; one lane
asking what another branch concluded; honest attribution of a run to a dirty tree; and retention that can make a
checkout dormant when its path is gone without deleting the runs anyone would quote.

It is a prerequisite for the score above, not merely adjacent to it: "another checkout's conclusion" is the
cheapest gold source this project has, and it needs a checkout to be a row before a link can name one.

After this lane, `objects` no longer stands in the way — it hangs off nothing, so adding a checkout to `targets`
and `runs` does not reach it.

### Stage-level replay

The two ends are replayable from the store: `designs` holds what Figma said and `readings` holds what the page
said. An intermediate stage is **a code question with one store question inside it**.

The code half: a stage is only replayable if it is a pure `Machine<In, Out>` and its input is reconstructible. The
eleven empty `*-machine.ts` contracts were deleted, the implementations live inside Effect services, and no
reconstruction exists. Nothing in the schema fixes that.

The store half: the inputs of the middle stages are largely rows already — `observations` for the trees,
`edges` and `ballots` for what pairing concluded, `settings` for every knob. What is **not** stored is the state
each stage passed to the next that was neither an input nor a conclusion: the vote bins above, the solver's dual
potentials, the band's per-test outcome before refusal (`refused_tests` records the refusal, not the tests that
passed). So: **supported with a table** — one `run_state (revision, stage, hash, payload)` row per stage per run,
written by the stage, with `hash` the stage's own input digest so a replay can prove it is replaying the same
thing. That single table covers PRANK's carried state, the histograms and the solver state at once, which is why
it is the one addition worth making rather than three.

### Object-id re-derivation per model

`fom` by design, `dom` and `com` by route, `src` by project. Before this lane the schema did not support it:
`PRIMARY KEY (target_id, model, key)` asserts one scope for every model, and `src` already contradicted it in the
live data. After this lane the schema is indifferent to the scope, because identity is the digest and nothing else
claims otherwise. The remaining work is entirely in `objects.ts`: `dom` and `com` drop the design ref from their
digest inputs, `fom` drops the route.

What breaks if it is done without this lane's change — and what was breaking — is in the measurements above: the
unique index makes the first target the owner and every target-filtered read answers with another route's rows.

## Proposals, not committed, with the migration sketched

Four lanes are in flight and two touch the store; each of these is written to be landed alone.

### A. Ballots reference objects, like edges do

**Why.** The same node is a digest in `edges` and text in `ballots`, so joining them needs `objects` in between,
and the join over-counts when a node holds several edges. A ballot should also name the **edge** it was cast
under, not the node, so a carried projection divides its evidence correctly.

**Migration.** `ballots` needs a rebuild — a new unique index and two foreign keys — which is now a tested
procedure: create `__new_ballots` with `left_object`, `candidate_object` and a nullable `edge_seq`, copy,
drop, rename, recreate `ballots_pair` over the object columns.

**The risk, named.** The backfill cannot be done in SQL. `object_id` is a digest of the project, route, design ref,
model and key, and SQLite cannot compute it. The live store's 4599 ballots would have to carry null object
references, which is precisely a null that lies — "written before the column existed" wearing the shape of
"unknown". The honest options are: re-record the seven runs (they are reproducible from `designs` plus the browser,
at the cost of the real page and the real Figma file being read again), or keep `left_key` beside the new column so
the old rows stay readable and the new ones stay joinable. The second is a back-compat shim and this project
forbids those. **Recommendation: do it in the same lane that re-records the corpus against real designs**, which
the plan already schedules, and take the re-record as the migration.

### B. An anchor sighting is not an observation

**Why.** 52% of `observations` rows carry nothing but a revision, and for those models every payload null means
"not applicable" while the same null on a `dom` row means "unread". A reader cannot tell them apart without
joining `objects` for the model.

**Migration.** Split into `sightings (object_id, revision, at)` — every model, the presence record — and keep the
payload columns in `observations` for the models that have one. Rebuild, copy with a `WHERE` on the model joined
from `objects`, which **is** expressible in SQL because the model is a stored column, so the live store carries
forward intact.

**The risk, named.** Every reader of `observations` becomes a reader of two tables, and the carry-over path is the
hottest read in the plugin. `dxspine` writes `unit_key` on `observations` right now. This is the change to make
after that lane lands, not beside it.

### C. The three check constraints

`edges_refused`, `edges_moved` and `runs_scored`, each encoding an invariant verified true on every live row.
Each needs a table rebuild. Fold them into the next rebuild either table takes rather than paying for a rebuild to
add a constraint.

### D. Partial unique indexes on `assets`

`assets_of_run` and `assets_exported` should carry `WHERE run IS NOT NULL` and `WHERE file IS NOT NULL`. Drizzle's
`onConflictDoUpdate` must then name the same predicate in its conflict target, so the schema change and the writer
change land together or the upsert stops matching an index.

### E. Push the SQL-expressible window into SQL

`kind` and `limit` are the two filters that pay, and both are expressible. `where` stays CEL.

## What was not done, and why

- **The migration chain was not squashed.** Twenty-eight migrations across four days is exactly the accretion the
  scope change invites squashing, and squashing **would strand the live store**: `migrate` keys applied migrations
  by hash in `__drizzle_migrations`, so a squashed chain shares no hash with what the live database has applied
  and would re-run `init` against populated tables. The chain is append-only for as long as that database is the
  only real data this project has.
- **`project` was not replaced by a checkout.** It is the right change and it reaches `targets`, `openings`,
  every object id and the whole settle path. It is a lane, not a corner of one.
- **`ballots` was not re-keyed** — proposal A, because the backfill is not expressible in SQL and the alternative
  is a lying null.
- **`observations` was not split** — proposal B, because `dxspine` is writing to that table now.
- **The check constraints were not folded into this lane's rebuild** — proposal C, so that a failure of the
  rebuild could only mean the reordering was wrong.
