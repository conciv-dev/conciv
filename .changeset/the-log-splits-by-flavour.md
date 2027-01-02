---
'@conciv/frontend-plugin-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/app': patch
---

The plugin API no longer carries Effect. It stops re-exporting `Log`, `LogFailure` and `LogFields`, the widget
log it hands a plugin is `{log, write}` rather than `{log, layer}`, and `effect` leaves its dependencies.

`@internal/log` splits by flavour the way `@conciv/client` does: the base entry is the plain one, `./effect`
carries `Log`, `evlogLoggerLayer` and `EvlogLogger`, `./client` is free of Effect, and `./server` keeps it.
