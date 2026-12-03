---
'@conciv/backend-plugin-api': patch
'@conciv/backend-defaults': patch
---

A plugin's engine part lists what the stored logs can be filtered on through `ctx.logs.attributes`, which runs the same store query as the `logs.attributes` rpc with its `@conciv/protocol` types.
