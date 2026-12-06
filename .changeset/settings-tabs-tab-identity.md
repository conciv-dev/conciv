---
'@conciv/app': patch
'@conciv/errors': patch
'@conciv/unplugin': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
'@conciv/ui-kit-system': patch
---

Settings keep the session header and the session tabs at the bottom, with the view you opened them from selected, so Tab reaches it and pressing it returns to that view; the Settings link is marked as the current page there, and following it again (or Escape) returns to the view you came from. `ConcivInit.id` names a widget: a named widget keeps its history and its browser tab id across a reload of the page (conciv's own mounts are named `conciv`).

`@conciv/ui-kit-system` exports `buttonClass`, the kit button's look for any element (a router link), and `ConfirmDialog` takes a `cancel` render prop that renders its Cancel as another element.
