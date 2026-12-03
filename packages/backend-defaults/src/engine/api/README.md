# backend-defaults/src/engine/api

## Purpose

The engine's HTTP surface besides the login: the MCP endpoint that serves the sandboxed TypeScript runner (`mcp.ts`), the widget host page (`widget-page.ts`), the reading of a call's origin (`call-trace.ts`), and the oRPC router ([./rpc/README.md](./rpc/README.md)).

## Invariants

- `/api/mcp` runs every block through `openCodeSession` (`mcp.ts`), so a block runs, is capped and is mirrored into the session's chat the same way for every caller. `execute_typescript`, `discover_tools` and `wait_jobs` take one input schema each, with an optional `tab` for every caller; a chat call simply does not send it. Every tool passes `gated`: `discover_tools` and the direct tools ask the outside-agent consent before they run, while `execute_typescript` and `wait_jobs` check only that the hub agent is connected and `execute_typescript` asks the consent inside its job, so a slow Allow hands off at 10 s instead of dying with the request. A script still running after 10 s answers its job id and the `wait_jobs` call that reads it. Page queues are not jobs `wait_jobs` reads.
- A hub call with no session header works in the project's external session, but that row is minted only when a block runs there (`execute_typescript` with no `tab`, or a direct tool): listing the tools, or calling into a `tab`, adds no session to the list (`claimableExternalRow`, `sessions/session-rows.ts`).
- A present but invalid session header is an HTTP 400.
- The MCP endpoint answers 403 'forbidden host' when the host is not a loopback name (DNS rebinding protection); auth stays with the engine gate.
- Every hub-origin call is refused first when the calling agent is disconnected; an outside run (hub origin, no session header) gets every capability that is not a direct plugin tool answering `ai.NO_TAB`.
- A sandbox result that fails `ExecuteResultSchema` becomes 'the sandbox returned an unreadable result'; error codes are decoded only when the run declared them.
- The widget page serves only the bundle file and chunk names matching its schema.
