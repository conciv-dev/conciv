---
'@conciv/app': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
---

`createConciv` and `ConcivWidget` take `history`, a TanStack Router history the widget navigates in. A host that passes one chooses the screen the widget starts on; without it, nothing changes.
