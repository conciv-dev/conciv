---
'@conciv/app': minor
---

The log level and log redaction are core settings, `logLevel` and `logRedact` in the `conciv` namespace, one value each for the engine and the widget: Settings > General > Logs edits them per scope like every other row, and `conciv logs level` and `conciv logs redact` save them for all projects and print the effective value with where it comes from. `CONCIV_LOG_LEVEL` and `CONCIV_LOG_REDACT` win over them, then this project, all projects and the config; a value of either variable that does not decode stops the engine from starting. Redaction masks emails, tokens and similar values in every conciv log; it is off by default, and a saved setting applies from the engine's first log line. `logs.setLevel` and `logs.setRedact` are gone: write the settings with `settings.set`, and read the effective `{level, redact, from, config}` from `logs.level`.
