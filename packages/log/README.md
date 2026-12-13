# @internal/log

## Overview

The one way conciv logs. Every other package logs only through this package; `.oxlintrc.json` bans evlog's logging API
and `Effect.log*` everywhere else (`docs/agents/logging.md`). Private: never published, built by its own tsdown and
inlined by the packages that list it as a dev dependency (the private ones list it as a dependency).

Three entries. Code that runs in a browser imports only the first two.

- `@internal/log` (`src/index.ts`, shared, built for the browser): `Log.trace|debug|info|warn|error|fatal` for Effect
  code (`effect-api.ts`); plain code calls evlog's own `Log` interface (`log.info({message, ...fields})`,
  `log.error({message, error})`), never a wrapper of ours. `Log.info(message, fields?)` is
  `Effect.logInfo(message)` with `Effect.annotateLogs(fields)`; `Log.error(message, {cause, ...fields})` logs a `Cause`
  whose failure is an evlog structured error (`createError({message, cause})`, `evlog/src/error.ts`): the sentence with the
  original failure as its cause, because `evlog/effect`'s `loggerLayer` records an error line as `logger.error(error)` and
  drops the message (`layers.ts:35-45`). A composite `Cause` keeps its other failures in the `suppressed` field, and an
  `EvlogError` cause keeps its code, status, why, fix and link. The failure-to-error mapping mirrors evlog's
  `errorFromFailure` (`effect/cause.ts:18-23`), which `evlog/effect` does not export. There is no rest parameter, so data is fields. Also the Effect-to-evlog
  bridge `evlogLoggerLayer(fields?, write?)` (`effect-log.ts`): an Effect logger that writes each line as one evlog event
  with its annotations, its extra values (`readDetails`), its `Cause` as `error` (the rest in `suppressed`) and its span
  ids; each widget installs it with its own drain, the engine with its own `LogSettings.log`, Node host code with the
  default, evlog's `log`.
- `@internal/log/client` (`src/client/`, browser): `startWidgetLog(signal, options)` (`widget-log.ts`) returns one
  widget's `{log, layer, sendTo}`: evlog's `Log` type and an Effect logger layer that both push into that widget's own
  drain (`createDrainPipeline`, batches of 25 every 2 s, 2 attempts, a flush when the page turns hidden and when `signal`
  aborts), stamped `service: 'conciv-widget'`, masked in the browser when `redact` is on. The log is made before the
  engine: `sendTo({rpc, browserTab, widget})` (`WidgetLogTarget`) gives it the client whose `logs.write` it sends to,
  later. Each batch send first waits for the target (the pipeline sends one batch at a time and holds up to 1000 lines
  meanwhile, dropping the oldest to `onDropped`), then stamps every event with `browserTab` and `widget`, overwriting a
  field of that name the line set, so a line logged before the tab was known carries it too; the write timeout starts
  after that wait. A second `sendTo` is ignored. When `signal` aborts before `sendTo`, the waiting batches are
  undeliverable and printed to the console. It sets no evlog page-wide config, so two widgets on a page each reach their own engine. The engine's
  `LogSettings.log` keeps each event at the engine's level. An event the engine cannot take is dropped with evlog's
  one-line count.
