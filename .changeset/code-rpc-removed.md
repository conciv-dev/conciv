---
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/backend-test-utils': patch
---

The engine's `code.describe`, `code.execute` and `code.discover` RPC procedures are removed: the hub and every outside agent reach code mode through the engine's own MCP server (`/api/mcp`). The test kit's `engine.outside()` now calls that MCP server too, the way the hub does.
