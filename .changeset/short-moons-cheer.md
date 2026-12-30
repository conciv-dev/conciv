---
'@conciv/backend-defaults': patch
'@conciv/harness': patch
'@conciv/home': patch
---

An attached image no longer stays in the project forever: it is written under `.conciv/tmp/images/<session>/`, the folder goes when the session is deleted, and an engine start sweeps the folders of sessions that are gone.
