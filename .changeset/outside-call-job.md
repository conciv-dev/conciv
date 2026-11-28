---
'@conciv/backend-defaults': patch
'@conciv/cli': patch
---

Every Code Mode script, the in-chat agent's and an outside agent's, runs as an engine job: one still running after 10 seconds (most often waiting for the user to allow it) answers with its id and runs on. In chat its result arrives in the session; an outside agent reads it with the hub's new `wait_jobs` tool (or an MCP task). The user's Stop cancels it.
