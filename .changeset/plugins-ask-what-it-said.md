---
'@conciv/plugin-insights': patch
'@conciv/plugin-test-runner': patch
---

The plugins that were writing `thrown instanceof Error ? thrown.message : String(thrown)` by hand now ask
`@conciv/errors` the question instead. No message changes: `errorMessage` is that expression, and the one site with
its own fallback text passes it.
