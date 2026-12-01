---
'@conciv/backend': patch
---

A chat agent whose code-mode script runs past 10 seconds gets back the job id and calls `wait_jobs` for the result in the same turn; the session notice is posted only if nothing has taken the result by the time the turn ends.
