---
'@conciv/app': patch
---

A new chat's address drops `new` as soon as the engine starts the first run, not when the reply ends, so a reload or a second browser finds the session while the reply still streams; a send the engine refused keeps the new chat as it was.
