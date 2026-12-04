---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/errors': patch
'@conciv/cli': patch
---

`logs.query` filters with a CEL `where` over the log fields (`id`, `timestamp`, `level`, `service`, `environment`, `source`, `message`, `method`, `path`, `status`, `durationMs`, `requestId`, `sessionId`, `error`, and `data` as a map). CEL decides every answer: the engine narrows in SQL with the plain `level`, `service`, `source`, `sessionId` and `status` equalities it can run exactly, then evaluates the whole `where` on each row. A row missing a field the `where` reads does not match; require an optional data key with `has(data.x)`. An unknown field is refused with `LOGS_WHERE` listing the fields there are.

`groupBy` (up to 3 fields or `data.` paths) and `bucket` (`1m`, `5m`, `1h`, `1d`) return `{keys, bucket, count}` groups, a row missing a group key counting in none, ordered by bucket, then count, then keys; a grouped `where` SQL cannot narrow below 200 000 rows is refused with `LOGS_TOO_BROAD`. Rows sort by `timestamp`, `level`, `service`, `status`, `durationMs`, `path` or `message` and page with the last row's id as `cursor`. `since` and `until` take ISO-8601 times with an offset. `text` matches the message and the text values in `data`, ignoring ASCII case. The stored history is readable with both levels off. An event's `data` is a JSON object (or `null`), so `data.url` reads without a second parse.

`logs.write` stores each widget event as one row: its own `timestamp` (one more than a minute ahead becomes the write time), `level` and `service` win over the same keys in its fields, and a field fills its column only when it has the column's type, otherwise it stays in `data`.

`conciv logs query '<predicate>'` reads the stored logs (`--since`, `--until`, `--grep`, `--sort field[:asc|desc]`, `--limit`, `--cursor`, `--group-by`, `--bucket`), `conciv logs fields ['<predicate>'] [--key field]` lists the fields or one field's top values, and `conciv logs --follow` takes `--level` and `--source`. The agent's `logs_query` tool takes the same `where`.
