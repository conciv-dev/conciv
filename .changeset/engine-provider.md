---
'@conciv/app': patch
---

The widget makes its engine connection inside its own tree, below its browser tab, and disposes it with the tree; an engine the host gave it is still never disposed. The standalone page keeps its browser tab id across a reload, and every widget log line carries the `browserTab` and `widget` it came from.
