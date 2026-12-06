---
'@conciv/client': patch
'@conciv/plugin-design': patch
'@conciv/app': patch
---

`makeQueryUtils` takes any oRPC client router, so a plugin builds query and mutation options for the engine procedures it calls; `InfiniteData` and `QueryFunctionContext` are exported. The Figma key settings, the session picker's pages and the quick terminal's Split pane read and write through those options, and a new search index version refreshes the picker's search.
