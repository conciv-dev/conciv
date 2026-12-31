---
'@conciv/client': patch
---

Release the engine socket, pending calls and retry timers when the widget unmounts, using browser APIs in place of the Effect connection runtime.
