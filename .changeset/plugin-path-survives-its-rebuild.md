---
'@conciv/backend-app-api': patch
'@conciv/errors': patch
---

A plugin listed by path no longer disappears when its own bundle is rebuilt under the engine. Reading the target's path is a typed failure now, not a defect that bypassed the plugin host's load errors, and a target missing while a build rewrites it is waited for (`ENOENT`/`ENOTDIR`, up to 20 attempts, 25 ms apart) before the load gives up. A plugin whose path stays gone becomes a failed entry with its ref and message, as any other failed plugin, and the one running keeps answering.
