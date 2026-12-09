---
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
---

conciv no longer crashes a TanStack Start dev server running the TanStack devtools and Nitro on the first chat message: a turn's tools are decided once, before the turn starts, and passed to TanStack AI's `chat({tools})`, so nothing the devtools bus clones to a worker carries a tool's `execute` function. The `session.context` and `session.compaction` hooks no longer receive or change the tools: their event carries no `tools`, and they keep editing the system prompts, messages and model options before every model call.
