---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/client': patch
---

`runs.list` on the engine contract reads every stored run, newest first a page at a time, filtered by session, status and start time, each with its harness, model, status, duration, error and token usage. Each run now records the model it ran on (`chat_runs.model`). Plugins call it as `ctx.client.runs.list`.
