---
'@conciv/app': patch
'@conciv/storage-history': patch
'@conciv/errors': patch
'@conciv/unplugin': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
---

Settings keep the session tabs at the bottom, with none selected, and Back (or Escape) returns to the view you came from. `ConcivInit.id` names a widget: a named widget keeps its history and its browser tab id across a reload of the page (conciv's own mounts are named `conciv`), and a rebind starts the history over.
