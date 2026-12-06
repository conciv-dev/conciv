---
'@conciv/backend-defaults': patch
'@conciv/backend-app-api': patch
---

A built-in plugin passed to `createBackend` (and the test kit's `createEngine`) is typed `Plugin<Services>`: it may take `FileSystem`, `Path` and `ChildProcessSpawner` from its context, which the plugin host already provides to every plugin it activates.
