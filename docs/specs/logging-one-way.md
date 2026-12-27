# Logging: one way, owned by `@internal/log`

Status: done (2026-12-08), on `feat/engine-logs-through-evlog` for PR #1473. No follow-up issues. The rounds that built it (B1 to B8) and what they changed beyond this spec are listed under "As built" at the end.

## Problem

Logging in conciv is spread over the whole repo and drifts:

- About 290 `Effect.log*` calls. About 210 of them pass their data as extra arguments. Inside an evlog unit or rpc call, evlog's `loggerLayer` turns that data into message text (`evlog/src/effect/layers.ts:21-46`), so the fields are lost.
- 67 files import evlog's process-wide `log`, `initLogger` or `createLogger` directly. Engine-process code that does so bypasses the engine's per-engine level and redaction.
- About 110 bare `Effect.run*` calls in engine-process packages start work outside any unit of work. Their log lines are loose rows with no grouping.
- The file watcher's error callbacks (`backend-app-api/src/core/filesystem/watcher.ts:237, 296, 299, 313`) run on Effect's default services. Their errors print through Effect's console logger and never reach evlog or the log store. This is a bug on main too.
- `@conciv/errors` holds logging code (`effect-log`, `startLogger`, `startPageLog`, `printWidgetEvent`, `LOG_REDACTION`) next to the error catalogs.
- Nothing stops new code from adding another logging path. CONCIV-75 needed 15 review rounds because each round found hand-written copies of things evlog ships.

The full list of places is in `logging-one-way.inventory.md`.

## Solution

One package, `@internal/log` (`packages/log`, private, inlined where it is used, like `@internal/logs-query`), owns all logging. Every other package logs only through it, and lint bans the other ways. Effect matches services by their string key (`effect/dist/Context.js:573`), so services defined in the inlined package still match across the published bundles.

The same pattern as Ark UI: only `ui-kit-system` may import `@ark-ui`, and `.oxlintrc.json` bans it everywhere else.

## User stories

1. As a conciv developer, I write `Log.info('plugin loaded', {pluginId})` and the stored row has `pluginId` as a field, so I can filter on it in Insights.
2. As a conciv developer, I cannot import evlog's `log` or call `Effect.log` in a product package: lint stops me and names `@internal/log`.
3. As a conciv developer, I start background engine work with `runUnit('plugins.activate', effect)` and get one log event for the whole pass, with every line of it inside.
4. As a conciv developer, I cannot start engine work outside a unit, because the runtime handle I get has no bare `runFork`.
5. As a plugin author, I log through the plugin API's `Log`, and each event my plugin handles is one unit named after my plugin and the event.
6. As a person using conciv, the Logs table shows one row per piece of engine work (an rpc call, a plugin activation, a chat turn), with its lines inside.
7. As a person using conciv, at log level `off` nothing is printed, stored or exported.
8. As a person using conciv, the log level and redaction I set apply to every engine row, whichever package wrote it.
9. As a person using conciv, an error in a file watcher callback shows up in the Logs table.
10. As a reviewer, the guard test fails when a new engine row is not an rpc event, a named unit or an allowed one-line event, or when a row's message holds data that was turned into text.
11. As an agent working in this repo, `docs/agents/logging.md` tells me the one way to log before I write code.

## Implementation decisions

### The package: `@internal/log`

Three entries. Code that runs in the browser imports only the first two.

