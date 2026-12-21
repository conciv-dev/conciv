---
'@conciv/backend-app-api': patch
---

A plugin path that is briefly unreadable fails as a named error instead of a defect: the filesystem and resolution calls in the plugin loader retry a transient `ENOENT`/`ENOTDIR` 20 times 25 ms apart and then report `TARGET_UNREADABLE`, so the log and the Plugins settings name the path that could not be read.
