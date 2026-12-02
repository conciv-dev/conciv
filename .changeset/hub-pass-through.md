---
'@conciv/cli': patch
---

The hub (`conciv mcp serve`) forwards to each engine's own MCP server instead of calling its internal RPC, so a hub of any version works with any engine that writes an MCP address. It serves `execute_typescript`, `discover_tools` and `wait_jobs` with the engine's own descriptions and input schemas, forwards each call unchanged to the engine that holds the `tab` (or the first running engine when there is none), and returns the engine's answer unchanged. `list_tabs` merges the tabs of every running engine. An engine whose MCP address is not on this machine, or that speaks a newer hub protocol, is listed as unreachable. The hub no longer pastes finished results into later replies and no longer serves MCP tasks: a script still running answers its job id, and `wait_jobs` reads it.
