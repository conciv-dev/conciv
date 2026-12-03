---
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
---

A plugin's engine part lists runs through `ctx.session.runs.list`, the same read-only select as the `runs.list` rpc, with its `@conciv/protocol` types. `@conciv/protocol` exports `RunsListInput` and `RunsListOutput` from its root.
