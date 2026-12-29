# A run row is not removed after commit

The 266 rows naming a revision the store holds no run for were measured in
[An invariant holds over every stored run](design-an-invariant-holds-over-every-stored-run-2026-12-29.md)
(S2, [#1878](https://github.com/conciv-dev/conciv/pull/1878)) and left with the mechanism undetermined.
This run names the mechanism, reproduces it on a throwaway copy of the store, and establishes that no
product code can do it.

**Nothing in the store was deleted, moved or repaired by this lane.** Every measurement below is read from
`/tmp/runorphan/snap.db`, a `sqlite3 ".backup"` copy taken at **2026-12-30 00:05 local**, or from further
copies of it. The live store at
`~/Library/Application Support/conciv/state/plugin-storage/0064…/store/mapping.db` was opened read-only.

## The snapshot, and what it reproduces

`runs` holds **915 rows, ids 1 – 939**. The ids 1 – 939 missing from it are exactly:

```
180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,205,206,207,208,209,210,211,212,213
```

24 ids, two contiguous ranges, which reproduces the earlier lane's figure. The rows naming them:

| Table                                        | Rows naming a missing run | Revisions        |
| -------------------------------------------- | ------------------------: | ---------------- |
| `findings`                                   |                        40 | 205              |
| `unexplained`                                |                        12 | 205              |
| `assets`                                     |                       190 | 205              |
| `readings`                                   |                        24 | 180–194, 205–213 |
| `edges`, `ballots`, `culled`, `observations` |                         0 | —                |

266 rows, agreeing with S2 row for row at a snapshot 452 runs wider.

## Each missing revision kept exactly one row, and it is always a reading

A per-revision census over 150 – 240 is the measurement the mechanism falls out of. Every surviving
neighbour carries hundreds of `edges` and `observations`; every missing one carries one `readings` row and,
at 205, its findings and assets:

```
r    run_row  edges  obs  ballots  culled  readings  findings  assets
178  1        277    219  503      1004    1         118       115
179  1        278    221  503      1004    1         0         0
180  0        0      0    0        0       1         0         0
…
194  0        0      0    0        0       1         0         0
195  1        378    307  521      1102    1         0         0
…
204  1        475    440  1037     1048    1         0         0
205  0        0      0    0        0       1         40        190
…
213  0        0      0    0        0       1         0         0
214  1        378    307  521      1102    1         0         0
```

`write()` (`mapping-store.ts:941`) inserts `objects`, `settings`, `runs`, `observations`, `edges`,
`ballots`, `culled` and `readings` in **one** transaction, and `readings` is the **last** insert of it. So no
partial write can leave a reading without its run: the reading is only reachable through a run row the same
transaction already wrote. The run rows existed and were removed afterwards — which is what the brief
reasoned and this confirms.

## The two windows are two lanes, and both were wiping the store by hand

The `readings.at` of the orphans bounds when each missing run was written (local time; the earlier lane's
"2026-12-28 23:57:36" is the same instant in UTC):

- **180 – 194**: 2026-12-29 00:17:24 → 00:49:33, between run 179 (00:09:12) and run 195 (00:53:31).
- **205 – 213**: 2026-12-29 01:30:37 → 01:57:36, between run 204 (01:15:19) and run 214 (01:58:26).

`runs.checkout` puts each window inside one checkout's session (`checkouts.created` matches the first
orphan of each window to the second):

| Checkout                             | Branch                                    | Its runs | Gone    | Kept    |
| ------------------------------------ | ----------------------------------------- | -------- | ------- | ------- |
| `b666ddd4` fix-text-pairs-on-content | `fix/a-text-unit-pairs-on-what-it-says`   | 180–204  | 180–194 | 195–204 |
| `d352dc2c` fix-page-node-identity    | `fix/a-page-node-says-which-object-it-is` | 205–214  | 205–213 | 214     |

Both lanes' transcripts are on this machine, and both ran `sqlite3` against the shared store to force a
fresh pairing. The commands are quoted from
`~/.claude/projects/-Users-omri--herdr-worktrees-aidx-fix-page-node-identity/679edd02-…jsonl` and
`…-fix-text-pairs-on-content/2ee4048d-…jsonl`; their timestamps are UTC, two hours behind the run times
above.

**fix-page-node-identity**, nine times between 2026-12-28 23:35:55 and 23:57:59 UTC, described as "Delete
run 207 cache rows to force a re-pair" and "Clear my cached runs":

```sh
sqlite3 "$DB" "begin; delete from edges where revision=207; delete from ballots where revision=207;
 delete from culled where revision=207; delete from observations where revision=207;
 delete from runs where run_id=207; commit;"
```

The run ids it named across those nine calls are **207, 208, 205, 206, 209, 211, 210, 212, 213** — the
205–213 gap exactly, and the last call, naming 213, ran **23 seconds** after revision 213's reading was
written. It never names `readings`, `findings` or `assets`, which is why those survived.

**fix-text-pairs-on-content**, a script run seven times between 22:28:33 and 22:52:30 UTC:

```sh
delete from ballots where revision in (select run_id from runs where target_id in (…project…));
delete from culled      where revision in (…);
delete from observations where revision in (…);
delete from findings    where target_id in (…);
delete from unexplained where target_id in (…);
delete from readings    where target_id in (…);   # Error: no such column: target_id
delete from edges       where target_id in (…);
delete from runs        where target_id in (…);
delete from targets     where project = …;
```

`readings` has no `target_id` column — its key is `run_id` — so that one statement fails, the CLI prints the
error and **continues**, and the `delete from runs` two lines later succeeds. Its last run was 22:52:30 UTC
= 00:52:30 local; run 195, the first survivor of that window, was written at 00:53:31, **61 seconds** later.

## Reproduced, and the two conditions that make it possible

On `/tmp/runorphan/cli.db`, a throwaway copy, the same statement order against the target with the most
readings (188, 14 runs, 14 readings):

```
cli foreign_keys default: 0
Parse error near line 2: no such column: target_id
readings naming a missing run: 24  ->  38
```

Fourteen new orphans, from one wipe, in the exact shape the store holds. Two conditions, both measured:

1. **`sqlite3` does not enforce the references the schema states.** `pragma foreign_keys` reads `0` on a CLI
   connection, so `delete from runs` succeeds while findings, assets and readings still name those runs.
2. **One store file serves every checkout.** `find` over `~/Library/Application Support/conciv` returns one
   `mapping.db`, and `checkouts` holds **75 paths across 70 repos**. A wipe "scoped to my own project"
   is a write into every other lane's evidence, and the project filter is what made the `readings` statement
   necessary and wrong in the first place.

## The product cannot do this

`storeDbLayer` opens the store through `@effect/sql-sqlite-node`, which opens `node:sqlite`'s
`DatabaseSync` without `enableForeignKeyConstraints`, whose default is on. Measured against a writable copy
of the real store through that same driver:

```
foreign_keys = 1
DELETE of a run with children:          REFUSED -> FOREIGN KEY constraint failed
INSERT reading naming a missing run:    REFUSED -> FOREIGN KEY constraint failed
```

And nothing in `src` deletes a run or an edge: the only deletes are `keeping.ts:98-101`
(observations, ballots, culled, by revision), `mapping-store.ts:1364-1365` (findings and unexplained per
region), `hint-shapes.ts:33` (findings), `images.ts:111` (assets) and `design-cache.ts:161` (designs). The
migration hypothesis is refuted twice over: `runs` still carries the `CREATE TABLE IF NOT EXISTS "runs"` of
its first migration plus `ALTER TABLE` columns, so it has never been rebuilt, and the one migration applied
inside either window ran at **2026-12-29 00:20:00**, 3 minutes after revision 180. Matched to its file by
the sha256 the log stores, it is `20261228222000_a_drawing_is_kept_as_bytes`: `ALTER TABLE images ADD
format` and an index on `assets`, which touches no run. (The log holds 50 rows against 44 migrations in
`drizzle/`, so the match is by hash and not by position.)

## What stops it

Both lanes deleted rows because they had no supported way to pair a region again. `repair: true` on
`external_design_get` landed in **278ddf43b7** (`fix(design-experimental): an answer says what it measured`,
[#1820](https://github.com/conciv-dev/conciv/pull/1820)) at 2026-12-29 03:48 local — **two hours after the
last wipe**. That the affordance is why no orphan has appeared since is _reasoned_, not measured; what is
measured is that the affordance did not exist while the wipes were happening and has existed since.

Two things are written down for it:

- `skills/design/SKILL.md` now refuses a store wipe by name, next to the `repair` bullets that are the
  supported answer, and says why a project-scoped wipe is not scoped at all.
- `test/it/run-provenance.it.test.ts` holds one case that writes a run with a reading through
  `MappingStore.write` and then asks the plugin's own connection to delete that run. The connection refuses
  it. The control is measured: with `said: null`, so that no reading names the run, the same delete is
  accepted, which is what makes the refusal a statement about the reference and not about the delete.

Nothing in `src` changed. The guard is the test and the rule; the behaviour it pins is a default of
`node:sqlite` that a driver option could silently flip, and this is the only thing in the repo that would
notice.

## What repairing the rows would take, as a measurement

Not done, and not recommended as a deletion either. What the surviving rows could and could not be given a
run row back:

- **All 24 orphan readings are reclaimed** — `measured is null` on 24 of 24 — so they hold no measurement at
  all, only `probes` (1,971 in total) and `bytes` (119,625,207) and a time. There is nothing in them to read
  back whatever is done.
- **23 of the 24 revisions have no surviving row that names their target.** `readings` is keyed by `run_id`
  alone; only 205 is named by rows carrying a `target_id`. So for 180–194 and 206–213 even the target of the
  run is unrecoverable from the store.
- **A run row cannot be reconstructed faithfully.** `settings_id`, `design_hash`, `page_hash`, the four
  timings, the pair counts, `checkout`, `branch`, `head`, `code_commit` and `at` are held nowhere else. Any
  row written for these ids would be a fabrication wearing a revision number, and `from: 'runs'` would
  answer it as evidence.
- **205 is the only revision with substance**: 40 findings, 12 unexplained and 190 assets over 139 digests,
  **all 190 of which `images` still holds**. Those rows are readable as they stand through
  `from: 'findings'`; what they cannot be read against is the run, the edges and the observations, which are
  gone.

So the honest repair is the one taken: name the cause, keep the rows, and let S2's open set stay 24
revisions wide with an explanation attached to it rather than a guess.

## What refuted the brief

- The brief dated the newest orphan **2026-12-28 23:57:36**. That is UTC; `readings.at` for revision 213
  reads **2026-12-29 01:57:36** local. The same instant, but every window above is stated in local time and
  the two do not mix.
- The brief offered "a migration that rebuilt the table" and "an older version of the code that did delete
  runs" among the candidates. Both are refuted above, the first by the `runs` schema and the migration log,
  the second by there being no such delete in any version of `src`.
- "A store opened by two processes" was the closest candidate and is still not the mechanism: concurrency is
  what made the damage shared, not what caused it. One process with a CLI did it.
