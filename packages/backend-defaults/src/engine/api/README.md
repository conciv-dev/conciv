# backend-defaults/src/engine/api

## Purpose

The engine's HTTP surface besides the login: the MCP endpoint that serves the sandboxed TypeScript runner (`mcp.ts`, MCP wiring only: the tool definitions and the route), the run of one MCP call in one session (`call-session.ts`), the tool descriptions (`mcp-descriptions.ts`), the open tab rows (`tab-rows.ts`), the widget host page (`widget-page.ts`), the reading of a call's origin (`call-trace.ts`), and the oRPC router ([./rpc/README.md](./rpc/README.md)).

## Invariants

- `/api/mcp` lists one engine-wide tool set with no session: `engineCatalog` (`../runtime/tool-catalog.ts`) is the built-in sandbox capabilities plus `Tool.Service.snapshot` with the default agent's rules, each failing `ai.NO_TAB` outside a tab; `execute_typescript`'s description is built from it. `execute_typescript`, `discover_tools` and `wait_jobs` take an optional `tab` in their one input schema, and `list_tabs` (rows from `tab-rows.ts`, `{tab}` lists only that tab; a row carries the project's `instructions` when the engine has a system prompt, the greeting the old hub prepended to its first reply per tab) is always offered. Building the list opens no session and writes no row.
- A call resolves its session once (`callSession`): its `tab`, which must have an open browser tab on this engine or the call fails `ai.TAB_NOT_OPEN`; else the session header, else the harness session id header, else the project's external row, created only when a call runs. `runInSession` then opens that session's code runner with that session's rules and runs the call; a capability the session lacks fails `ai.TOOL_NOT_IN_SESSION`, naming the tab and pointing to `discover_tools` with it.
- Admission is main's: a hub-origin call is refused first when its agent is disconnected; a call into a session then asks the session's Allow (`admitOutside`). `execute_typescript` asks inside its code-mode job, so a slow Allow hands off after 10 s like a slow script; `discover_tools` and direct tools ask before they run; `wait_jobs` and `list_tabs` check only the disconnect, as the old hub's `jobs.wait` and tab reads did; a hub-origin `wait_jobs` therefore sees only the jobs hub calls started (`waitSessionJobs`).
- A present but invalid session header is an HTTP 400.
- The MCP endpoint answers 403 'forbidden host' when the host is not a loopback name (DNS rebinding protection); auth stays with the engine gate.
- An outside run (hub origin, no `tab` and no session header) gets every capability that is not a direct plugin tool answering `ai.NO_TAB`.
- A sandbox result that fails `ExecuteResultSchema` becomes 'the sandbox returned an unreadable result'; error codes are decoded only when the run declared them.
- The widget page serves only the bundle file and chunk names matching its schema.
