---
'@conciv/client': patch
'@conciv/app': patch
---

A tab no longer locks other tabs out of the engine. The trust check starts its 3 s clock only once the socket is open,
so a slow connect keeps the page checking instead of reporting the dev server unreachable. A hidden tab drops a connect
attempt that has not opened and makes none until it is shown again, then reconnects at once. A connect that does not
open is given up after 5 s instead of 30 s.

The "couldn't reach the engine" screen now goes away by itself once the engine can be reached again, instead of waiting for Retry.
