---
'@conciv/app': patch
---

The widget's accessibility snapshot stopped being quadratic. `snapshot()` resolved the deeply focused element once per node and read every element's role twice; it now reads each role once into a map keyed by element and looks the focused element up once per snapshot, and `state()` hoists the same lookup out of its per-element map. The nodes it describes are unchanged.
