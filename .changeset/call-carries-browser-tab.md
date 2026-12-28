---
'@conciv/types': patch
'@conciv/protocol': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
---

A tool call carries the browser tab it was sent from: `Tool.Caller`, `Tool.Context`, `ToolRequest` and `Tool.Snapshot.execute`'s input gain `browserTabId: BrowserTabId | null`, copied wherever the caller's `origin`, `client` and `clientSession` are, and kept on a job's recovery caller (a saved row without it reads `null`).
