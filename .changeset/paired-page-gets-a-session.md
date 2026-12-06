---
'@conciv/app': patch
---

A paired page whose chat was never opened gets a session even in a project with none yet, so `list_tabs` shows it to the agent.
