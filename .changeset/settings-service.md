---
'@conciv/backend-defaults': patch
'@conciv/backend-app-api': patch
'@conciv/errors': patch
---

The engine's settings are a scoped Effect service that sees the file change: reads and writes are Effects with typed failures, each file's layer is decoded where it loads, and a settings file edited or created outside conciv reaches the engine and the widget without a restart.
