---
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
---

`ctx.bundler.config()` and `ctx.bundler.resolve()` are removed from the backend plugin API, Effect and Promise style; `ctx.bundler.transform` stays. No plugin used them.
