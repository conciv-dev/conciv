---
'@conciv/client': patch
'@conciv/plugin-design': patch
'@conciv/app': patch
---

`makeRouterUtils` builds query and mutation options over any oRPC client router (`makeQueryUtils` is it over the engine client), so a plugin builds them for the engine procedures it calls. The Figma key settings, the session picker's pages and the quick terminal's Split pane read and write through those options, and a new search index version refreshes the picker's search.
