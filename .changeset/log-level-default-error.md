---
'@conciv/backend-defaults': patch
'@conciv/types': patch
---

The engine and widget log levels are `error` by default instead of `off`, and a level set with `conciv logs level` (`logs.setLevel`) is saved in the engine's database, so it outlives a restart. At start the level is, first found: `CONCIV_LOG_LEVEL`, the saved level, the config's `logLevel`, then `error`. The engine and widget levels are saved separately.
