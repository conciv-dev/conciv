---
'@conciv/protocol': patch
'@conciv/cli': patch
'@conciv/backend-defaults': patch
---

`conciv tools` sends the session of the agent that runs it (`CONCIV_SESSION_ID`) as `registry.invoke`'s optional
`agentSession`. The engine runs a call naming the session it acts on as that session's own agent, so the chat agent is
not told its own CLI changes, and any other CLI call as another agent, whose changes the chat agent hears.