- `@internal/log/server` (`src/server/`, Node):
  - `LogSettings` (`log-settings.ts`): the engine's level, redaction and drains as an Effect service; `log` (the per-line
    write with the level rule `kept` and the redaction), `rpc` (the drain, enricher and `exclude` of the rpc events),
    `callLevel` and `discardBelowLevel`, the level rule of rpc calls, and `discardUnitWithNothingToSay`, the rule of
    units: a unit is discarded when its level is below the engine's, or when it holds no error, no warning and no
    `requestLogs` entry at or above the engine's level (the entries the enrich keeps), so a unit that logged nothing is
    not a row. An rpc call is a row at its level even when it logged nothing. `log` shapes a line's fields with
    `createLogger(fields).getContext()` (as `withCauseError` in `effect-log.ts` records its error): evlog serializes an
    error in fields only inside a logger (`serializeErrorsIn`, private to `src/logger.ts`, called by `createLogger` and
    the logger's `set`/`error`, `dist/audit-*.mjs:688,1393,1463,1559`) and exports no serializer. Like every evlog logger
    (`createRequestLogger` and `evlog/effect`'s `withLogger` build theirs with `createLogger`), it is a no-op only when
    evlog's process-wide `enabled` is false (`logger.ts` `createLogger`, `audit-*.mjs:1388`); conciv never sets it
    (`startLogger` takes no `enabled`, and `initLogger` defaults it to true, `audit-*.mjs:770`). The rpc enrich masks
    the event in place, copying `redactEvent`'s clone onto it: `redactEvent` never mutates (`audit-*.mjs:499-525`),
    evlog's own in-place copy `assignRedactedEvent` is not exported (`middleware-*.mjs:245-247`), and the `redact`
    option cannot follow the engine's live redaction setting, since `@orpc/evlog` copies its options once when the
    plugin is built (`handler-plugin.js:28-29`); an enricher's contract is to mutate `ctx.event`
    (`middleware-*.mjs:258-262`).
  - `engineLogLayer` (`engine-log.ts`): the engine's drain (the log store's drain, OTLP when an endpoint is set, flushed
    when the layer closes, and a host's `logDrain`), `LogSettings` over it, the bridge to `LogSettings.log` and evlog's
    `loggerLayer` over the bridge, so an `Effect.log*` inside a unit lands on its event and every other one on the
    bridge. `Otlp` (`otlp.ts`): the OTLP drain, the trace exporter layer and the resource. `makeRunId`, `jsonText`
    (`shared.ts`), `createDrainBatches` (evlog's `createDrainPipeline`, for the log store).
  - Units (`unit.ts`): `unit(action, options?)` wraps an effect in evlog's `withLogger(action)` with the engine's own
    drain and enrich (`LogSettings.rpc`, never evlog's global config); an `Effect.ensuring` inside the unit runs
    `discardUnitWithNothingToSay` before `withLogger` finishes (`evlog/effect/unit.ts:96-99`), and a failure is recorded in `finish`
    after it (`withLogger.ts:39`), so evlog still emits it (`logger.ts:1158`). At `off` no unit is opened: the effect runs
    as it is. A unit's event is titled with its action (`message: action`), prefixed `<plugin id>.` in a plugin
    (`UnitPrefix`, set by `logContext`). The unit adds its logger to `LogSettings.openUnits` while it runs and removes
    it in the ensuring that discards below the level; a runner joins the logger in storage only while it is open (evlog
    has no emitted state, `logger.ts:976`). The current unit lives in one evlog
    logger storage (`unitStorage()`, evlog's `createLoggerStorage`), which the rpc plugin shares, so promise code reads
    it at the moment it calls a runner. `makeUnitRuntime(runner)` (or `contextUnitRuntime(context)`) is the only way
    engine code runs work: `runUnit`/`runUnitExit` join the caller's unit or open `action`, `runOwnUnit`/`forkUnit`
    always open their own (callbacks, timers, listeners, detached work), `forkEach(action, stream, handle)` runs a
    loop outside any unit with a unit around each handled event (`eachInUnit(name, stream, handle)` names each one from
    its event, the plugin API's `ctx.event.on` is built on it), `startOutsideUnits` builds long-lived services outside
    any unit (a service built inside a unit keeps its logger after the unit emitted, and evlog drops those lines,
    `logger.ts:976`), `runSyncInCurrentUnit` runs a synchronous step in the caller's unit or none (a new unit cannot
    finish synchronously), and `runInCurrentUnit` runs a step that is part of the caller's work, such as a row query,
    in the caller's open unit or none (it never opens a unit of its own). `logInUnit(action, line)` logs one line from
    a callback: it runs like `runUnit` but returns nothing and never rejects (`runPromiseExit`); when the run failed
    (the runtime was disposed, Effect's `ManagedRuntime.js:194`, or interrupted) the line is written by evlog's
    process-wide logger through `evlogLoggerLayer`, with `action` and `unitNotRun` (the cause), because the engine's
    settings and drains went with its runtime. `unitLog(units)` is evlog's `Log` type over `runSyncInCurrentUnit`, so a line logged inside an open unit is an entry of it and any other
    line is a row of its own (the promise plugin API's `ctx.log`). `promiseInUnit(run)` runs promise code under the
    current unit, `outsideUnit(run)` runs it
    under none (the HTTP servers), and `requestUnits(settings)` opens a unit per HTTP request on evlog's
    `defineFrameworkIntegration`, judged by the same unit rule when its response is not streamed, holding a streamed
    response's event until the body ends
    (`evlog/toolkit` `shouldDeferEmitForResponse`, `finishResponse`).
  - The rpc side (`rpc.ts`): `rpcEventsPlugin` (the `@orpc/evlog` plugin with `logAbort` and the `rpc <method>` title;
    `LogSettings.rpc.plugins` holds the evlog plugin that adds the call's logger to `openUnits` in `onRequestStart` and
    removes it in `onRequestFinish`, after the event emitted, `evlog` `createMiddlewareLogger`, so a streamed call's
    logger stays open until its body ends), `makeEngineLevelGate` (the oRPC middleware that runs `discardBelowLevel` on
    the call's logger when the procedure returns, or, when its output is an async iterator, when that iterator ends
    unless it failed: `@orpc/shared`'s `wrapAsyncIterator` `onError` and `onFinish`, `iterator.js:6-36`, the same
    wrapper `@orpc/evlog` finishes a streamed event with, `handler-plugin.js:60-80`), `requestLogger`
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

- `startLogger` and `startStderrLog` set evlog's process-wide config. Nothing else here does; browser code never does.

## Verification

- `pnpm turbo run typecheck --filter=@internal/log`, `pnpm turbo run build --filter=@internal/log` and
  `pnpm turbo run test --filter=@internal/log`. The level rules are unit tests here (`test/unit/log-settings.unit.test.ts`:
  a unit through `unit` and `engineLogLayer`, an rpc call through evlog's `createRequestLogger` and
  `discardBelowLevel`); the rest of the behaviour is held by the tests of the packages that use it (`backend-defaults`'
  logs and observability tests).
