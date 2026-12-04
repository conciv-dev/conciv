# @internal/logs-query

## Overview

The logs query the engine (`@conciv/backend-defaults`) and the fake engine (`@internal/test-utils`) share, so both
give the same answers; only the rows under it differ:

- `./where` (`src/where.ts`): the log fields (`LOG_FIELDS`), the cel-js environment, `compileWhere` (parse, refuse an
  unknown field with the fields there are, refuse what does not type as true or false, and extract the top-level `&&`
  conjuncts SQL may run: `level == "x"`, `level in [...]`, `service`, `source` and `sessionId == "x"`, `status == <int>`),
  `acceptsRow` (cel-js on one row; an evaluation error is a row that does not match) and `logsWhereError`.
- `./rows` (`src/rows.ts`): `toRecord` (a stored row as a CEL record, an absent field left out, `status` an int, `data`
  parsed), `toLogEvent` (a stored row as the wire `LogEvent`, its `data` text parsed once into an object), the ASCII case-insensitive `text` match over the message and `data`'s text values, group keys and buckets,
  the group, row and attribute orders (code-point order for text) and `SCAN_CAP`.
- `./client-event` (`src/client-event.ts`): `clientEventRow`, one widget event as one stored row.
- `./log-rows` (`src/log-rows.ts`): the `LogRows` service, the stored rows as plain data and nothing else: `count`,
  `find`, `page` (rows in a sort order after a cursor), `scan` (some fields of rows in id order), `groupCounts`,
  `keyCounts` and `valueCounts` (asked only when SQL alone answers the where), `insert` and `deleteBefore`, each over a
  `Narrow` (the time window, the text and the pushed conditions). The engine's SQLite rows are
  `backend-defaults`' `util/observability/log-query.ts`; the in-memory rows are `./memory-rows`.
- `./logs` (`src/logs.ts`): the one logs flow, as Effect over `LogRows`, that the engine and the fake engine both run:
  `query` (check the where and the keys, decide pushdown, refuse a scan over `SCAN_CAP`, page with the cursor, fold
  scanned pages into counts), `attributes`, `write` (client events as rows) and `tailMatches`. Its named spans
  (`core.logs.*`) and the facts it sets under `logs` on the request's wide event are recorded here once.
- `./memory-rows` (`src/memory-rows.ts`): `memoryRows()`, `LogRows` over an array, for the fake engine; its counts run
  the same folds the flow runs on a scan.

A row missing a field the `where` reads does not match; require an optional data key with `has(data.x)`. A row missing
a `groupBy` key (an absent data path, a null column) counts in no group, as a top value of `attributes` leaves it out.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds (`backend-defaults` lists it as a dev dependency, so tsdown bundles it).
- Pushed conditions are exact for the rows they keep, so SQL never decides an answer CEL would not.

## Side Effects

- None.

## Verification

- `pnpm turbo run typecheck --filter=@internal/logs-query`, then `pnpm turbo run test --filter=@internal/logs-query`
  (`test/unit/where.unit.test.ts`). The SQLite and in-memory `LogRows` are held equal by `backend-defaults`'
  `test/it/log-rows.it.test.ts`.
