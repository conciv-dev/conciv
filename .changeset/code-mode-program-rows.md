---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/types': patch
'@conciv/ui-kit-chat': patch
---

A Code Mode program's calls are now one activity row the job owns (`code-mode.calls`, id `codemode-<job>`), folded from the program's events by one pure machine and kept in the chat's activity store, so a handed-off program shows the same calls live, after `wait_jobs` and after a reload. Every `execute_typescript` result names its job; the row is linked to its card by Claude Code's call id or by the job its result names, never by stream order. The card looks as before.
