---
'@conciv/app': patch
'@conciv/plugin-ios': patch
---

The iOS widget starts its bridge with `builtins(rpc, signal)` and releases it after unmount. The browser bridge now uses plain callbacks and promises, keeps working across back-forward cache restores, and reports warnings even before widget setup.
