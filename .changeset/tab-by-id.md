---
'@conciv/backend-app-api': minor
'@conciv/backend-plugin-api': minor
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/skills': patch
---

A tool that runs in a browser tab finds its page by tab id: the tab its input names, else the tab the call came from (`context.browserTabId`), whatever session that page shows; with neither, the open tab the user focused last. `Tab.Interface` gains `byId(tabId)` (fails `tab.NOT_OPEN`) and `latest()` (fails `tab.NONE_OPEN`), and the plugin API's `ctx.browserTabs` gains `byId`.
