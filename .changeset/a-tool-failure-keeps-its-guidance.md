---
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
---

A tool's own failure keeps its guidance on the two paths that still dropped it. The effect-flavour tool runtime now wraps a failure it did not recognise as `Tool.Error` with the original under `error`, the way the promise adapter already does, so the engine can read the tool's own catalog error back out; and `registryCallError` folds a catalog error of ANY prefix — the one a tool threw as a defect included — into the `HANDLER_ERROR` it builds, with that error's `why` and `fix` and itself as the cause, so a calling agent is told the tool's own fix instead of the generic one. A failed call over the tool surface reads the failure's `fix` into the text the agent gets, the way a refused tab already does, so an agent is told that retrying is pointless rather than only what broke.
