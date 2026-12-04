---
'@conciv/app': patch
---

The widget logs a component change at info only when the agent made it; changes the user makes go to debug, so a plugin view no longer floods the log with its own clicks.
