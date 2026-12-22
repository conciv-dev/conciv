---
'@conciv/backend-app-api': patch
---

A path plugin that is already running survives a rebuild of its own bundle. Reading its path, resolving its entrypoints and importing its server entry now wait for a transient `ENOENT`/`ENOTDIR`, and for a server entry the plugin had a moment ago and does not have now, up to 20 times 25 ms apart, so a rebuild in flight no longer replaces a running plugin with one that registers nothing; the config scan keeps a running target it cannot resolve for the same reason. A path that was never loaded still reports its failure immediately, and a plugin entry that throws on import, a module it imports that is missing, and a target the filesystem refuses to read are named failures (`ENTRYPOINT_UNLOADABLE`, `MODULE_FILE_MISSING`, `TARGET_READ_FAILED`) instead of a crash, so the log and the Plugins settings name the plugin that failed and why.
