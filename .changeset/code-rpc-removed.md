---
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/backend-test-utils': patch
'@conciv/client': patch
---

The engine's `code.describe`, `code.execute` and `code.discover` RPC procedures are removed, with `jobs.list`'s `toolCallIds` and the capability call ids (`calls`) of a code result: the hub and every outside agent reach code mode through the engine's own MCP server (`/api/mcp`). A script still running after 10 seconds now answers every caller the same structured `{job, status: 'running', wait}`. The test kit's `engine.outside()` calls that MCP server too, the way the hub does.

A hub call that names a `tab`, or only lists the tools, no longer adds an empty "started externally" session to the list: the engine mints its external session only when a block runs there.
