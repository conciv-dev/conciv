---
'@conciv/cli': patch
'@conciv/backend-defaults': patch
'@conciv/home': patch
'@conciv/harness': patch
'@conciv/protocol': patch
'@conciv/errors': patch
---

The hub is a pass-through: `conciv mcp serve` forwards `list_tabs`, `execute_typescript`, `discover_tools` and `wait_jobs` unchanged to the engine that holds the tab, through that engine's own MCP, so any hub version works with any engine. The engine's `/api/mcp` lists one engine-wide tool set without opening a session, takes an optional `tab` on its code mode tools, adds `list_tabs`, and answers a script still running after 10 s with the same `{job, status, wait}` for every caller. Engines record `mcpUrl` and `hubProtocol` in the home registry; the hub refuses an off-machine address and lists a newer protocol as unreachable with the update command. Agents are registered as `npx -y @conciv/cli@latest mcp serve --agent <agent>`. The `code.*` RPC procedures are removed.
