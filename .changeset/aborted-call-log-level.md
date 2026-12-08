---
'@conciv/serve': patch
---

A call the client lets go (closing or reloading a widget tab ends its held `tabs.open`) is logged as an ordinary end, at info with status 499 and its `abort.reason`, instead of an ERROR with status 500. A call that fails on the engine's side is logged as before.
