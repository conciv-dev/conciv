---
'@conciv/app': patch
---

An unmounted widget no longer stays in memory: its live queries and its router's scroll listeners let go of it.
