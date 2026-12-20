# Each widget logs to its own engine (CONCIV-92), small version

Supersedes the closed #1484, which threaded a logger parameter through ~150 files.

## The bug

`startWidgetLog` (`packages/log/src/client/widget-log.ts:38`) calls `startPageLog`, which calls evlog's `initLogger`
with a drain into the mounting widget's pipeline. evlog keeps one config per page, so the last widget to mount owns the
drain. Every line from the global `log` (`plain-api.ts`) and from `evlogLoggerLayer()` with its default `writeGlobal`
(`effect-log.ts:19`) goes to that widget's engine. With two widgets on two engines, the first widget's lines land in
the second engine. After the second unmounts, they reach no engine.

## The fix: route by owner, change no call site's shape

One object per mount, made where `startWidgetLog` is called today (`frontend-defaults.tsx:175`):

```ts
type WidgetLog = {
  readonly log: Log // evlog's own `Log` type
  readonly layer: Layer.Layer<never>
}
```

Its write pushes into that widget's own `createDrainPipeline` (the numbers stay as they are), not into evlog's global
config. No `initLogger` and no `initLog` in the browser.

Every log call in the repo uses evlog's `Log` interface, nothing of ours: `log.info({message, ...fields})`,
`log.error({message, error})`, `log.error(error)`, `log.info(tag, message)`. evlog exposes `Log` only as its page-wide
singleton, so the widget's `log` is the one place that implements evlog's `Log` type, over that widget's drain. There is
no `PlainLog`, no `plainLog`, no `(message, fields)` signature and no `process-log` wrapper: the server imports evlog's
`log` directly. Plugins' `ctx.log` and `useLog()` are typed `Log` from evlog.

It reaches code three ways, and nothing else changes shape:

1. **Effect code** keeps calling `Log.*`. The widget's runtimes are provided `widgetLog.layer`:
   - `createScopedRuntime` (`frontend-plugin-api/src/reactive.ts:161`) reads it from the host;
   - `bundle-source.ts:590`, `browser-transport.ts:74` and `forget-deleted-sessions.ts:96` take it instead of
     `evlogLoggerLayer()`.

   No call site changes.

2. **Plugins** keep `ctx.log`. The host sets it to `widgetLog.log` instead of the global.
3. **Solid code** calls `useLog()`, which reads the widget's context once, in the component or factory body, under the
   widget's owner. A factory that today imports `log` changes its import line to `const log = useLog()`. It gets no new
   parameter and no new prop.

Then delete `log` from `@internal/log`, `writeGlobal`, `startPageLog` and `printWidgetEvent`. A lint rule bans
`initLogger` and `initLog` in browser packages.

## Lines that should not be logging

Of main's 143 global `log` calls, 114 are `log.error`, nearly all of the form "X failed" in a `.catch`. Each one is
checked once:

- inside the widget: it stays a `useLog()` line;
- a kit, `ui-kit-*` or `solid-*` library that only reports a failure: it hands the failure to the callback that
  already exists (`onSendError`, `failed`, `misnamed`, ...). It gets no required-callback churn and no logger.
- outside any widget (the React, Preact and Solid adapters, the global and native entries, the unplugin start, the
  site): `.catch(reportError)`. There is no widget logger there to use, and the browser prints the error.

No `consoleWrite`, no logger built at call sites, and no loggers in stories or test utilities: a test that
mounts a widget gets the widget's own log.

## Out of scope

- The server. One engine per process uses evlog's process config as it does on main. #1484's server change fixed a
  masking default that its own `startEvlogConsole` introduced, so it is not needed.
- Browser redaction: unchanged from main.

## Proof

The two-widget test from #1484 (`packages/app/test/e2e/mount.e2e.test.ts`). It mounts two widgets on two fake engines,
and each widget's `/note` logs through `ctx.log` and through its runtime's `Log`:

- one widget mounted;
- both widgets mounted, with the first widget logging;
- the second widget unmounted.

In every step each engine gets only its own widget's lines. The test fails on main.

Target size: a few hundred lines outside tests.

## Decided

- A widget that fails to start reports with `reportError`, to the page console only, not to an engine. (Approved 12-09, for now.)
- The engine connection (`@conciv/client`, `makeBrowserEngineConnection`) gets no widget logger: its `Log.*` lines go
  to Effect's default console logger, in the browser and in the engine's `servers-source`. It is made before the widget
  log, and a host can hand in its own connection (`givenEngine`), so no mount owns it. (12-09)
- A file-private helper that runs from a promise callback, outside any owner (`draft-storage.ts`, `leaving-copy.ts`),
  keeps its log lines as on main and takes `log` as an argument from the factory in the same file that read `useLog()`.
  No result wrappers. (12-09)
- `useLog()` with no widget above it never crashes and never drops a line: it returns a console log that prints each
  line with `console.error`, naming the missing widget logger, so the bug stays visible. No once-only flag (no module
  state). (12-09)
- Every log call uses evlog's `Log` interface; `PlainLog`, `plainLog` and the server's `process-log` wrapper are
  deleted, and the server calls evlog's `log` directly. The widget's per-mount `log` implements evlog's `Log` type,
  because evlog offers no per-instance `Log`. (12-09)
