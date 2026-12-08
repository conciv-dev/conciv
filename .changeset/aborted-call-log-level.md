---
'@conciv/serve': patch
---

A call the client lets go (closing or reloading a widget tab ends its held `tabs.open`) now ends with an abort error, so its log line is at info with its `abort.reason` instead of an ERROR. A call that fails on the engine's side is logged as before.
