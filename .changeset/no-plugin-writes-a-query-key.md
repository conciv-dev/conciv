---
'@conciv/client': patch
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
'@conciv/plugin-insights': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-test-runner': patch
'@conciv/plugin-try-it': patch
'@conciv/plugin-whiteboard': patch
---

A plugin asks the plugin API for a query key and cannot write one. `ctx.query(name, {input, queryFn})` returns
options whose `queryKey` carries the platform prefix and the identity of the instance the host bound, as a
branded type only that factory produces, and plugin-facing options declare `queryKey?: never`, so writing a key
is a type error rather than a convention.

The query surface reaches a plugin through `@conciv/frontend-plugin-api` — `useQuery`, `useMutation`,
`useInfiniteQuery`, `queryOptions`, `useQueryClient`, `isCancelledError` — and `@conciv/client` leaves plugin
dependencies, so the unbranded hooks are unreachable. Each plugin instance keeps its own query cache, and
disposing it cancels and clears that cache rather than searching it for the plugin's own prefix.
