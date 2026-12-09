---
'@conciv/app': patch
---

An unmounted widget no longer stays in memory: its live queries and its router's scroll listeners let go of it.
The drafts store opens its IndexedDB database only for each transaction and closes it after, so an unmounted
widget no longer keeps `conciv-drafts` open, and it revokes its blob URLs and clears its grace timers on
unmount. The page plugin measures LCP, FCP, TTFB, CLS and INP with its own performance observers, disconnected
on unmount, in place of `web-vitals`, whose listeners outlived every widget mount.
