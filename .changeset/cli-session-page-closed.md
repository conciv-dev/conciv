---
'@conciv/cli': patch
---

`conciv tools … --session <id>` finds the engine that holds the session's row, so it still reaches a session whose page closed instead of failing with `TAB_NOT_OPEN`.
