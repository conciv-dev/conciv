---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

Every session ref carries its run: `SessionRef.run` (`status()`, `interrupt()`), so `ctx.sessions.list()`, `current()` and `attached()` all read the same run state; `MountedSession` inherits it. The page plugin's agent effect now follows the run of the session the page answers for (`attached()`), held as an Effect-scoped resource, and goes at once when that session's connection drops.
