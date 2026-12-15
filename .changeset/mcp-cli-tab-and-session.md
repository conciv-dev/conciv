---
'@conciv/backend-defaults': minor
'@conciv/cli': minor
'@conciv/errors': minor
'@conciv/protocol': minor
---

A call names its page and its session apart. The MCP tools (`execute_typescript`, `discover_tools`, `wait_jobs`, direct tools, `list_tabs`) and the stdio hub take `tab`, a browser tab id (`tab_...`), and `session`, a session id (`ses_...`): what used to pass a session id as `tab` passes it as `session`. A call with a `tab` acts on that open page whatever chat it shows, in the caller's own session unless it names one. `list_tabs` page rows carry `tab`, session rows carry `session`, and a page whose panel never opened is listed with its tab id; an unauthorized page is listed with no id. The CLI takes `--tab <tab id>` and `--session <session id>` and sends them as headers, and `tabs.list` takes an optional `tabId`. `ai.TAB_NOT_YOURS` is renamed `ai.SESSION_NOT_YOURS`.
