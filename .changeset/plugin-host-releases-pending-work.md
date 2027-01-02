---
'@conciv/app': patch
'@conciv/client': patch
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-insights': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-test-runner': patch
'@conciv/plugin-try-it': patch
'@conciv/plugin-whiteboard': patch
---

Disabling or reloading a plugin cancels its pending queries before removing cached results. Closing a toast or
letting it expire now releases its cleanup while the plugin stays active.

The widget cancels pending `ctx.desktop?.launch(path, {line: 12})` requests when the plugin stops.

Import query hooks from `@conciv/frontend-plugin-api`. For local queries, pass `ctx.query(name, {input, queryFn})`
to `useQuery`. The cache belongs to the plugin instance.
