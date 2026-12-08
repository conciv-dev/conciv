# @internal/logs-query

## Overview

The logs query the engine (`@conciv/backend-defaults`) and the fake engine (`@internal/test-utils`) share, so both
give the same answers; only the rows under it differ:

- `./where` (`src/where.ts`): the log fields (`LOG_FIELDS`), the cel-js environment, `compileWhere` (parse, refuse an
  unknown field with the fields there are, refuse what does not type as true or false, and extract the top-level `&&`
  conjuncts SQL may run: `level == "x"`, `level in [...]`, `service`, `source` and `sessionId == "x"`, `status == <int>`),
  `acceptsRow` (cel-js on one row, its `data` objects handed over as `Map`s because cel-js types an object by its
  `constructor`, so a data key named `constructor` would leave the row untypeable; answering `match`, `miss` or
  `skipped` with the evaluation error; a skipped row does not match) and `logsWhereError`.
- `./rows` (`src/rows.ts`): `toRecord` (a stored row as a CEL record, an absent field left out, `status` an int, `data`
  parsed), `toLogEvent` (a stored row as the wire `LogEvent`, its `data` text parsed once into a JSON object), `sortValue`
  (a row's value for a `RowField` order, the cursor's value), the ASCII case-insensitive `text` match over the message and
  `data`'s text values, group keys and buckets, the group, row and attribute orders (code-point order for text) and
  `SCAN_CAP`.
- `./client-event` (`src/client-event.ts`): `clientEventFields`, one widget event as the fields the engine's `logs.write`
  logs through its evlog logger; `clientEventRow`, the same event as one stored row, and `keptAtLevel`, the level's rule
  for which widget events are stored, which the fake engine's `logs.write` (`Logs.write`) runs.
- `./log-rows` (`src/log-rows.ts`): the `LogRows` service, the stored rows as plain data and nothing else: `count`,
  `find`, `page` (rows in a sort order after a cursor), `scan` (some fields of rows in id order), `groupCounts`,
  `keyCounts` and `valueCounts` (asked only when SQL alone answers the where), `insert` and `deleteBefore`, each over a
  `Narrow` (the time window, the text and the pushed conditions). The engine's SQLite rows are
  `backend-defaults`' `util/observability/log-query.ts`; the in-memory rows are `./memory-rows`. A row order's `by` is a
  `RowField`, so a cursor is `{value: sortValue(row, by), id}`.
- `./logs` (`src/logs.ts`): the one logs flow, as Effect over `LogRows`, that the engine and the fake engine both run:
  `query` (check the where and the keys, decide pushdown, refuse a scan over `SCAN_CAP` with `LOGS_TOO_BROAD`, page with
  the cursor), `attributes`, `write` (client events as rows) and `tailMatches`. Rows are a `Stream.paginate` over
  `page`, folded by one `Sink.reduceWhile` that keeps the matches and counts the rows scanned and skipped, and stops after
  `limit + 1` matches; a scan for counts pages `scan` the same way and folds the same counts with the key counts. A where
  environment is made per read (about 0.003 ms). Its named spans
  (`core.logs.*`) and the facts it sets under `logs` on the request's wide event are recorded here once: the where's
  shape (`whereLength`, the `whereFields` it reads, the `pushed` columns, `complete`) and a skipped row's error code,
  never the where's text or its literals, so a search for a leaked token copies it nowhere.
- `./memory-rows` (`src/memory-rows.ts`): `memoryLayer`, the `LogRows` layer over a `Ref` of rows, for the fake engine
  (which wraps its service so an insert also feeds its tail) and the tests; its counts run the same folds the flow runs
  on a scan.

A row missing a field the `where` reads does not match; require an optional data key with `has(data.x)`. A row missing
a `groupBy` key (an absent data path, a null column) or holding an object or array there counts in no group, and a top
value of `attributes` leaves it out the same way, whether SQL or the scan counts it.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds (`backend-defaults` lists it as a dev dependency, so tsdown bundles it).
- Pushed conditions are exact for the rows they keep, so SQL never decides an answer CEL would not.

## Side Effects

- None.

## Verification

- `pnpm turbo run typecheck --filter=@internal/logs-query`, then `pnpm turbo run test --filter=@internal/logs-query`
  (`test/unit/where.unit.test.ts`). The SQLite and in-memory `LogRows` are held equal, and the scan cap for rows,
  groups and attributes on `SCAN_CAP + 1` rows in `memoryLayer` is held, by `backend-defaults`' logs journey
  (`test/it/logs-query.it.test.ts`).
