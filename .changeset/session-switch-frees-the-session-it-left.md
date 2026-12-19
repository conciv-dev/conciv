---
'@conciv/app': patch
---

Switching to another session now frees the one the widget left. Its chat client is released just after the switch commits rather than inside it, so the abort the client raises no longer captures the switch's call stack and, with it, every later session's thread.
