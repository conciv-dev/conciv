---
'@conciv/app': patch
---

The terminal panel's lazy is made inside the panel's render, one per mounted panel, and the terminal surface is a static import, so a panel disposed while its chunk loads no longer leaves the next one empty.
