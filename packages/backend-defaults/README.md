# @conciv/backend-defaults

The engine with no plugin in it: the engine and its HTTP, rpc, MCP and login surface (`src/engine`), the chat plane
(turns, hydrate, transcript import, stop, compaction, boot recovery, the permission gate and the chat stores over the
engine database tables in `src/db`), the chat server it runs on (`src/ai`) and code mode. `@conciv/backend` adds the
plugins conciv ships.

Part of [conciv](https://github.com/conciv-dev/conciv).

## Invariants

- The package ships no plugin: `createBackend` (`src/engine/start.ts`) runs only the plugins its caller passes.
- `package.json:type` - ESM only; the `attw` script checks the `esm-only` profile.

## Side Effects

- At runtime turns write the run and thread tables (`src/db`) and publish chat events to the session stream the engine
  serves over oRPC. Full list in [src/README.md](./src/README.md#side-effects).

## Observability

The engine's Effect spans (`Effect.fn` and `Effect.withSpan`) and Effect logs are exported over OTLP/HTTP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set (`src/util/observability.ts`, `otlp.ts` of `@internal/log/server`). With it unset nothing is exported.

- `OTEL_EXPORTER_OTLP_ENDPOINT`: the collector's base URL; traces go to `<endpoint>/v1/traces`, logs to `<endpoint>/v1/logs`.
- `OTEL_EXPORTER_OTLP_HEADERS`: `key=value` pairs, comma separated, sent with every export (for example an auth header).
- `OTEL_RESOURCE_ATTRIBUTES`: `key=value` pairs, comma separated and URI encoded, added to the resource. The `conciv.*` and `service.instance.id` attributes cannot be overridden.

The log level and redaction are core settings in the `conciv` namespace, `logLevel` and `logRedact`, one value each for
the engine and the widget. Each is, first found: the environment (`CONCIV_LOG_LEVEL`, `CONCIV_LOG_REDACT`), the setting
saved for this project, then for all projects (Settings > General > Logs, `conciv logs level` and `conciv logs redact`,
or any `settings.set`), the config's `logLevel` and `logRedact`, then `error` and off (`effectiveLogs` in
`@conciv/types/config-types`). The environment is read once with the rest of the engine's env (`engine/config.ts`), and a
value that does not decode fails the start with a config error naming the variable. The engine reads the two settings
files before observability starts (`savedLogs` in `@conciv/home/log-settings`, the one reader every Node logger uses), so a saved setting applies
from the first log line, and follows every later change to either file without a restart, including an edit made outside the engine, which its watch reloads, and a settings file first created after the engine started, since each scope's settings folder is watched for that one file name rather than the file itself: `settings.logs` (`engine/settings/settings-storage.ts`)
is a stream of the effective value over the settings service's own change feed (a file that cannot be read opens as an empty layer and keeps its watch, so repairing it revives the stream rather than needing a restart), which `LogSettings.follow` (`log-settings.ts` of `@internal/log/server`) runs in the
observability scope, applying it to this engine's own evlog options before it publishes the value on
`LogSettings.changes`. The engine never calls evlog's `initLogger`: evlog's global config belongs to the process that
hosts the engine (the bundler host, `conciv-try`, the CLI), which sets the terminal's format and its own level, so two
engines in one process each keep their own level, redaction and drains. Every engine log line is an evlog event: an `Effect.log*` inside an rpc call
lands on that call's wide event (`evlog/effect`'s `loggerLayer`), and every other one, plugins' included (a plugin host
copies the engine's loggers), goes through `evlogLoggerLayer` of `@internal/log` to the engine's `LogSettings.log` with
`service: 'conciv-engine'`, the line's `Cause` as `error` (its first failure, else its first defect) with every other failure and defect in `suppressed`, and, inside a span that does not disable propagation, the span's `traceId` and `spanId` (so its OTLP record links to the trace), and the widget's `logs.write` events go there too with their own `timestamp` and `service`
and `source: 'client'`. `LogSettings.log` keeps a line when evlog's `isLevelEnabled` says it is at the engine's level
(a line below it is never built into an event) and hands it to evlog's `runEnrichAndDrain` with the engine's drain and
redaction. Each rpc call is one wide event of this engine's own `@orpc/evlog` plugin (`rpcEventsPlugin` of `@internal/log/server`, titled `rpc <method>`), built with
the engine's drain, an enricher that stamps the service and `source: 'engine'` and masks with
evlog's `redactEvent` when redaction is on, and the engine's `exclude` list, which holds every route (`/**`) while the level is `off`, so at `off` no rpc call gets a logger and nothing of it is printed or stored. The engine's oRPC middleware `makeEngineLevelGate` (`@internal/log/server`, mounted in `engine/api/rpc/router.ts`) runs around every procedure: once the procedure returns, or for a streamed procedure (its output an async iterator) once that stream ends (done, cancelled by the client, or failed: a failed one is never discarded), it reads the call's level from `@orpc/evlog`'s request logger (`getEvlogLogger`) the way evlog's emit does (`fatal`, else `error` when the call holds an error, else `warn` when it warned, else `info`) and calls `discard()` when that level is below the engine's. So at `warn` a call that only logged `info` is neither printed nor stored, and a call that warned (a harness whose model list failed in `meta.models`) is printed, stored and sent over OTLP at `warn`. A call that ends holding an error is the one exception evlog keeps whatever its level: a declared error (`warn`) or a call the client let go (`info`) is still printed on the terminal when the engine's level is above it, and the drain keeps it out of the store and OTLP. The terminal is evlog's own output (pretty outside production, one JSON object per event when `NODE_ENV` is `production`;
info and debug on stdout, warnings and errors on stderr), and its drains are the other outputs: the store, OTLP and the `logDrain` a host passes to `start` (an evlog `DrainContext` drain that gets exactly what the store gets; `conciv-try` passes its stderr JSON drain, the dev server hosts pass none)
(`evlog/otlp`, when an endpoint is set, flushed when the engine stops). At any level other than `off` every
event is stored in the engine database's `log_events` table (`src/util/observability/log-store.ts`, shaped as
`@evlog/nuxthub`'s `evlog_events`, batched by evlog's drain pipeline into one insert, retried on `SQLITE_BUSY`; a
field fills its column only when it has that column's type (a `bigint` is kept as its decimal text and a cycle as `[Circular]`, so every event can be written as JSON), an `Error` the `error` column as `Name: message` and its
stack while the rest of the serialized error (`code`, `status`, `data`, `why`, `fix`, `cause`) stays in `data.error`, and every other field stays in `data`; `logs.write` flushes the batch before it answers). An
insert that still fails is dropped and counted (`logs.level` answers `dropped`), never logged. Stored events older than
`logRetention` (config, `7d` by default, `<n>d`, `<n>h` or `<n>m`) are deleted once at start and then every half of the
window. Agents read them with `logs.query` and `logs.tail` (the same `where`, checked on each new event), run the cleanup with `logs.cleanup`, and the CLI has
`conciv logs` (the newest events, or `--follow` with `--level` and `--source`), `conciv logs query '<predicate>'`
(`--since`, `--until`, `--grep`, `--sort`, `--limit`, `--cursor`, `--group-by`, `--bucket`), `conciv logs fields` and
`conciv logs cleanup`. A `where` is CEL over the fields `id`, `timestamp`, `level`, `service`, `environment`, `source`,
`message`, `method`, `path`, `status`, `durationMs`, `requestId`, `sessionId`, `error` and `data` (the event's other
fields as a map). The whole read flow lives in `@internal/logs-query` (`logs.ts`, Effect over its `LogRows` service),
which the fake engine runs too over in-memory rows; the engine gives it the SQLite rows (`util/observability/log-query.ts`)
and keeps the drain, the flush before a read, the cleanup cron on the engine `Clock`, the busy retry and the dropped count in a `Ref` (`log-store.ts`); its reads are typed drizzle selects, raw `sql` only for `json_each`/`json_tree`. CEL decides every
answer and SQL only narrows: the top-level `&&` conjuncts `level == "x"`,
`level in [...]`, `service == "x"`, `source == "x"`, `sessionId == "x"` and `status == <int>` run as bound SQL, with
`since`, `until` and the `text` search, and cel-js runs the whole `where` on every row SQL returns. An absent field is
missing from the row, so a row whose predicate errors (an absent field compared, a type mismatch) does not match; use
`has(data.x)` to require an optional data key. An unknown field is refused with `LOGS_WHERE` listing the fields there
are. `groupBy` (up to 3 fields or `data.` paths) and `bucket` count rows per group, in SQLite when the whole `where` is
pushed down and in memory otherwise. Whenever the whole `where` is not pushed down (rows, groups or attributes), more than 200,000 narrowed rows (`SCAN_CAP`) are refused with `LOGS_TOO_BROAD`. The stored
history stays readable with both levels `off`. `logs.attributes` suggests what to filter on: with no `key` the fields
and `data.` keys present in the rows the same `where` keeps, with a `key` its top values, each with its count. A widget
event is logged with the fields `clientEventFields` (`@internal/logs-query`) gives and stored as one row by the store's
`extractRow`: its own `timestamp` (one more than a minute
ahead, or unreadable, becomes the write time), `level` and `service` win over the same keys in its fields, and a field
fills its column only when it has that column's type, else it stays in `data`. The login code a browser asks for
is not a log: the engine hands it to the host's `announce` (`LoginAnnouncement`), or prints its banner on stdout, at any
level, and it is never stored.

