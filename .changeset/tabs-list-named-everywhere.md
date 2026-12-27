---
'@conciv/errors': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-viewport': patch
'@conciv/app': patch
---

Every error that asks an agent to list the browser tabs now names both listings, `browser_tabs.list` in the chat and `list_tabs` over MCP, because an outside agent has only the second. The tanstack and viewport plugins and the core tab errors said `browser_tabs.list` alone; the fragment they share now lives once, as `TABS_LIST_TOOLS` in `@conciv/errors` beside the tab catalog.
