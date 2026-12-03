---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
---

The engine's MCP server can serve the hub itself: `execute_typescript`, `discover_tools` and `wait_jobs` take an optional `tab` for every caller, `list_tabs` lists the open tabs with their instructions, and `wait_jobs` reads a script's result on one code path whoever calls. The tool names live once, in `@conciv/protocol/execute-schemas`.
