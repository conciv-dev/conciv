---
'@conciv/backend-defaults': patch
---

A new chat's session row is made when the engine admits its first run, before the run sends anything, so the widget never leaves the new chat address for a session the engine cannot find yet.
