---
'@conciv/client': patch
'@conciv/app': patch
---

Switching to a new session frees the session the widget left: its chat client and connection are released after the switch has settled, so the abort they raise no longer holds the switch, and with it every earlier session's thread view, in memory.
