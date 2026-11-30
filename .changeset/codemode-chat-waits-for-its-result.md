---
'@conciv/backend-defaults': patch
---

A code-mode script run from a chat turn waits for its result instead of answering "still running" after 10 s. The handed-off result could only arrive as a new run after the turn ended, so an agent working through one long turn never got it. Only the hub, which reads a later result with `wait_jobs`, still hands off.
