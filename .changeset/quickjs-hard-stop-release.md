---
'@conciv/backend-defaults': patch
---

A code-mode run that ends before its time limit releases its hard-stop timer listener right away, instead of holding it until the limit plus grace runs out.
