---
'@conciv/app': patch
'@conciv/client': patch
---

A widget that is not authorized yet asks its engine only for the login procedures: its log level, event and session streams and plugin calls wait until the browser is trusted and then go, so the engine no longer logs a refused call for each. `trustedAgain` takes an optional status test and is exported from `@conciv/client`.
