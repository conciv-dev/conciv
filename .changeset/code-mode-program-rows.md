---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/backend-app-api': patch
'@conciv/types': patch
'@conciv/ui-kit-chat': patch
---

A Code Mode program's calls are now one activity row the job owns (`code-mode.calls`, id `codemode-<job>`), folded from the program's events by one pure machine and stored with the job, so a handed-off program shows the same calls live, after `wait_jobs`, after a reload and after an engine restart. Every `execute_typescript` result names its job, and Claude Code's tool use id links the row to its card. The card looks as before.