- `CONCIV_LOG_LEVEL`: `off`, `error` (the default), `warn`, `info`, `debug` or `trace`, in lower case.
- `CONCIV_LOG_REDACT`: Effect's `Config.Boolean`: `true`, `yes`, `on`, `1` or `y` turns log redaction on, `false`, `no`, `off`, `0` or `n` turns it off.

Logs are written as they are by default: conciv is a devtool, so emails, paths and tokens stay. Redaction is off unless
turned on, and then every conciv logger masks with one rule set, `LOG_REDACTION` in `@internal/log` (evlog's `bearer`,
`iban`, `creditCard`, `ipv4`, `phone`, `jwt` and `secrets`, plus an email pattern that masks an email in a URL or path segment
but leaves a Vite dep path or a pnpm store path intact), each match replaced by `[REDACTED]`. `logs.level` streams the
effective `{level, redact}`, with where each comes from (`from`: `env`, `project`, `global`, `config` or `default`), the
config's values (`config`) and `dropped`, its current value first; the widget follows it. Redaction is evlog's `redact`
option of the engine's own calls, applied once to each event before any drain sees it, so the store, the terminal and OTLP all get the masked
event; an `Error` in a field is serialized first (name, message, stack and cause, a cycle as `[Circular]`) and then
masked. With redaction off every log is written as it is. Every other Node logger takes its level and redaction by the same rule
from `projectLogs` in `@conciv/home/log-settings` (the environment read in exact case with `readLogEnv`, then the
project's and the home's saved `conciv` settings, then the config): the bundler host's logger (`@conciv/unplugin`, evlog's global config, read
once before the engine starts and started again with the engine's drain once it has, so the host's lines, which carry
`service: 'conciv-unplugin'`, go to the engine's drains), the widget's first values the bundler writes into the page,
`conciv-try`'s (the global settings, and the current folder's with `--workspace .`) and the CLI's (`--log-level`,
`--verbose` and `--log-redact` first, then the folder it runs in; it loads no conciv config). `engine.logs` (`current`,
`changes`, `drain`) is the engine's effective value and its drain for the host that started it; the Vite plugin reads `current` for the widget
module and invalidates that module on each `changes` call.

To look at a slow turn locally, run a viewer that accepts OTLP over HTTP, for example Jaeger:

```sh
docker run --rm -p 16686:16686 -p 4318:4318 jaegertracing/all-in-one
```

Start the process that runs the engine (the host's dev server or the `conciv` CLI) with `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` in its own environment; a turbo task drops variables it does not pass through, so run the dev server directly rather than through `turbo run dev`. Then open `http://127.0.0.1:16686`, pick the `conciv` service and sort the traces by duration. Spans are sent in batches every few seconds and when the engine stops.
