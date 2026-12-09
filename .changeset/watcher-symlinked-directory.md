---
'@conciv/backend-app-api': patch
---

On Linux, a plugin, skill or project directory reached through a symlink (a workspace-linked plugin in `node_modules`) is watched: the engine watches the real directory and reports changes under the path it was given, where before the watch failed with `Not a directory`.
