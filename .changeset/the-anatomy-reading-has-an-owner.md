---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

A component's anatomy is read once by the module that defines it, not cached in a module-level map: each machine package carries the reading of its own anatomy, so the scope name and the part selector are computed when the component's module loads and never per mount.
