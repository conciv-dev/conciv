---
'@conciv/cli': patch
---

The conciv hub keeps no MCP session, so an agent idle for more than 30 minutes no longer gets "The MCP server answered HTTP 404." on every later call.
