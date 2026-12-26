---
'@conciv/plugin-tanstack': patch
---

The TanStack plugin's router and query adapters, its operation dispatcher and its error ring run as plain
browser code instead of Effect. A read that cannot find the router or the query client throws the same
catalogued error it used to fail with, and every reply code an agent reads is unchanged. The error ring keeps
its capacity, its message and stack caps and its budget arithmetic; it now removes its `error` and
`unhandledrejection` listeners through an explicit stop the plugin registers on cleanup, where a layer's scope
used to do it, which also takes the last Effect runtime out of the plugin's setup. The engine half of the
plugin still runs on Effect.
