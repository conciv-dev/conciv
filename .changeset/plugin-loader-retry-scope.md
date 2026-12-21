---
'@conciv/backend-app-api': patch
---

The plugin loader waits for a rebuild across the whole load of a path plugin that is already running: a directory whose output files are not written yet, and an entry that vanishes between resolution and import, are waited for instead of failing at once, while a syntax error or a missing dependency inside the plugin still fails immediately. A path that was never loaded reports its failure without waiting.
