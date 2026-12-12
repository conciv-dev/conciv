---
'@conciv/frontend-plugin-api': minor
'@conciv/plugin-design': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-whiteboard': patch
'@conciv/app': patch
---

`createScopedRuntime` and the Effect `Log` export leave the plugin API: a plugin's browser part runs plain async work on `ctx.signal` and logs with `ctx.log`. Plugin bundles get only `Schema` from the widget's shared `effect` module. The design and TanStack plugins' browser parts, the widget history and the attention notices run without Effect.
