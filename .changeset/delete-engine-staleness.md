---
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/backend-test-utils': patch
'@conciv/app': patch
---

The engine no longer checks whether its own code changed on disk since it started. `/health` answers `{ok, harness, id}`, the `meta.engine` procedure and the `EngineStaleness` type are gone, the outside agent's execute tool description carries no outdated-code warning, the widget shows no "Engine is running outdated code" notice, and a test engine has no `stale()`.
