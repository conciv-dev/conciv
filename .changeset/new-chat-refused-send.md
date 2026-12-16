---
'@conciv/backend-defaults': patch
---

`chat.send` and `sessions.model` check the picked model and effort against the session's harness before writing anything: a send refused with `UNKNOWN_MODEL` or `UNSUPPORTED_EFFORT` leaves no session row and no changed model.
