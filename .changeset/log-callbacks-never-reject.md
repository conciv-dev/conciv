---
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
'@conciv/harness': patch
'@conciv/skills': patch
'@conciv/try': patch
---

A line the engine logs from a callback no longer turns into an unhandled rejection once the engine has stopped: it is printed by the host's logger instead, with the work it belonged to. A streamed rpc call is judged at the engine's log level when its stream ends, so a warning its body logs after it answered is kept at `warn`. `harnessRegistry(provider, logger)` takes the logger its harnesses log with; the engine hands in its own, so the codex harness's warning about an unparsable `config.toml` keeps the engine's level and redaction and lands on the work that read it. A promise plugin's integration `authorize` and `refresh` run in the unit of the call that asked for them, so a line their `ctx.log` writes is an entry of it. An outside agent's tool call runs in an `outside.call` unit, not `codemode.run`.
