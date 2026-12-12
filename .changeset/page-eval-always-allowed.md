---
'@conciv/backend': patch
---

The page `eval` tool no longer asks for permission: like every other page tool, it runs once the session has an open tab. A `page_eval` rule in the `permission` or `permissions` config option no longer decides anything, and the page skill no longer tells the agent that `eval` asks.
