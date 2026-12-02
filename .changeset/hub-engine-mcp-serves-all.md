---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/plugin-page': patch
---

The engine's MCP server answers the hub itself: `execute_typescript` and `discover_tools` take a `tab`, `list_tabs` lists the open tabs with their instructions, and `wait_jobs` reads the result of a script or queued page list the hub started. A script still running after 10 seconds answers one structured shape for every caller: its job id, `status: 'running'` and the `wait_jobs` call that reads it.
