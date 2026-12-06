---
'@conciv/cli': patch
'@conciv/backend-defaults': patch
'@conciv/home': patch
'@conciv/harness': patch
'@conciv/protocol': patch
'@conciv/errors': patch
---

The hub is a pass-through: `conciv mcp serve` offers four fixed tools (`list_tabs`, `execute_typescript`, `discover_tools`, `wait_jobs`) and forwards each call to the engine that holds the tab, through that engine's own MCP, so any hub version works with any engine. A call with no tab runs outside any tab when one dev server runs and is refused with `TAB_NEEDED` when several do. The hub has no request timeout (an Allow may take any time), and an agent's cancel stops the call on the engine and takes its Allow card away. The engine's `/api/mcp` lists one engine-wide tool set without opening a session, adds `list_tabs`, and answers a script still running after 10 s with the same `{job, status, wait}` for every caller. Engines record `mcpUrl` and `hubProtocol` in the home registry; the hub refuses an off-machine address and lists a newer protocol as unreachable with the update command. The `code.*` RPC procedures are removed.

There is one conciv MCP server in every agent, named `conciv` (was `conciv-hub`), registered as `npx --prefix <conciv home>/npx -y @conciv/cli@latest mcp serve --agent <agent>`. The Claude Code plugin no longer ships an MCP bridge and the engine no longer writes `.conciv/mcp-endpoint.json`; the hub sends Claude Code's session id itself. Remove an old entry once by hand: `claude mcp remove -s user conciv-hub` (the same per agent).
