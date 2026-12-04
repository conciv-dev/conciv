---
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/errors': patch
'@conciv/cli': patch
---

`logs.query` filters the stored logs with a CEL `where` over the log fields (`id`, `timestamp`, `level`, `service`, `environment`, `source`, `message`, `method`, `path`, `status`, `durationMs`, `requestId`, `sessionId`, `error`, and `data` as a map). CEL decides every answer: the engine narrows in SQL with the plain `level`, `service`, `source`, `sessionId` and `status` equalities it can run exactly, then evaluates the whole `where` on each row it reads. A row missing a field the `where` reads does not match; require an optional data key with `has(data.x)`. An unknown field or a `where` that does not give true or false is refused with `LOGS_WHERE`, its position and the fields there are; a `where` SQL cannot narrow below 200,000 rows is refused with `LOGS_TOO_BROAD`, for rows as for counts.

`groupBy` (up to 3 fields or `data.` paths) and `bucket` (`1m`, `5m`, `1h`, `1d`) return `{keys, bucket, count}` groups, a row missing a group key or holding an object or array there counting in none (and never a top value of `logs.attributes`), ordered by bucket, then count, then keys, or by `order` on `count`, `bucket` or a group key. Rows sort by `timestamp`, `level`, `service`, `status`, `durationMs`, `path` or `message` and page with the last row's id as `cursor`. `since` and `until` take ISO-8601 times with an offset. `text` matches the message and the text values in `data`, ignoring ASCII case. An event's `data` is a JSON object (or `null`), so `data.url` reads without a second parse. The stored history is readable with both levels off.

`logs.attributes` lists what the stored logs can be filtered on: with no `key`, the fields and `data.` keys present in the rows a `where` keeps, with their counts; with a `key`, its top values and their counts, ties sorted by value.

`logs.write` stores each widget event the widget level keeps as one row: its own `timestamp` (one more than a minute ahead becomes the write time), `level` and `service` win over the same keys in its fields, and a field fills its column only when it has the column's type, otherwise it stays in `data`.

A plugin's engine part reads the stored logs through `ctx.logs`, read-only: `query` and `attributes` run the same reads as the rpc with its `@conciv/protocol` types, `tail` gives each newly stored event and `level` the engine and widget levels. It lists runs through `ctx.session.runs.list`, the same read-only select as the `runs.list` rpc. `@conciv/protocol` exports the logs and runs schemas and types (`LogEvent`, `LogsQueryInput`, `LogsQueryOutput`, `LogsAttributesInput`, `LogsAttributesOutput`, `RunsListInput`, `RunsListOutput` and the rest) from its root.

`conciv logs query '<predicate>'` reads the stored logs (`--since`, `--until`, `--grep`, `--sort field[:asc|desc]`, `--limit`, `--cursor`, `--group-by`, `--bucket`), `conciv logs fields ['<predicate>'] [--key field]` lists the fields or one field's top values, and `conciv logs --follow` prints new events as JSON lines, filtered by `--level` and `--source`. In a terminal, `conciv logs`, `logs query` and `logs fields` print a table (time, level by colour, service, message and data as `key=value`, cut to the terminal width; groups as keys, bucket and count; fields with their counts; the next page's `--cursor` below), and a refused predicate is printed with a caret under the part the engine points at; with `--json`, or when stdout is not a terminal, they print the JSON envelope, whose `LOGS_WHERE` error carries `position` and `end`. A `where` that ends early or holds a token out of place is refused as such instead of with the parser's token name. The agent's `logs_query` tool takes the same `where`.
