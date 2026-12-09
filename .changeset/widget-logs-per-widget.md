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
