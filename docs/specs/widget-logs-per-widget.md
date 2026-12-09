# No global logger: every logger has an owner (FIR-92)

Status: draft for Omri. No lane starts before he approves it.

## The bug

`@internal/log` exports a global logger, and it is the default everywhere:

- `log` (`packages/log/src/plain-api.ts:10-34`) is evlog's `log`. That `log` writes into evlog's one config per page or
  process (`_ref/evlog/packages/evlog/src/logger.ts:136`, "Process-wide configuration"; drained at `:351-356`).
- `evlogLoggerLayer()` writes to the same global by default (`packages/log/src/effect-log.ts:20-22,82`).
- `startPageLog` and `startLogger` rewrite that config (`packages/log/src/client/page-log.ts:9-12`,
  `packages/log/src/start-logger.ts:11-16`), and the last call wins (`logger.ts:149-165`).
- About 65 files import the global `log`: about 50 widget files, and the hosts (CLI, try, unplugin, site, app).

What it breaks:

- A page holds several widgets in one realm: in dev, the docs demo (`apps/site/src/lib/live-widget.tsx:12`) next to the
  dev tool widget (`packages/unplugin/src/core/widget-start.ts:24-36`), and the demos branch adds more. Every mount calls
  `startWidgetLog` (`packages/frontend-defaults/src/frontend-defaults.tsx:173-181`), which points evlog's global drain at
  its own engine (`packages/log/src/client/widget-log.ts:62-64`). Every widget's events then go to the engine of the
  widget mounted last. Once that widget unmounts, everyone's events print to the console.
- After unmount, evlog's global `drain` still holds the widget's drain closure. That closure holds the aborted signal,
  whose DOMException stack holds the widget's Solid owner, so the widget is never collected. FIR-91 measured this in
  Chromium and handed it to FIR-92 (Omri, 12-08).
- A browser Effect runtime with no logger layer logs through Effect's default loggers, which print to the console
  (`effect/dist/internal/effect.js:3127-3129,3430`): a plugin's `createScopedRuntime`
  (`packages/frontend-plugin-api/src/reactive.ts:161-166`), the plugins' own `ManagedRuntime.make` (e.g.
  `packages/plugins/design/src/plugin-experimental.tsx:37`). A browser plugin's `Log.error` reaches no engine.
- The unplugin re-runs `initLogger` whenever its engine's settings change (`packages/unplugin/src/core/host-log.ts:21-43`).
  It is the same last-wins global on the server.

## Done means

1. `@internal/log` exports no logger instance and no default write. Every logger is made by its owner and passed in.
2. Each widget's events (plain `log.*`, Effect `Log.*`, a plugin's `ctx.log` and `Log`) reach that widget's own engine,
   at that engine's level and redaction. One widget mounting or unmounting changes nothing for the others.
3. After unmount, nothing page-wide holds the widget.
4. Host lines (CLI, try, unplugin, the site, `createConciv` before mount) print where they print today, at their level.
5. The only write to evlog's process config is one call per server process entry that sets how evlog prints in that
   process (see below). Nothing else calls `initLogger` or `initLog`.

## What evlog gives, and the one global it forces

- In the browser, evlog has no per-instance drain: `initLogger`, `evlog/client`'s `initLog`
  (`runtime/client/log.ts:18-47`) and `createLogger` (`logger.ts:963`, emitting through the global drain at `:351`) all
  share one config. `runEnrichAndDrain` (a drain and redaction per call) is only exported from `evlog/toolkit`. In
  2.39, `toolkit.mjs` imports `./toolkit/storage.mjs` (`node:async_hooks`), which the widget build refuses
  (`packages/app/vite.config.ts:23-37`).
- So a write is built the way the engine already builds one (`LogSettings.log`, `packages/log/src/server/log-settings.ts:125-136`):
  `createLogger(fields).getContext()` for evlog's error serialization, then its owner's drain. That drain is evlog's
  `createDrainPipeline` in the browser (`evlog/pipeline`, browser-safe) and `runEnrichAndDrain` on the server.
  `createLogger` needs only evlog's default `enabled: true` (`shared/globalRegistry.ts:82`).
