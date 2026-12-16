---
'@conciv/backend-defaults': patch
'@conciv/cli': patch
---

An outside CLI or rpc call that names no session runs in the caller's own session, the one an MCP call gets, and never in the chat a page shows. The CLI sends a session header only from `--session`, `CONCIV_SESSION_ID`, or, for a call inside the project, the resolved session; the engine gives a hub caller with no session header its own session instead of refusing it.
