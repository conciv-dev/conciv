---
'@conciv/client': patch
'@conciv/types': patch
---

Allow callers to pass an abort signal to `minDelay` so cancelled plugin listings release their display timers immediately.
