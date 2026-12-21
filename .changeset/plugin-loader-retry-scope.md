---
'@conciv/backend-app-api': patch
---

The plugin loader waits for a rebuild across the whole load of a path plugin that is already running: a directory whose output files are not written yet, and an entry that is missing when it is imported, are waited for instead of failing at once. A path that was never loaded reports its failure without waiting, and a plugin entry that throws on import is now the named failure `ENTRYPOINT_UNLOADABLE` instead of a crash, so the log and the Plugins settings name it with its ref.
