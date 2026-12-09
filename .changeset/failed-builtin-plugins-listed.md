---
'@conciv/app': patch
'@conciv/backend-app-api': patch
---

A built-in plugin whose engine part failed to start shows in the Plugins settings as Failed, with the engine's error. `@conciv/backend-app-api/core/plugin/activate` exports `loadFailure`, the warning and error text the engine gives a plugin that failed to start, so the fake engine reports it the same way.
