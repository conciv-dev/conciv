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

The engine always has one OpenTelemetry tracer provider (`src/util/observability/otlp.ts`); Effect spans (`Effect.fn` and `Effect.withSpan`) write through it too. Its first span processor (`src/util/observability/span-events.ts`) stores each finished span in `log_events` at level `info` as one event with `kind: 'span'`, `name`, `traceId`, `spanId`, `parentSpanId`, `startMs`, `durationMs` (fractional milliseconds), `outcome` (`ok` or `error`), `sessionId`, `runId`, `toolCallId` and `attributes` (without `gen_ai.input.messages` and `gen_ai.output.messages`, which the chat history already holds; OTLP keeps them); a span without its own `conciv.session.id`, `conciv.run.id` or `conciv.tool.call.id` takes it from its parent when it starts (a TanStack AI tool span's `gen_ai.tool.call.id` counts as its own). The spans of a `logs.*` rpc call and everything under them are not stored: the client call span `orpc.logs/<procedure>` and oRPC's server request span, which starts as `<METHOD> <path>` (`/rpc/logs/<procedure>` over HTTP, `/logs/<procedure>` over the socket) and is renamed `orpc.logs/<procedure>` only after routing, with `<procedure>` one of the `logs` procedures in the contract; and the log store does its own reads and writes with tracing off, so storing spans makes no spans. The engine flushes the store before it closes the database, so the last spans and runs are kept. Each finished run logs one `kind: 'run'` event (`runId`, `sessionId`, `messageId` of the user message that started it when it has one, `name` the harness id, `outcome` (the run status), `startMs`, `durationMs`, `usage`). When `OTEL_EXPORTER_OTLP_ENDPOINT` is set, spans and Effect logs are also exported over OTLP/HTTP, the exporter being a second span processor on the same provider.

- `OTEL_EXPORTER_OTLP_ENDPOINT`: the collector's base URL; traces go to `<endpoint>/v1/traces`, logs to `<endpoint>/v1/logs`.
- `OTEL_EXPORTER_OTLP_HEADERS`: `key=value` pairs, comma separated, sent with every export (for example an auth header).
- `OTEL_RESOURCE_ATTRIBUTES`: `key=value` pairs, comma separated and URI encoded, added to the resource. The `conciv.*` and `service.instance.id` attributes cannot be overridden.

Engine logs are off by default. The level is set once at start and can change while the engine runs
(`src/util/observability/log-level.ts`); a line below it is dropped before it is formatted. At any level other than
`off`, every engine Effect log line, and every widget event the widget sends through `logs.write` (`source: 'client'`), is stored in the engine database's `log_events` table (`src/util/observability/log-store.ts`,
shaped as `@evlog/nuxthub`'s `evlog_events`, batched by evlog's drain pipeline into one insert, retried on
`SQLITE_BUSY`); it also goes to the host's `log.emit` sink when the host gave one (the dev server and `conciv-try`
print warnings and errors from it), or to stderr when it gave none, and to OTLP when an endpoint is set. An insert that
still fails is dropped and counted (`logs.level` answers `dropped`), never logged. Stored events are kept raw unless the `logRedact`
setting (namespace `conciv`, project then global, then the config `logRedact`, `false` by default; followed while the engine
runs, as `logLevel` is: `src/engine/settings/saved-log-level.ts`) is on: then each batch, the engine's events and the
widget's alike, goes through evlog's redaction before the insert (`redactLogEvent` from `@conciv/protocol/log-redact`:
evlog's built-ins but `email`, which reads a `@scope` path in a Vite deps file as an address, plus an email pattern that
takes hostname labels only and never starts inside a path). Stored events older than
`logRetention` (config, `7d` by default, `<n>d`, `<n>h` or `<n>m`) are deleted once at start and then every half of the
window. Agents read them with `logs.query` and `logs.tail`, run the cleanup with `logs.cleanup`, and the CLI has
`conciv logs` (`--level`, `--since`, `--grep` in any case, `--where` with a CEL condition whose `contains`, `startsWith` and `endsWith` ignore case and read `%` and `_` as text (SQL `LIKE ... ESCAPE`), `--follow`) and `conciv logs cleanup`. The login code a browser asks for
is not a log: it always reaches the host sink.

- `CONCIV_LOG_LEVEL`: `off` (the default), `error`, `warn`, `info`, `debug` or `trace`, in any case.

To look at a slow turn locally, run a viewer that accepts OTLP over HTTP, for example Jaeger:

```sh
docker run --rm -p 16686:16686 -p 4318:4318 jaegertracing/all-in-one
```

Start the process that runs the engine (the host's dev server or the `conciv` CLI) with `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` in its own environment; a turbo task drops variables it does not pass through, so run the dev server directly rather than through `turbo run dev`. Then open `http://127.0.0.1:16686`, pick the `conciv` service and sort the traces by duration. Spans are sent in batches every few seconds and when the engine stops.
