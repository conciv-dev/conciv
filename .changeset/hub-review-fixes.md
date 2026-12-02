---
'@conciv/cli': patch
'@conciv/errors': patch
---

The hub advertises each engine tool's input schema as the engine gives it, and refuses an engine whose MCP address is not the address its `/health` identity check answered on. `conciv tools tabs` lists tabs through the engines' own MCP `list_tabs`, the same way the hub does.