- The forced global: how evlog prints. `runEnrichAndDrain` (every unit: `withLogger`, `@orpc/evlog`, `requestUnits`, and
  the engine's per-line write) prints the event with `outputWideEvent` before it drains (`shared/middleware.ts:216,392`).
  The printing follows the process config only: `silent`, `pretty`, `stringify` (`logger.ts:412-421`). A unit has no option
  for it (`silent` exists only in `initLogger`'s config, `types.ts:428`), and evlog exports no printer of its own (neither
  `outputWideEvent` nor `prettyPrintWideEvent` is in `evlog` or `evlog/toolkit`). A process has one stdout, so each server
  process entry sets this once with `startEvlogConsole({silent})`, which is `initLogger` with only `silent` and
  `_suppressDrainWarning`. It has no drain, no redaction and no level. The CLI and try pass `silent: true` (they write JSON
  lines to stderr through their drain, as `startStderrLog` does today, `packages/log/src/server/host-log.ts:8-16`). The
  unplugin passes `silent: false`, so the Vite and Next terminals keep today's pretty print of host lines and engine
  units (today `startLogger` without `silent`, `packages/unplugin/src/core/host-log.ts:22-26`). That is the only `initLogger`
  left. The browser runs no units and never calls it.

## Design

### `@internal/log` (shared)

- `plainLog(write: EvlogWrite): PlainLog` is the plain API (`trace|debug|info|warn|error|fatal`) over its owner's write.
- `evlogLoggerLayer(fields, write)`: `write` is required.
- Deleted: `log`, `writeGlobal`, `startLogger`. `start-logger.ts` keeps only `LOG_REDACTION`.
- `Log` (the Effect API) is unchanged. Its lines go to whatever logger layer the runtime provides.

### `@internal/log/client` (browser)

- `consoleWrite({level, service}): EvlogWrite` is the page console. Its caller names the service (`conciv-widget`,
  `conciv-react`, `conciv-site`, ...). It keeps the events at or above `level` and prints them through `evlog/client`'s `log` with evlog's defaults, never calling `initLog`, so it shares no config. evlog's client default
  `minLevel` is `debug` (`runtime/client/log.ts:21`), so `trace` lines are not printed on the page console.
- `startWidgetLog(signal, {fallback, batchIntervalMs})` returns `WidgetLog = {log: PlainLog, layer, drainTo(rpc)}`.
  - Its write builds the event (timestamp, level, `service: 'conciv-widget'`, `createLogger({...fields}).getContext()`)
    and pushes it into the widget's own pipeline. The pipeline numbers are today's: batches of 25 every 2 s, 2 attempts,
    a 5 s timeout, a flush when the page goes hidden (`widget-log.ts:7-13,39-61`).
  - `drainTo(rpc)` gives it the widget's engine client. A batch sent before that fails like any failed write: the
    pipeline retries it, then hands it to `onDropped`.
  - `onDropped`, and any event logged after `signal` aborts, goes to `fallback`, the page console write its creator handed
    in. This is how evlog's client logger behaves when its transport can't send: it prints, and a failed send is
    dropped (`runtime/client/log.ts:56-97`).
  - On abort it removes the visibility listener and flushes once. Nothing page-wide holds it.
- Deleted: `startPageLog`, `printWidgetEvent`, the `pageLevel` and `pageRedact` options.
- Deleted (Omri, 12-09): all masking in the browser. The engine masks every widget event with its live `logs.redact`
  (`logs.write` calls `LogSettings.log`, `packages/backend-defaults/src/engine/api/rpc/logs.ts:34`, which redacts at
  `log-settings.ts:135`). `ConcivInit.logRedact` (`packages/app/src/mount.ts:44`), `Platform.logRedact`
  (`packages/frontend-defaults/src/app/platform.ts:36`) and the widget start's `redact` argument
  (`widget-start.ts:24-28`) go. The engine's `logRedact` setting (FIR-55) stays.

### `@internal/log/server` (Node)

- `eventWrite({service, environment, logs: () => EffectiveLogs, drain}): EvlogWrite` is the write `LogSettings.log` is today,
  moved out so the hosts use it too: level check, event, `runEnrichAndDrain` with `LOG_REDACTION` when `logs().redact` is
  on. `LogSettings.layer` builds its `log` with it.
- `stderrWrite(service, logs)` is `eventWrite` with `writeEventToStderr` as its drain. It replaces `startStderrLog`.
- `startEvlogConsole({silent})` is described above.
- `logInUnit`'s fallback, for a line logged after the engine's runtime closed (`packages/log/src/server/unit.ts:118`, today
  evlog's global), writes to the host's write that the engine was started with. The engine already takes the host's
  `logDrain` (`packages/log/src/server/engine-log.ts:17,32`).

### Owners

Browser:

- `createConciv` (`packages/app/src/mount.ts:80`) makes the page console write from `init.logLevel` for its own lines.
  At each mount, `mountImpl` starts the `WidgetLog` (aborted with the mount's scope), passes it to `createBrowserEngine`
  (for `browser-transport.ts:74`) and puts it on the `Platform`. The playground shell's `startPlayground` does the same
  for its fake engine.
- `frontend-defaults`: `BoundApp` and `ServersApp` call `log.drainTo(client)` where `followWidgetLog` runs today (`:215`, `:296`).
  The logger then goes:
  - into `ConcivRouterConfig` and the router context next to `connection` (`router.tsx:91-109`), so components read it
    with `useRouteContext`, as they read `connection` (`router.tsx:30`);
  - into each factory as a dependency (`makeAppData`, the draft storage, `makeLiveSessions`, `createHostApis`,
    `createMountedSession`, `createEngineLogin`, the tab claim, the leaving copy, the persistence helpers);
  - into plain helpers as an argument.
- `frontend-app-api`: `createHost` hands its input's `log` to plugins as `ctx.log`. Today it hands the global
  (`packages/frontend-app-api/src/plugin/host.tsx:654`), although `ctx.log` is documented as "the widget's logger"
  (`packages/frontend-plugin-api/src/core.ts:147`). `createBundleSource` provides `widgetLog.layer`
  (`bundle-source.ts:590`). The stores, persist, startup, manager, hmr, render and dialog stack take `log` from the host.
- `@conciv/client`: `makeEngineRpcClient`, the plugin rpc (`packages/client/src/plugin/rpc.ts:184,194`) and
  `mirroredState` (`packages/client/src/settings/settings.ts:92,121`) take `log`. The engine connection takes its layer.
- Plugins: `createScopedRuntime` merges the widget's logger layer into the plugin's layer. Plugins that call
  `ManagedRuntime.make` themselves move to it. `Scope.make` (`packages/frontend-plugin-api/src/scope.ts:73,95`) takes
  the log in its options (`ctx.log`). The plugin API surface does not change.
- Kits (Omri, 12-09: yes) and our UI libraries hand a failure to their caller instead of logging it:
  - `ui-kit-chat`: `styled/composer.tsx:55`, `primitives/composer/composer-handlers.tsx:26`,
    `behaviors/composer-draft-storage.ts:90`;
  - `ui-kit-system`: `machines/run-action.ts:16`, which already calls `handlers.failed`, so its line is a duplicate and
    goes; `agent/marks.ts:114`;
  - `solid-diffs/src/highlighter.ts:14` and `solid-streamdown/src/streamdown.tsx:292`.

  The widget's caller logs the failure with its logger.

- `storage-history` (`history-persist.ts:67`) takes `log` from `frontend-defaults`.
- Page code keeps a console write at its level: the framework adapters' mount failure (`react.ts:61`, `preact.ts:62`,
  `solid.ts:29`), the unplugin's widget start, and the site's files.

Server:

- The CLI (`packages/cli/src/run.ts:36`), `try` (`packages/try/src/log.ts:6`, `connect.ts:47`) and `reference`
  (`generate.ts:180`) make their write at start and pass it down (`harnessRegistry` already takes a logger as an argument).
  `hub.ts:263` and `engine-read.ts:133` take it from their caller.
- The unplugin makes one write: printed by evlog's console setting, and drained to the engine's `logs.drain` while the
  engine runs (`host-log.ts:34-43`). Its level is read from the
  live settings on each line, instead of re-running `initLogger` on every change (`host-log.ts:21-43`).
- `simulation` (`control-server.ts:85`, `backend/backend.ts:63`) passes its write to `evlogLoggerLayer`.
- Each process entry calls `startEvlogConsole` once: the CLI and try with `silent: true`; the unplugin's host (Vite,
  Next) with `silent: false`.

### Guard

- `.oxlintrc.json` already bans evlog's `log`, `initLogger` and `createLogger` outside `packages/log`. Once `log` is no
  longer exported, a global logger cannot be imported. Inside `packages/log`, `initLogger` appears only in
  `startEvlogConsole`. The README's "Side Effects" section says so.

## Test

Extend `the widget answers through the engine it was given and opens no socket`
(`packages/app/test/e2e/mount.e2e.test.ts:174-188`). It is one journey, so the budget is unchanged.

- Two `createConciv` on two fake engines (`createFakeEngine`), each with a test plugin that logs through `ctx.log`, and
  through `Log` in its scoped runtime, when the user runs its command.
- Each engine's `logs.tail` (`packages/test-utils/src/fakes/fake-logs.ts:57-67`) yields the rows of its own widget's
  lines and none of the other's. No poll: the test awaits the tail iterator.
- After the second widget unmounts, a line from the first one still lands in the first engine.
- On main this fails: the first widget's line lands in the second engine, and the Effect line lands nowhere.

Fable runs every step on main and sees it fail before accepting.

Kept green with no change to their assertions:

- the CLI's logs test (`packages/cli/test/it/logs.it.test.ts`);
- the widget-log steps of `settings.e2e.test.tsx:75`;
- `packages/frontend-plugin-api/test/unit/scope.unit.test.ts`: it calls `startPageLog`, so it moves to a scope given a
  `log` it reads.

Leak: Fable measures with FIR-91's retainer probe (copy at
`/private/tmp/claude-501/s/246435184409/scratchpad/zz-probe.e2e.test.ts`) on main and on the branch. On the branch, no
retainer path may run from evlog's config to the unmounted widget. If FIR-91's guard test at the `createConciv` mount
lands first, it stays green here with no change to it.

