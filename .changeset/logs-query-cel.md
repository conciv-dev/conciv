---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/errors': patch
'@conciv/cli': patch
---

`logs.query` runs in SQLite: a CEL `where` (columns and data paths, comparisons, `&&`, `||`, `!`, `in [...]`, `startsWith`, `endsWith`, `contains`, `has()`) is compiled to SQL with every value bound, and anything with no SQL form is refused with `LOGS_WHERE` at its position. With `measures` it groups by fields and a time `bucket`, with `having` and `topN`; without, it pages rows with an opaque `cursor`. The `level`, `source` and `sessionId` filters are gone in favour of `where`; the stored history is readable with both levels off. `conciv logs` takes `--where`, and the agent's `logs_query` tool takes a `where`. `log_events` gains indexed `plugin`, `kind` and `trace_id` columns.

A page's `cursor` is the id of its last row, so it stays short whatever the sort; a grouped query keeps its `limit`; every measure but `count` needs a `field`; `has()` takes exactly one field; a dotted key `logs.attributes` returns (a data key literally named `http.method`) reads back as a `key`, `groupBy` or measure field. `logs.write` stores an event stamped more than a minute ahead of the engine's clock with the write time. `conciv logs --follow` refuses `--where`, which the live tail does not apply yet; `--level` filters it.
