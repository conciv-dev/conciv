# @internal/logs-query

## Overview

The logs query rules the engine (`@conciv/backend-defaults`) and the fake engine (`@internal/test-utils`) share, so
both give the same answers:

- `./where` (`src/where.ts`): the log fields (`LOG_FIELDS`), the cel-js environment, `compileWhere` (parse, refuse an
  unknown field with the fields there are, refuse what does not type as true or false, and extract the top-level `&&`
  conjuncts SQL may run: `level == "x"`, `level in [...]`, `service`, `source` and `sessionId == "x"`, `status == <int>`),
  `acceptsRow` (cel-js on one row; an evaluation error is a row that does not match) and `logsWhereError`.
- `./rows` (`src/rows.ts`): `toRecord` (a stored row as a CEL record, an absent field left out, `status` an int, `data`
  parsed), `toLogEvent` (a stored row as the wire `LogEvent`, its `data` text parsed once into an object), the ASCII case-insensitive `text` match over the message and `data`'s text values, group keys and buckets,
  the group, row and attribute orders (code-point order for text) and `SCAN_CAP`.
- `./client-event` (`src/client-event.ts`): `clientEventRow`, one widget event as one stored row.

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
  (`test/unit/where.unit.test.ts`). The engine and the fake are held equal by `@internal/test-utils`'
  `test/it/fake-logs.it.test.ts`.
