---
'@conciv/client': patch
'@conciv/app': patch
---

Switching to a new session frees the session the widget left. Its chat client and connection are now released just after the switch commits, not during it. Before, the abort they raise captured the switch's call stack, and with it the session the widget switched to, so one still-referenced early session kept every later session's thread view in memory.