## Lanes

Base: `origin/main`. FIR-91 (`fix/fir-91-unmount-leaks`) does not touch `packages/log`; rebase on it if it merges first.

1. `core`: the server half. In `packages/log`: `plainLog` and `PlainLog`, `eventWrite`, `stderrWrite`, `startEvlogConsole`,
   and `LogSettings.log` built on `eventWrite`; the unit fallback. Every server owner: cli, try, reference, the unplugin's
   host side, simulation. `startStderrLog` goes. The browser exports (`log`, `startPageLog`, `startWidgetLog`,
   `evlogLoggerLayer`'s default write) stay until lane 2, so every package still typechecks after this round.
2. `browser`, after `core` is accepted: app, client, frontend-app-api, frontend-plugin-api, the plugins' browser files,
   frontend-defaults, the kits and UI libraries, storage-history, the adapters, the unplugin's widget start, the site, and
   the test. It ends by deleting `log`, `writeGlobal`, `startLogger`, `startPageLog`, `printWidgetEvent` and the default
   write, and by updating the README and `docs/agents/logging.md`.

Each lane:

- commits locally through the hook, never `--no-verify`, never pushes, never opens a PR;
- runs no test suites (typecheck, lint, format, fallow and single files only);
- keeps a ledger.

Changeset: `@conciv/app`, plus each published package touched.
