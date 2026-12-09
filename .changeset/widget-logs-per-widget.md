---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/client': patch
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-system': patch
'@conciv/solid-diffs': patch
'@conciv/solid-streamdown': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
'@conciv/unplugin': patch
'@conciv/cli': patch
'@conciv/try': patch
'@conciv/harness': patch
'@conciv/simulation': patch
---

Each widget on a page sends its log lines to its own engine. Before, the last widget to mount took every widget's lines, and after it unmounted they reached no engine. A plugin's `ctx.log` and its runtime's `Log` lines go to the widget that runs it. A widget that fails to start, and a kit failure with no callback to take it, is reported to the page console with `reportError`.

The widget's `logLevel` option is gone from `createConciv`, `mountConciv` and the React, Preact and Solid `ConcivWidget` props, and the bundler plugins no longer pass it to the page: the engine's log level decides which widget lines are kept. A line the widget logs after it unmounts, and a batch the engine never took, is printed to the page console.

A plugin's `ctx.log` (engine and browser) and `useLog()` are evlog's `Log` and take evlog's call forms: `ctx.log.info({message: 'the sync ran', count})`, `ctx.log.error({message: 'the sync failed', error})`.
