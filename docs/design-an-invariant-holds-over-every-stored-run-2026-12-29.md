# An invariant holds over every stored run

A suite that asserts, over answers the store already holds, that the instrument's own fields are true of
each other. Nine checks, three of them red on stored rows today. Written after
[Would an invariant have caught it?](design-would-an-invariant-have-caught-it-2026-12-29.md) refuted the
premise that this drains the instrument: it does not, and the suite below is a floor, not a substitute for
an acceptance run.

## The sample, and its cutoff

Read-only against `~/Library/Application Support/conciv/state/plugin-storage/0064…/store/mapping.db`, copied
with `sqlite3 ".backup"` at 2026-12-29 18:49 and measured from the copy. **The store grows while lanes
write**: the first count in this lane saw 441 runs, a count ten minutes later saw 451, and the snapshot holds 453. Every number below is from that snapshot and bounded at **revision ≤ 477**, its highest run.

| Table          |    Rows | Table         |   Rows |
| -------------- | ------: | ------------- | -----: |
| `runs`         |     453 | `findings`    | 12,746 |
| `targets`      |     152 | `unexplained` |  1,936 |
| `objects`      |  44,177 | `readings`    |    470 |
| `observations` | 144,059 | `designs`     |     41 |
| `edges`        | 180,478 | `assets`      | 25,158 |
| `ballots`      | 245,267 | `images`      |  7,533 |
| `culled`       | 386,827 | `settings`    |      3 |

Bounded at revision ≤ 398, the cutoff the audit used, `findings` holds **11,280 rows over 150 revisions, the
last with a finding being 396** — identical to the audit's figures, so the two samples agree.

The eleven acceptance sections hold **322 of the 453 runs**:

| Route           | Targets | Runs | Revisions |
| --------------- | ------: | ---: | --------- |
| `/about-us`     |      37 |   88 | 114 – 477 |
| `/team`         |      28 |   56 | 160 – 469 |
| `/features`     |       6 |   36 | 389 – 467 |
| `/contact`      |       8 |   25 | 168 – 473 |
| `/faq`          |       9 |   25 | 215 – 471 |
| `/navbar`       |       2 |   20 | 367 – 388 |
| `/login`        |       2 |   20 | 345 – 366 |
| `/footer`       |       2 |   15 | 311 – 342 |
| `/testimonials` |       2 |   14 | 284 – 297 |
| `/hero`         |       2 |   13 | 328 – 344 |
| `/bento`        |       2 |   10 | 298 – 309 |

## What was built

- `packages/plugins/design-experimental/test/utils/stored-answers.ts` — nine invariants over stored rows,
  each reading the store through the product's own `mappingOfRows`, `reviveMapping`, `readQuality`,
  `mintFingerprint` and `statedByTheDesign`. Each failure message carries the revision, the key and the
  arithmetic.
- `packages/plugins/design-experimental/test/unit/stored-answers.unit.test.ts` — one test case. It asserts the
  corpus shape, that every invariant reads more than zero rows, that each one's failures equal the recorded
  open set exactly, that five of them fail on a minimally edited row, and that the corpus contains the shape
  the sixth needs to be able to fail.
- `packages/plugins/design-experimental/test/fixtures/stored-answers/corpus.json` — 508 KB of rows copied
  verbatim out of the store for eight revisions: every `fom-dom` edge, finding and unexplained region of
  205, 372, 382, 396, 398, 432, 454 and 456, plus the revisions `readings` and `assets` name.
- `packages/plugins/design-experimental/scripts/build-store-corpus.ts` — the extractor that produced it. It
  runs under plain `node`, imports nothing from `src`, and re-running it against the same copy of the store
  leaves a zero diff once the commit hook's oxfmt has normalised the JSON, which is how the committed file was
  formatted.

## The nine invariants

`reads` is how many rows the check evaluates in the committed corpus. `catches` is what it finds across the
**whole 453-revision snapshot**, which is wider than the corpus.

