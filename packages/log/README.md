# @internal/log

## Overview

The one way conciv logs. Every other package logs only through this package; `.oxlintrc.json` bans evlog's logging API
and `Effect.log*` everywhere else (`docs/agents/logging.md`). Private: never published, built by its own tsdown and
inlined by the packages that list it as a dev dependency (the private ones list it as a dependency).

Three entries. Code that runs in a browser imports only the first two.

- `@internal/log` (`src/index.ts`, shared, built for the browser): `Log.trace|debug|info|warn|error|fatal` for Effect
  code and `log.*` for plain code (`effect-api.ts`, `plain-api.ts`). `Log.info(message, fields?)` is
  `Effect.logInfo(message)` with `Effect.annotateLogs(fields)`; `Log.error(message, {cause, ...fields})` logs the cause as a
  `Cause` (a given `Cause` as it is, any other value as `Cause.fail`), which is how `evlog/effect`'s `loggerLayer` records an
  error (`layers.ts:28-46`). There is no rest parameter, so data is fields. `log.info(message, fields?)` is evlog's
  `log.info({message, ...fields})`, and `log.error(message, {cause})` puts the cause under `error`. Also the Effect-to-evlog
  bridge `evlogLoggerLayer(fields?, write?)` (`effect-log.ts`): an Effect logger that writes each line as one evlog event
  with its annotations, its extra values (`readDetails`), its `Cause` as `error` (the rest in `suppressed`) and its span
  ids; the browser installs it with evlog's global `log`, the engine with its own `LogSettings.log`.
- `@internal/log/client` (`src/client/`, browser): `startPageLog(level, redact, drain?)` and `printWidgetEvent`
  (`page-log.ts`), and the widget's drain:
- `client/widget-log.ts`: `startWidgetLog`, the widget's side of the page's one evlog logger (`startPageLog`, `client/page-log.ts`, also started by `@conciv/app`'s `createConciv` and the bundler's widget start, before the widget has an engine client, so an early event prints at the page's level). The widget never follows the engine's level: when it has its client it starts the logger at the lowest level, silent, stamping `service: 'conciv-widget'`, with one drain built as evlog's `createHttpLogDrain` builds its own (`createDrainPipeline` with batches of 25 every 2 s and 2 attempts, a flush when the page turns hidden), around a transport that calls the engine client's `logs.write` (any client with that method: the package depends on no client) (a write not answered within 5 s fails, as evlog's HTTP drain times out). The engine's `LogSettings.log` keeps each event at the engine's level and masks it with the engine's redaction. An event the engine cannot take (not signed in yet, unreachable, a failed or timed-out write, a full buffer) is handed by the pipeline's `onDropped` to evlog's browser console logger (`evlog/client`), which prints it at the page's level; nothing else is printed in the page. When the widget goes (its signal aborts) the visibility listener is removed and the pipeline is flushed once: a write the abort cuts is not retried, so what is left goes to `onDropped` at once, and an event logged after that is printed the same way without being buffered. When the page asks for redaction (`logRedact`), the logger masks before it sends: evlog masks events in the browser only through `initLogger`'s `redact`, so with it on the engine receives events already masked.
- `@internal/log/server` (`src/server/`, Node):
  - `LogSettings` (`log-settings.ts`): the engine's level, redaction and drains as an Effect service; `log` (the per-line
    write with the level rule `kept` and the redaction), `rpc` (the drain, enricher and `exclude` of the rpc events),
    `callLevel` and `discardBelowLevel`, the one level rule of rpc calls and units.
  - `engineLogLayer` (`engine-log.ts`): the engine's drain (the log store's drain, OTLP when an endpoint is set, flushed
    when the layer closes, and a host's `logDrain`), `LogSettings` over it, the bridge to `LogSettings.log` and evlog's
    `loggerLayer` over the bridge, so an `Effect.log*` inside a unit lands on its event and every other one on the
    bridge. `Otlp` (`otlp.ts`): the OTLP drain, the trace exporter layer and the resource. `makeRunId`, `jsonText`
    (`shared.ts`), `createDrainBatches` (evlog's `createDrainPipeline`, for the log store).
  - Units (`unit.ts`): `unit(action, options?)` wraps an effect in evlog's `withLogger(action)` with the engine's own
    drain and enrich (`LogSettings.rpc`, never evlog's global config); an `Effect.ensuring` inside the unit runs
    `discardBelowLevel` before `withLogger` finishes (`evlog/effect/unit.ts:96-99`), and a failure is recorded in `finish`
    after it (`withLogger.ts:39`), so evlog still emits it (`logger.ts:1158`). At `off` no unit is opened: the effect runs
    as it is. `makeRunUnit(runtime)` gives `runUnit(action, effect, options?)`, the effect run as a unit on that runtime.
  - The rpc side (`rpc.ts`): `rpcEventsPlugin` (the `@orpc/evlog` plugin with `logAbort` and the `rpc <method>` title),
    `makeEngineLevelGate` (the oRPC middleware that runs `discardBelowLevel` on the call's logger), `requestLogger`
    (`@orpc/evlog`'s `getEvlogLogger`) and `EvlogLogger`.
  - The host side: `startLogger(level, options)` (evlog's `initLogger` with `LOG_REDACTION`, `start-logger.ts`, shared
    with the page logger), `startStderrLog(service, level, redact)` and `writeEventToStderr` (`host-log.ts`), the CLI's and
    `conciv-try`'s logger.

## Invariants

- The browser entries cannot reach server code: tsdown builds `index` and `client` with `platform: 'browser'` and
  `failOnWarn`, so a `node:` import there fails the build; `./server` has no browser or import condition in `exports`,
  so a browser bundle cannot resolve it; lint bans `src/server/**` from `src/*.ts` and `src/client/**`, and
  `@internal/log/server` in browser packages (`conciv/one-way-to-log`); `@conciv/app`'s widget build fails when the widget
  bundle reaches a Node module or `evlog/toolkit` (`noServerCodeInWidget`, `packages/app/vite.config.ts`).
- Effect matches services by their string key, so `LogSettings.Service` and evlog's `EvlogLogger` match across the
  bundles that inline this package.
- Types are built (`dts`, unbundled) and inlined into the consumers' declarations; nothing published names
  `@internal/log`.

## Side Effects

- `startLogger`, `startPageLog`, `startStderrLog` set evlog's process-wide (or page-wide) config. Nothing else here does.

## Verification

- `pnpm turbo run typecheck --filter=@internal/log` and `pnpm turbo run build --filter=@internal/log`. The behaviour is
  held by the packages that use it (`backend-defaults`' logs journeys, the widget's page logs) and, in round B3, by the
  logging guard journey in `backend-defaults`.
