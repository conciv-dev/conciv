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
- Plain code: `log.*` from `@internal/log`, the same signatures, over evlog's `log`.
- Never `Effect.log*`, `Effect.annotateLogs`, `Effect.withLogSpan`, `Logger.*`, `References.MinimumLogLevel` or
  `References.CurrentLogAnnotations`, evlog's `log`, `initLogger`, `createLogger` or `createRequestLogger`, or `console.*`
  in product code. evlog's error API (`createError`, `defineErrorCatalog`, `EvlogError`, the types) stays allowed.

## The three entries, and who imports which

| Entry                  | Runs in | Holds                                                                                                                                                                                               | Imported by                                                                |
| ---------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `@internal/log`        | both    | `Log`, `log`, `LogFields`, `LogFailure`, the Effect-to-evlog bridge `evlogLoggerLayer`                                                                                                              | any package                                                                |
| `@internal/log/client` | browser | `startPageLog`, `printWidgetEvent`, `startWidgetLog`                                                                                                                                                | `@conciv/app`, `frontend-defaults`, the unplugin's widget start            |
| `@internal/log/server` | Node    | `LogSettings`, `engineLogLayer`, `Otlp`, `unit`, `makeUnitRuntime`, `rpcEventsPlugin`, `makeEngineLevelGate`, `requestLogger`, `EvlogLogger`, `startLogger`, `startStderrLog`, `writeEventToStderr` | engine-process packages, `serve`, the CLI, `try`, the unplugin's host side |

Browser code (`client`, `frontend-*`, `app`, `ui-kit-*`, plugins' `.tsx`) never imports `@internal/log/server`: its
`exports` entry has only a `node` condition, so a browser bundle cannot resolve it, and lint refuses it.

## Units

- A unit is one piece of engine work with one log event: an rpc call (the `@orpc/evlog` plugin opens it), an HTTP
  request (`requestUnits`), or a `unit(action)` / `runUnit(action, effect)` from `@internal/log/server` (evlog's
  `withLogger` with the engine's own drain and enrich, never evlog's global config). Every line logged inside lands on
  that event (`requestLogs`), and its fields merge into it. Its `message` is its action.
- The engine's runtime handles (`EngineRuntime`, the plugin host) hand out no bare runner: `runUnit`/`runUnitExit`
  join the caller's unit or open one, `runOwnUnit`/`forkUnit` always open one (callbacks, timers, listeners),
  `forkEach` puts a unit around each handled event of a loop, `startOutsideUnits` builds long-lived services, and
  `runSyncInCurrentUnit` runs a synchronous step. A callback never joins: it runs after the unit that registered it
  ended, and evlog drops lines logged on an emitted event (`logger.ts:976`).
- A log message is a constant sentence; the data goes in fields, a forwarded foreign message in `detail`
  (`conciv/one-way-to-log` refuses a template with expressions or a variable as the first argument).
- Inside a unit the level rule runs before the unit ends: when the unit's level (`fatal`, else `error` when it holds an
  error, else `warn` when it warned, else `info`) is below the engine's level, the event is discarded. A unit that fails
  is still emitted (evlog keeps error events). At `off` no unit is opened.
- The framework opens the units (Bus handlers, the job runner, scheduled tasks, watcher callbacks, plugin activation,
  engine start and stop, a chat turn, the MCP route), not the call sites. One unit per handled event: lines in one unit
  merge their fields, so a coarse unit loses data when two lines set the same key.
- Engine work never starts outside a unit: no bare `Effect.runFork|runPromise|runSync|runCallback` in engine-process
  packages (`backend-*`, `harness`, `serve`, `home`, plugins' engine parts).

## What stays outside units, and why

These log through the per-line bridge (`evlogLoggerLayer` to `LogSettings.log`), one row per line:

- the log store's drain and flush and the OTLP export: a unit there would log about logging;
- `ctx.logs.tail` consumers: a unit that logs per stored row could feed itself;
- the loops and followers themselves: a unit emits when its work ends, so around a forever-loop it emits once, at
  stop; the unit goes around each handled event instead;
- one-line timer callbacks;
- a plugin's own fibers: the plugin's layer is built with the loggers and not the activation's unit
  (`logContext`), so a fiber the plugin forks does not keep the `plugins.activate` event after it ended.

A file whose bare runner stays is listed in `conciv/one-way-to-log`'s `outsideUnits` option with its reason.

## The bans

- `.oxlintrc.json` `no-restricted-imports`: evlog's `log`, `initLogger`, `createLogger`, `createRequestLogger`, and
  `evlog/client`, `evlog/pipeline`, `evlog/http`, `evlog/effect`, `evlog/toolkit`, `evlog/otlp`, `evlog/browser`,
  `@orpc/evlog`. Allowed only in `packages/log/**`; inside it, `src/*.ts` and `src/client/**` may not import
  `src/server/**`.
- `conciv/one-way-to-log` (`packages/oxlint-plugin`): `Effect.log*` and friends, `Logger.*`, the log `References`,
  bare `Effect.run*` in the engine files, `console.*` in product code (the CLI files that print their own output are
  listed in the rule's options; tests, build scripts and config files are not product code), `@internal/log/server` in
  browser files, and `@internal/log` in plugins.
- Tests are not exempt from the import bans: tests reach logging through the same package.
- `@internal/publish` is the one exception: CI runs it from source before anything is built, so it keeps its own
  logger (`publish/src/log.ts`).