| Invariant                                             | reads in the corpus | reads in the snapshot | catches in the snapshot                                                                                   |
| ----------------------------------------------------- | ------------------: | --------------------: | --------------------------------------------------------------------------------------------------------- |
| a count of nodes counts design nodes                  |         7 revisions |         429 revisions | 0 — see the proof below                                                                                   |
| a cause names the cause it was minted from            |                 194 |                12,746 | 0                                                                                                         |
| a statement names the statement it was minted from    |                 190 |                10,669 | 0 of the hints today's schema can read                                                                    |
| a reading was taken at widths its own interval holds  |                 194 |                12,746 | 0                                                                                                         |
| a reading states one page pairing                     |                 194 |                12,746 | 0                                                                                                         |
| a cover a row names is a cover that row sits in       |                  48 |                10,217 | **301 covers over 69 revisions, newest 454**                                                              |
| a stored row names a run the store holds              |                 292 |                15,153 | **24 revisions: 40 findings, 12 unexplained, 190 assets and 1 reading at 205, and 23 further `readings`** |
| a reported tally counts the readings the store kept   |         7 revisions |         251 revisions | **43 revisions, 26 of them after the `findings` table existed, newest 469**                               |
| an unexplained region has something unexplained in it |                  66 |                 1,936 | 0                                                                                                         |

### Each one can fail, measured

The trap the brief named is a check that can only answer zero. Each is shown to fail before being believed.

