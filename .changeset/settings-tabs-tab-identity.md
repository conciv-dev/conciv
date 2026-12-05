---
'@conciv/app': patch
'@conciv/errors': patch
'@conciv/unplugin': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
---

Settings keep the session header and the session tabs at the bottom, with the view you opened them from selected, so Tab reaches it and pressing it returns to that view; the Settings button is pressed there, and pressing it again (or Escape) returns to the view you came from. `ConcivInit.id` names a widget: a named widget keeps its history and its browser tab id across a reload of the page (conciv's own mounts are named `conciv`).
