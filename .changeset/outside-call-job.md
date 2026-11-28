---
'@conciv/backend-defaults': patch
'@conciv/cli': patch
---

An outside agent's call into a tab that is still waiting after 10 seconds, most often for the user to allow it, no longer dies with the agent's request: it runs on as an engine job, the call answers with its id, and the agent reads the result with the hub's new `wait_jobs` tool (or an MCP task). The user's Stop in the tab cancels it.