- `@internal/log`, shared and safe in both: the `Log` API for Effect code (`Log.trace|debug|info|warn|error|fatal`), the `log` API for plain code (same names, same shape), and the shared types. It imports only `effect` and evlog's browser-safe parts.
- `@internal/log/client`, browser only: the page logger and the widget's drain pipeline (today's `startPageLog`, `startWidgetLog`, `printWidgetEvent`), on `evlog`, `evlog/client` and `evlog/pipeline`.
- `@internal/log/server`, Node only:
  - per-engine log settings (today's `LogSettings`: level, redaction, the drains, OTLP);
  - the Effect bridge and `loggerLayer` setup, and units (`runUnit`, `unit`);
  - the rpc side (the `@orpc/evlog` plugin options, the level gate, `requestLogger(context)`);
  - the dev server's and CLI's own logger and the host drains (today's `host-log.ts`, `try/src/log.ts`, `cli/src/log.ts`).

  It is free to use `evlog/toolkit` (which imports `node:async_hooks`), `evlog/otlp` and Node APIs.

The client cannot reach server code, by construction:

- `packages/log` builds `index` and `client` with `platform: 'browser'` and `server` with `platform: 'node'`. A `node:` import, or a module that needs one, reached from `index` or `client` fails the build.
- The package's `exports` map has no browser condition for `./server`, so a browser bundle that imports it fails to resolve.
- Inside the package, `src/client/**` and `src/index.ts` may not import `src/server/**` (a `no-restricted-imports` override).
- Lint bans `@internal/log/server` in browser packages: `client`, `frontend-*`, `app`, `ui-kit-*`, and the plugins' browser parts.
- The widget bundle check (`@conciv/app` build) asserts that no `node:` module and no `evlog/toolkit` is in `conciv-widget.global.js`.

What moves in:

- From `@conciv/errors`: `effect-log`, `startLogger`, `startPageLog`, `printWidgetEvent`, `LOG_REDACTION`. `@conciv/errors` keeps only error catalogs and error helpers.
- From `backend-defaults/src/util/observability`: `log-settings.ts`, the drain and OTLP wiring, the level gate. The log store stays in backend-defaults (it is storage) and takes a drain from the package.
- From `client/src/log/widget-log.ts`, `serve/src/rpc.ts` (`rpcEventsPlugin`, `titledRpcEvent`), `unplugin/src/core/host-log.ts`, `try/src/log.ts`, `cli/src/log.ts`.

The plugin APIs (`@conciv/backend-plugin-api`, `@conciv/frontend-plugin-api`) re-export `Log` and the plugin-facing unit runner. Plugins import only the plugin APIs, as today.

`@internal/publish` is the one exception: CI runs it from source before anything is built, so it cannot import a built package. It keeps its own small logger (`publish/src/log.ts`), and the lint override for `packages/publish` says why.

### The `Log` API: data is fields by construction

- `Log.info(message: string, fields?: LogFields): Effect<void>` is `Effect.log(message)` with `Effect.annotateLogs(fields)`. There is no rest parameter, so data cannot become message text.
- `Log.error(message: string, failure?: {cause?: unknown} & LogFields)`: the error travels as a `Cause` (`Effect.logError(message).pipe(Effect.annotateLogs(...), ...)` with the cause), which is how evlog records an error (`layers.ts:28-33, 39`).
- The plain `log` API for non-Effect code has the same signatures and calls evlog's `log[level]({message, ...fields})`. On the server, a promise plugin's `ctx.log` has the same signatures over `Log.*` run in the caller's open unit or none (`unitLog`), so its line inside an event handler, a tool call or an rpc call is an entry of that unit.

### Units: opened by the framework, not at call sites

- `runUnit(action, effect, options?)` and the combinator `unit(action)` wrap evlog's `withLogger(action, {drain, enrich, plugins})` with the engine's own options. They never touch evlog's process-wide config.
- Inside every unit: the level rule (when the unit ends below the engine's level, `discard()`; evlog keeps error events anyway, `logger.ts:1158`), the same rule as the rpc level gate. At `off` no unit is opened.
- The runtime handle the engine and plugins get exposes only unit-opening runners. `pluginHost.runFork` and `runPromise` are replaced by `runUnit`, so engine work cannot start outside a unit.
- The framework's building blocks open the units, so their callers never do: Bus subscription handlers (`<plugin>.<event>`), the job runner (`job.<kind>`), scheduled and retention tasks (`logs.cleanup`, `history.cleanup`, `servers.refresh`, `integration.expire-attempts`), watcher callbacks, the plugin activation pass (`plugins.activate`), engine start, stop and register, the settings writer, integration attempts, session deletion, Code Mode runs, `chat.idle`, and the MCP route (`mcp.request`).
- A chat turn becomes one unit, `chat.turn`. The turn runner (`backend-defaults/src/ai/delivery.ts:107`) gives the turn's logger to each Effect it runs, because a turn is a promise that enters the runtime many times (`effect/unit.ts:90-100` covers one effect and its forks only).
- Inside an rpc call the call is the unit: the call's logger is provided as `EvlogLogger` (today `engine/api/rpc/mount.ts:172`).
- Stays outside any unit, on the per-line bridge, on purpose: the log store's drain and flush and the OTLP export (a unit there would log about logging), `ctx.logs.tail` consumers (they could feed themselves), the loops and followers themselves (a unit emits when its work ends, so a unit around a forever-loop emits once at stop; the unit goes around each handled event instead), and one-line timer callbacks.
- Units stay per event. Lines in one unit merge their annotations into one event (`layers.ts:44`), so a coarse unit loses data when two lines annotate the same key.

The full list of roots with file:line, the proposed action names and the tests each one changes is in the round-15 report, section "Part B step 1". It moves into this spec's appendix during round B1.

### The bans

In `.oxlintrc.json`, with an override that allows them in `packages/log/**` only (same shape as the Ark UI ban):

- `no-restricted-imports`:
  - from `evlog`: `log`, `initLogger`, `createLogger`, `createRequestLogger`. evlog's error API (`createError`, `defineErrorCatalog`, `EvlogError`, types) stays allowed.
  - the subpaths `evlog/client`, `evlog/pipeline`, `evlog/http`, `evlog/effect`, `evlog/toolkit`, `evlog/otlp`, `evlog/browser`, and `@orpc/evlog` with its subpaths.
- A new rule in `packages/oxlint-plugin`, `conciv/one-way-to-log`, for what an import ban cannot see:
  - `Effect.log`, `Effect.logTrace|Debug|Info|Warning|Error|Fatal`, `Effect.annotateLogs`, `Effect.withLogSpan`;
  - `Logger.*` and `References.MinimumLogLevel`, `References.CurrentLogAnnotations`;
  - bare `Effect.runFork`, `Effect.runPromise`, `Effect.runSync`, `Effect.runCallback`, their `*With` forms, `Effect.runPromiseExit`, `Effect.runSyncExit` and theirs, and the same runners on a `ManagedRuntime` the file makes with `ManagedRuntime.make`, in engine-process packages (`backend-*`, `harness`, `serve`, `home`, plugins' engine parts). A runtime received from elsewhere (a parameter, an import, `FiberHandle.makeRuntime`) is not seen;
  - `console.*` in product code. Allowed only in the files that print a CLI's own output (listed in the rule's options) and in build scripts;
  - the plain `log` from `@internal/log` (a value import) in engine-process packages: it is evlog's process-wide logger. Engine code that is not Effect takes the logger the engine hands it (`unitLog(units)`), as the harness registry does;
  - a `runUnit`, `runOwnUnit`, `runInCurrentUnit` or `runUnitExit` whose promise is dropped (`void` or a bare statement): it rejects once its runtime is disposed. A line logged from a callback goes through `logInUnit(action, line)`, which never rejects and, once the runtime is gone, writes the line with evlog's process-wide logger.
- Tests are not exempt from the import bans: tests reach logging through the same package.

What is construction and what is lint: the `Log` signatures, `runUnit` as the only runner, and the framework-opened units are construction. `Effect.log` and `console` stay reachable from the language, so for those the rule is the guard.

### The guard test

One journey in `backend-defaults` drives a real engine through start, an rpc call, a plugin activation, a background job and a chat turn with the fake harness. It then reads every stored engine row and asserts:

- each row is an rpc event (`rpc` set), a named unit (`action` set), or an allowed one-line event (the per-line bridge, from the list of places that stay outside units);
- no row's `message` holds data that was turned into text (no `{`, `[object`, or a key-value rendering of an object after the message text).

### Docs

- `docs/agents/logging.md`: the one way to log, the units, what stays outside units and why, the bans.
- `AGENTS.md`, "Read first": "`docs/agents/logging.md`: before writing a log line, starting background work, or touching evlog."
- `docs/agents/packages.md`: a row for `@internal/log`.

## Testing decisions

- A test does what a user does, against the real engine or the fake engine, never mocks (AGENTS.md).
- Extend existing journeys; the guard test is the one new journey.
- Steps that change because a line moves into a unit (from the round-15 map): `start.it.test.ts:101-103` ("watcher started" becomes an entry of `plugins.activate`), `start.it.test.ts:161-165` ("engine started" becomes the `engine.start` event), `integration.it.test.ts:125-129`, `app.it.test.ts:29-41`. Each reads the line from its unit's event.
- Lint rule tests: `packages/oxlint-plugin` tests for `conciv/one-way-to-log`, in the style of the existing rules' tests.
- The watcher fix: a step that makes a watcher callback fail and reads the error from the Logs query.

## Rounds

1. B1, the package and the guards: `@internal/log` with the moved code, `Log`, `runUnit`, the level rule, no units at `off`, the lint bans, the `conciv/one-way-to-log` rule, the guard test, the docs. Lint and the guard test now fail, and their failures are the list of places to clean.
2. B2, the call sites: package by package until lint passes (`backend-app-api`, `backend-defaults`, the plugins, `client`, `frontend-*`, `ui-kit-*`, `unplugin`, `cli`, `try`, `harness`, the rest).
3. B3, the framework units and the hard parts: the building blocks open units, the chat-turn runner, the watcher fix, the MCP route, until the guard test passes.

After each round: I read the whole diff, run the full suite, and check the real app. Then push, the PR body, the other orchestrator's review, and Omri's merge.

## Out of scope

Nothing that this spec lists. Anything found during the rounds that is logging goes into the same rounds.

## As built

What differs from the decisions above, and why:

- Units are joined only while open: each unit, rpc call and HTTP request marks its logger open in `LogSettings.openUnits` and closes it when its event emits (rpc calls through an evlog plugin's `onRequestStart`/`onRequestFinish`). A callback that runs after its unit ended opens its own unit instead of joining a sealed one (evlog drops lines on an emitted event, `logger.ts:976`).
- `runUnit` (join or open), `runOwnUnit`/`forkUnit` (always open), `runInCurrentUnit`/`runSyncInCurrentUnit` (join or none, for steps such as row queries that are not work of their own), `forkEach`/`eachInUnit` (a unit per handled event), `startOutsideUnits` (long-lived services) and `logInUnit` (a line from a callback, never rejects; after the runtime is disposed it goes to evlog's process-wide logger with `unitNotRun`) are the only runners engine code holds.
- Event handlers open their unit through the plugin API's `ctx.event.on(types, handle)` and the promise rpc `events.on`, named `<plugin id>.<event type>`; raw `subscribe` stays for streams that are returned or folded.
- An error line is an evlog structured error: `createError({message, cause})`, the other failures in `error.suppressed`.
- A kept event stores no `requestLogs` entry below the engine's level (the engine's enrich filters them).
- A unit is a row only when it has something to say: a unit (`unit`, and an HTTP request's `requestUnits`) that holds no error, no warning and no `requestLogs` entry the enrich keeps is discarded when it ends (`LogSettings.discardUnitWithNothingToSay`). In the real app at `debug` the empty bundler-hook and handler units filled the store with 2,000 rows in about 90 seconds. An rpc call stays a row at its level.
- A retention cleanup (`logs.cleanup`, `history.cleanup`) runs once at start and then on its cron: `Effect.repeat` already runs its effect once before it steps the schedule (`effect/dist/Effect.js:6155`), so the extra first run that preceded it is gone (a bug on main).
- An HTTP request unit with a streamed response (the MCP route answers with `text/event-stream`) is judged when its body ends: `requestUnits` binds evlog's `bindStreamingResponseLifecycle` itself and discards an empty unit before it calls `finish`, which emits. Before, it handed the response to evlog's `finishResponse`, which emits on body end with no hook first, so an `mcp.request` that logged nothing (initialize, `tools/list`) was a row.
- A retention cleanup run that fails is caught inside its unit and logged with `Log.error` and its cause, and the schedule goes on; before, `Effect.ignore` around the whole `Effect.repeat` ended the schedule at the first failed run (a bug on main, latent: both callers catch their own failures today).
- A streamed rpc call is judged when its stream ends.
- The harness logs through a logger the engine hands it; a promise plugin logs with `ctx.log`, which joins the open unit.
- Two pre-existing races surfaced and were fixed: two inbox wakes of one session could both start a run, and a stopping engine could start a run after its database closed. A stopping engine now wakes no session; the queued input waits for the next start.
- Known limit: a non-`Error` failure is recorded by its `_tag` only, as evlog records it, so a payload inside it does not leak into logs.
