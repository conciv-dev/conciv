---
'@conciv/cli': patch
'@conciv/backend-defaults': patch
---

`conciv init`, `conciv mcp connect` and the widget's Connect register the hub as `npx -y @conciv/cli@latest mcp serve --agent <agent>`, with no version pinned, since the hub now works with any engine version.
