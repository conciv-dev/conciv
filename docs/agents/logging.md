# Logging: the one way

Read this before writing a log line, starting background work, or touching evlog. The design is
`docs/specs/logging-one-way.md`; the places still to clean are `docs/specs/logging-one-way.inventory.md`.

## Write a log line

- All logging goes through `@internal/log`. A plugin uses `Log` from its plugin API (`@conciv/backend-plugin-api/effect`,
  `@conciv/frontend-plugin-api`), never `@internal/log` itself.
- Effect code: `Log.trace|debug|info|warn|error|fatal(message, fields?)` from `@internal/log`. The data is the second
  argument, an object, and it becomes fields of the event. An error goes as `cause`:
  `Log.error('the settings could not be written', {path, cause: error})`. It travels as a `Cause`, the way evlog records
  an error. There is no rest parameter, so data cannot become message text.
- Plain code: evlog's own `Log` interface, nothing of ours: `log.info({message: 'the engine started', port})`,
  `log.error({message: 'the settings could not be written', error})`. The host processes (the CLI, the bundler plugin,
  `conciv-try`) import evlog's `log` directly. In the browser each widget owns its logger: Solid code calls `useLog()`
  from `@conciv/frontend-plugin-api/host` once in its component or factory body, a plugin uses `ctx.log`, and Effect
  code keeps `Log.*` on a runtime given the widget's layer (`WidgetLogContext`). A kit reports a failure through its
  existing callback, and code outside any widget uses `reportError`. Engine-process code (`backend-*`, `harness`, `serve`, `home`, the
  plugins' engine parts) never imports it: it is evlog's process-wide logger, which skips the engine's level, redaction
  and units. Plain engine code takes the logger the engine hands it (`unitLog(units)`, e.g. the harness registry's
  `logger`). A promise plugin logs with
  `ctx.log` (`unitLog` from `@internal/log/server`): inside an open unit (an `event.on` handler, a tool call, an rpc
  call) the line is an entry of that unit, otherwise a row of its own.
- Never `Effect.log*`, `Effect.annotateLogs`, `Effect.withLogSpan`, `Logger.*`, `References.MinimumLogLevel` or
  `References.CurrentLogAnnotations`, evlog's `log`, `initLogger`, `createLogger` or `createRequestLogger`, or `console.*`
  in product code. evlog's error API (`createError`, `defineErrorCatalog`, `EvlogError`, the types) stays allowed.

## The three entries, and who imports which

| Entry                  | Runs in | Holds                                                                                                                                                                                               | Imported by                                                                |
| ---------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `@internal/log`        | both    | `Log`, `LogFields`, `LogFailure`, the Effect-to-evlog bridge `evlogLoggerLayer`, `evlogLog`                                                                                                         | any package                                                                |
| `@internal/log/client` | browser | `startWidgetLog`, `evlogLog`                                                                                                                                                                        | `frontend-defaults`, `frontend-plugin-api`                                 |
| `@internal/log/server` | Node    | `LogSettings`, `engineLogLayer`, `Otlp`, `unit`, `makeUnitRuntime`, `rpcEventsPlugin`, `makeEngineLevelGate`, `requestLogger`, `EvlogLogger`, `startLogger`, `startStderrLog`, `writeEventToStderr` | engine-process packages, `serve`, the CLI, `try`, the unplugin's host side |

Browser code (`client`, `frontend-*`, `app`, `ui-kit-*`, plugins' `.tsx`) never imports `@internal/log/server`: its
`exports` entry has only a `node` condition, so a browser bundle cannot resolve it, and lint refuses it.

## Units

- A unit is one piece of engine work with one log event: an rpc call (the `@orpc/evlog` plugin opens it), an HTTP
  request (`requestUnits`), or a `unit(action)` / `runUnit(action, effect)` from `@internal/log/server` (evlog's
  `withLogger` with the engine's own drain and enrich, never evlog's global config). Every line logged inside lands on
  that event (`requestLogs`), and its fields merge into it. Its `message` is its action. A plugin's `unit(action)` is
  named `<plugin id>.<action>` (the plugin's context carries the prefix, `logContext`). `unit` requires `LogSettings`
  in its type: without it a unit would be a silent no-op.
- A unit is joined only while it is open. The unit owns that state: it adds its logger to `LogSettings.openUnits`
  when it starts and removes it in the same ensuring that runs the level discard; `requestUnits` does the same for
  its loggers, and an evlog plugin in `LogSettings.rpc.plugins` does it for each rpc call's logger (`onRequestStart`,
  `onRequestFinish`), so a streamed call stays open until its body ends. `runUnit`/`runUnitExit`/`runSyncInCurrentUnit` join the logger in evlog's storage only
  while it is open; a callback that runs after its unit ended opens its own unit, named for the work at its call site.
- An error line keeps its sentence: `Log.error(message, {cause})` records an evlog structured error
  (`createError({message, cause})`) whose cause is the original failure, the other failures of a composite `Cause`
  go in `error.suppressed` (where evlog's own unit puts them), and an `EvlogError` the caller passes keeps its code, status, why, fix and link.
- A kept event stores no line below the engine's level: `LogSettings.rpc.enrich` drops the `requestLogs` entries
  below it before the drain.
- The engine's runtime handles (`EngineRuntime`, the plugin host) hand out no bare runner: `runUnit`/`runUnitExit`
  join the caller's unit or open one, `runOwnUnit`/`forkUnit` always open one (callbacks, timers, listeners),
  `logInUnit(action, Log.*(...))` logs one line from a callback (it joins the caller's open unit or opens `action`,
  returns nothing and never rejects),
  `forkEach` puts a unit around each handled event of a loop, `startOutsideUnits` builds long-lived services, and
  `runSyncInCurrentUnit`/`runInCurrentUnit` run a step of the caller's work in its open unit or none. A row query is
  not a piece of work: `RowStore.run` and every call that only reads or writes rows join the open unit or run with
  none. A callback never joins: it runs after the unit that registered it
  ended, and evlog drops lines logged on an emitted event (`logger.ts:976`).
- A log message is a constant sentence; the data goes in fields, a forwarded foreign message in `detail`
  (`conciv/one-way-to-log` refuses a template with expressions or a variable as the first argument).
- Inside a unit the level rule runs before the unit ends: when the unit's level (`fatal`, else `error` when it holds an
  error, else `warn` when it warned, else `info`) is below the engine's level, the event is discarded. A unit is a row
  only when it has something to say: one that holds no error, no warning and no `requestLogs` entry at or above the
  engine's level (the entries the enrich keeps) is discarded too, so a handled event whose handler logged nothing
  stores no row (`LogSettings.discardUnitWithNothingToSay`, run by `unit` and `requestUnits`, which judges a streamed
  response when its body ends, before evlog emits). A unit that fails
  is still emitted (evlog keeps error events). At `off` no unit is opened. An rpc call is judged by its level only (it is a row even when it logged nothing) when its
  procedure returns, or, for a streamed procedure, when its stream ends (done, cancelled or failed; `makeEngineLevelGate`
  wraps the output iterator with `@orpc/shared`'s `wrapAsyncIterator`, as `@orpc/evlog` does to finish the event), so a
  line its body logs after it answered still raises the call's level.
- An event handler opens its unit: `ctx.event.on(types, handle)` (Effect and promise plugin APIs) and the promise
  plugin API's rpc `events.on(name, handle)` run the loop outside any unit and open one unit per handled event,
  `<plugin id>.<event type>`; the engine's own Bus handlers use
  `eachInUnit(action, stream, handle)`. Raw `ctx.event.subscribe` stays for consumers that do not handle events one by
  one (a stream they return or transform, a change signal they fold).
- The framework opens the units (Bus handlers, the job runner, scheduled tasks, watcher callbacks, plugin activation,
  engine start and stop, a chat turn, the MCP route), not the call sites. One unit per handled event: lines in one unit
  merge their fields, so a coarse unit loses data when two lines set the same key.
- Engine work never starts outside a unit: no bare `Effect.run*` runner (`runFork`, `runPromise`, `runSync`,
  `runCallback`, their `*With` forms, `runPromiseExit`, `runSyncExit` and theirs) in engine-process packages
  (`backend-*`, `harness`, `serve`, `home`, plugins' engine parts), nor one on a `ManagedRuntime` the file makes.
- A runner's promise is never dropped: `runUnit`, `runOwnUnit`, `runInCurrentUnit` and `runUnitExit` reject once their
  runtime is closed (Effect's `ManagedRuntime.dispose` replaces its context with `Effect.die("ManagedRuntime disposed")`,
  `effect/dist/ManagedRuntime.js:194`, and `runPromise` rejects with that cause, `effect/dist/internal/effect.js:2612-2619`),
  so `void runtime.runUnit(...)` is an unhandled rejection. Await or return the promise; to log from a callback use
  `logInUnit`. Its line is run with `runPromiseExit`, which never rejects (`internal/effect.js:2600-2607`); when that
  exit failed (the runtime was closed, or the run was interrupted) the same line is written by evlog's process-wide
  logger (`evlogLoggerLayer(fields)`, evlog's `log`) with `action` and `unitNotRun` (the cause) as fields: the engine's
  settings, drains and store went with its runtime, and the host's logger is the one still running, so the line is
  printed at the host's level and redaction instead of vanishing.

## What stays outside units, and why

These log through the per-line bridge (`evlogLoggerLayer` to `LogSettings.log`), one row per line:

- the log store's drain and flush and the OTLP export: a unit there would log about logging;
- `ctx.logs.tail` consumers: a unit that logs per stored row could feed itself;
- the loops and followers themselves: a unit emits when its work ends, so around a forever-loop it emits once, at
  stop; the unit goes around each handled event instead;
- one-line timer callbacks;
- a plugin's own fibers: the plugin's layer is built with the loggers and not the activation's unit
  (`logContext`), so a fiber the plugin forks does not keep the `plugins.activate` event after it ended.

A bare runner that stays is listed in `conciv/one-way-to-log`'s `outsideUnits` option as `<file>#<function>` with its
reason: code that runs before any engine runtime exists (the config and env reads), and the log store's own drain
batching (logging about logging). A file is never exempt as a
whole. Drizzle queries are Effects and run through the runtime the caller holds (`RowStore.run`).

## The bans

- `.oxlintrc.json` `no-restricted-imports`: evlog's `log`, `initLogger`, `createLogger`, `createRequestLogger`, and
  `evlog/client`, `evlog/pipeline`, `evlog/http`, `evlog/effect`, `evlog/toolkit`, `evlog/otlp`, `evlog/browser`,
  `@orpc/evlog`. Allowed only in `packages/log/**`; inside it, `src/*.ts` and `src/client/**` may not import
  `src/server/**`.
- `conciv/one-way-to-log` (`packages/oxlint-plugin`): `Effect.log*` and friends, `Logger.*`, the log `References`,
  bare `Effect.run*` in the engine files, `console.*` in product code (the CLI files that print their own output are
  listed in the rule's options; tests, build scripts and config files are not product code), `@internal/log/server` in
  browser files, `@internal/log` in plugins, the plain `log` from `@internal/log` in the engine files (a type import
  stays allowed), and a `runUnit`/`runOwnUnit`/`runInCurrentUnit`/`runUnitExit` call whose promise is dropped (`void`
  or a bare expression statement).
- Tests are not exempt from the import bans: tests reach logging through the same package.
- `@internal/publish` is the one exception: CI runs it from source before anything is built, so it keeps its own
  logger (`publish/src/log.ts`).
