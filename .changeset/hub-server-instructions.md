---
'@conciv/cli': patch
---

The hub sends MCP server instructions on `initialize` and `server/discover`: what its tools are for and the order to call them (`list_tabs`, then `discover_tools` and `execute_typescript` with that tab, `wait_jobs` for background jobs). It no longer advertises empty resource and prompt lists it never served.
