---
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
---

A plugin's engine part reads the stored logs through `ctx.logs`: `query` runs the same query as the `logs.query` rpc with its `@conciv/protocol` types, `tail` gives each newly stored event and `level` the engine and widget levels. It is read-only. `@conciv/protocol` exports `LogEvent`, `LogsQueryInput` and `LogsQueryOutput` from its root.