- **a count of nodes counts design nodes.** Its identities (`seated + refused == nodes`,
  `missed == refused + invented`, `invented == seated - kept`) are definitionally true of today's
  `readQuality`, so no edit to a row can break them. It is a regression guard on
  [#1857](https://github.com/conciv-dev/conciv/pull/1857). I ran the same check against
  `3550232233^`'s `pairing-quality.ts`, the version that counted rows: **532 failures over 302 of the 453
  revisions**, the first being
  `revision 1: quality.nodes 112 against 77 design keys (seated 112 + refused 0, 112 fom-dom rows)`. Navbar's
  I6 revision reproduces exactly as filed — at 372 the cover of `2683:3450` has four members, so the
  pre-fix count answers 7 on a frame with 4 design nodes. The suite keeps that reachable: **five of the eight
  corpus revisions (372, 396, 432, 454, 456) seat one design node on several page elements**, and the test
  asserts at least one does, so reverting the fix reds it.
- **cause, statement, widths, pairing, unexplained.** Each is caught by one minimal edit to one stored row,
  asserted in the test: a verdict the cause was not minted with, a `statedKey` the statement was not minted
  from, a width one pixel past its interval, a confidence other than the one the reading was filed at, and a
  region differing in one more pixel than was weighed. All five were confirmed to turn a 0 into a 1.
- **cover, run row, tally.** Already red on stored rows, below.

## Three findings, open

Not fixed in this lane, per the brief.

### S1. A cover a row names does not have exactly one anchor at that row's revision. 301 covers, 69 revisions, newest 454.

`cover.level` tells a reader a row was decided one level inside a cover whose anchor sits at level 0. Two
shapes break that, in `fom-dom` rows:

- **289 covers over 67 revisions (2 – 454) have no anchor at all**, holding 381 rows. **373 of those rows are
  `lost`** — a retired pair keeps the `coverId` and `coverLevel` it was decided under while the rest of its
  cover is gone. Eight are live seats (7 `matched`, 1 `tentative`), all at revisions 82 – 159. The five newest
  are revisions 418, 441, 442, 453 and 454:

  ```
  revision 454 cover dom:/…/X1lxzg/DalaQw/VUNBfA: 0 rows at level 0 of 1, at levels 1 and standing lost
  ```

- **12 covers over 12 revisions (16 – 334) have two anchors**, holding 70 rows, 23 of them live seats:

  ```
  revision 334 cover fom:2262:8883: 2 rows at level 0 of 4, at levels 0, 1, 0, 1 and standing matched, matched, lost, lost
  ```

The consequence is not only a dangling reference. `anchorsItsPair` reads `cover?.level ?? COVER_ANCHOR`, and
`seatedEdges` uses it to pick which row represents a design node; with no anchor present the choice falls
through to "whichever row came first", which is insertion order.

**What would show this is not a defect:** that a `lost` row is deliberately kept outside its cover. Then the
`cover` field should be cleared when the pair retires, which is the same fix.

### S2. 266 rows name a revision the store has no run for.

`findings`, `unexplained`, `readings` and `assets` carry a `revision` that `references runs.id`, and SQLite
does not enforce it unless `foreign_keys` is on. Measured:

| Table                                        | Rows naming a missing run | Revisions        |
| -------------------------------------------- | ------------------------: | ---------------- |
| `findings`                                   |                        40 | 205              |
| `unexplained`                                |                        12 | 205              |
| `assets`                                     |                       190 | 205              |
| `readings`                                   |                        24 | 180–194, 205–213 |
| `edges`, `ballots`, `culled`, `observations` |                         0 | —                |

Revision 205 is the sharp case: 40 readings, each with `pairing.page.read: "scored"` and a confidence around
0.99, and no run, no edge, no ballot and no observation to read them against. `from: 'findings'` answers 40
confident readings at a revision `from: 'runs'` and `from: 'edges'` both answer nothing for. It is also the
whole of what my first draft of "a reading is placed on the element it read" caught: of 12,495 findings,
**607 name a `pageKey` their `designKey` did not seat on**, but 582 of those are descendants of a seat, which
is how a `flow` reading is legitimately taken, 0 are ancestors or unrelated, and the remaining 40 are all at 205. That check, stated as placement, catches nothing once 205 is excluded — recorded here so nobody writes
it again expecting more.

### S3. A one-region revision keeps fewer readings than its own tally reports. 26 revisions, newest 469.

```
revision 469: deltasReported 47 against 44 readings kept, honoured 8 against 8, violated 21 against 21, advisory 18 against 15
revision 432: deltasReported 47 against 44 readings kept, honoured 9 against 9, violated 23 against 23, advisory 15 against 12
```

The gap is 1 to 3 rows and **always in `advisory`**: on all 26, `honoured` and `violated` agree exactly. Five
are from the last day's runs (420, 432, 446, 456, 469) and the rest run back to revision 162.

`findingWrites` dedupes on `(region, statement, widthFrom, cause, pageKey)` and merges only rows over one run,
so colliding advisory readings are dropped. `mapping-store.ts:1405` logs it as a warning and **no tool answer
says it happened**. An agent reading `from: 'runs'` is told 47, `from: 'findings'` returns 44, and nothing
reconciles them.

The audit's objection — that grouping by revision invents an answer, because revision 305 alone holds 80
findings for one region and 149 for another — is why this check only looks at revisions holding **one**
region, which all 26 do. 17 further revisions (2 – 23) report a tally against zero rows because they predate
the `findings` table; the check reaches them too, and they are left out of the committed corpus rather than
out of the rule.

## What needs the live page, and can never be a stored check

This is the boundary, measured rather than reasoned. Every figure is over the 453-revision snapshot.

| Answer                                                                     | What the store holds                                                                                     | Why it is live-only                                                                                                                                                                    |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Check.unread[]`, `Get.unread[]` (34 paths)                                | `runs.tree_unread` non-empty on **0 of 453**; `code_unread` on 0 of 453                                  | The absence report is never written down. Features I7 is unreachable from the store at any effort.                                                                                     |
| `Check.measured`, `sampling`, `intervals[].interval`                       | `readings.measured` non-null on **16 of 470**, and **0 of 391** at ≤398                                  | Measured intervals are reclaimed. Features I5 and the whole width family need the two live calls side by side.                                                                         |
| the `answered: 'absent'` branch (`because`, and what hangs off it)         | `findings.because` non-null on **0 of 12,746**                                                           | No absent reading has ever been stored. An invariant over it is vacuous by construction.                                                                                               |
| `Check.departures[].suspect` and the 241-path derivation                   | `hint.suspect` on **0 of 12,746**; `hint.departure.suspect` on **302**                                   | `readSuspect` runs over interval hints the store does not keep. Only escape attribution survives.                                                                                      |
| `Get.accounted[]`, `from: 'stated'`, the design side                       | `designs` holds **41 rows for 34 distinct frames, newest version only, 35 REST and 0 from the MCP door** | The document a revision was settled against is not recoverable. Features I3 and I6 and Navbar I9 need the design as that run read it.                                                  |
| `Check.served.*`, `Get.served.*` (28 paths)                                | nothing per run                                                                                          | Which door answered, how old a stored read was, and what a supplement supplied are not projected.                                                                                      |
| `Get.declared[]` (13 paths)                                                | nothing                                                                                                  | The claim lives on the served page's own markup.                                                                                                                                       |
| `unsent`, `transportCut`, `unserved`, `pending`, `unreached`, `unanswered` | nothing                                                                                                  | Transport and absence facts about one reply; no table is a history of replies.                                                                                                         |
| `Check.intervals[].hints[]`, `Get.intervals[].hints[]`                     | only hints that became a finding                                                                         | A check weighs hints it does not report. Navbar I4 and Features I4 are about hints that were never written.                                                                            |
| which element the author meant                                             | nothing, at any size                                                                                     | Features I2. The reader measured its chosen element correctly; it chose the wrong one. No field of the answer carries the intent, and refusing shared seats refuses legitimate covers. |

Two further limits on what a stored check can mean:

- **Today's schemas have moved ahead of the rows.** `HintSchema` rejects **2,077 of the 12,746** stored hints:
  `type` loses `slant` on 1,482, `growth` loses `discriminates` on 451, `reach` on 140, and `size` and
  `optical` are two hint kinds the union no longer has at all (2 rows each). Any check that parses a stored
  hint silently skips a sixth of the corpus; the suite counts what it skipped and asserts the number.
- **Recomputing a projection with current code loses the bug.** Every check here that recomputes rather than
  compares — the quality arithmetic above all — tests today's function against its own inputs. It cannot
  audit the number a past answer actually emitted, because no answer was kept.

## What refuted the brief

- The brief said the store holds "11,000 findings across 139+ revisions". It holds 12,746 over 251 at my
  cutoff, and grew by 12 runs during this lane. Any count without a stated cutoff is unreproducible.
- The brief's invariant 6, "an absence entry is true of the document it read", is **not decidable from the
  store**: `runs.tree_unread` is empty on all 453 runs, so no `unread` entry was ever stored.
- The brief's invariants 2 and 3, about `accounted` against `stated`, need the design tree as that run read
  it. The store keeps one document per frame, newest only, and none from the MCP door the acceptance runs
  used.
- The brief's invariant 5, "a reading is placed on the element it read", catches nothing beyond S2 once
  descendant placement is allowed, which it must be.
- The brief's invariant 1 is already closed on `main` by #1857, and its check is green by construction on
  current code. It is kept as a regression guard, not as a finding.
- A suite over **every** stored revision cannot live in the repo. The corpus is 4.6 MB gzipped at full size,
  and a vitest run gets its own home with the developer's `CONCIV_*` variables stripped, so no test can be
  pointed at the real store. The committed corpus is eight revisions chosen because they carry the shapes the
  checks need; the walk over all 453 was run in this lane, by the extractor plus the same predicate code, and
  its numbers are the `catches` column above.

## What I did not reach

- **The vocabulary walk was abandoned on instruction**, after the sharpened brief and then the audit. I had
  enumerated all 2,000 paths from `CheckOutputSchema` and `GetOutputSchema` and grouped them (45 groups;
  `Check.readings` 464, `Check.intervals` and `Get.intervals` 333 each, `Check.departures` 309,
  `Check.pixels` 178) but had classified only the groups named in the table above. The audit's own count of
  290 mechanically checkable paths supersedes it.
- Of the audit's ten derivation groups, this suite implements the store-decidable part of three
  (`readings.cause`, `quality`, and `behind[].revision` through S2) and adds five the audit did not count
  (`says.cover`, the statement mint, `seen[].widths` against `seen[].interval`, `pairing.page` against its
  columns, and the `unexplained` arithmetic). The other seven groups — `departures.*`, `unexpressible.*`,
  `readings.weighs`, `verdict`, `unsent`, `pictures.alike`, `honoured.*` — need a reply the store does not
  keep, for the reasons in the boundary table.
- `pictures.alike` was dropped after being measured: there is no stored `alike` to compare against, so a
  check would restate its own definition.

## To run

```
turbo run test --filter=@conciv/plugin-design-experimental
turbo run typecheck --filter=@conciv/plugin-design-experimental
```

One file: `pnpm vitest run test/unit/stored-answers.unit.test.ts` in that package. The package's
`conciv.testBudget` is 10003 against roughly 330 cases, so the one case added needs no raise.

To refresh the corpus after the next acceptance run, copy the store and re-extract:

```
sqlite3 "file:$STORE/mapping.db?mode=ro" ".backup '/tmp/mapping.db'"
node scripts/build-store-corpus.ts /tmp/mapping.db test/fixtures/stored-answers/corpus.json
```

It writes compact JSON; the commit hook's oxfmt is what formats it, so commit the result rather than comparing
it by eye. `REVISIONS` and `CUTOFF` at the top of that script are what to change, and `stillOpen` and `reads`
in the test are what then has to be re-recorded.

To walk every revision rather than the eight, point `REVISIONS` at all of them and run the same predicates
over the result — which is how the `catches` column above was measured. That walk does not run in CI, for the
two reasons in the refutation section.
