# cli/src

## Overview

The `conciv` CLI, routed with `@bomb.sh/router` (`main.ts`, `run.ts`). Five top-level commands: `init`, which sets up a
project (see [init/README.md](./init/README.md)), `tools`, which inspects and drives a running conciv engine over oRPC,
`auth`, which logs browsers in and manages the trusted ones, `mcp`, which connects outside agents to conciv and runs the
MCP server they use (`hub.ts`), and `plugin`, which calls a plugin's RPC methods on the running engine. Every engine
call but the hub's goes through the typed oRPC client from `@conciv/client` (`makeRpcClient`); the hub uses the
engine's MCP server. A parse failure becomes one JSON error
envelope with a suggested fix.

## Invariants

- The CLI carries no tool declarations of its own: `conciv tools` builds its commands from the running engine's
  registry catalog (`registry.catalog`), one group per tool-name prefix (`page_snapshot` is `page snapshot`) plus the
  fixed `tabs` command; every group verb calls `registry.invoke` (`tools.ts`), sending `CONCIV_SESSION_ID` (set by the engine for the chat agent's CLI process) as `agentSession`. With no engine running, `conciv tools ...`
  (help included) fails with the `No conciv dev server` envelope.
- Engine lookup (`engine-origin.ts`): with `--tab`, the live engine whose core tab list (`tabs.list`) has the tab open, else a user
  failure naming the tab; otherwise `CONCIV_PORT`, `.conciv/server.json` in cwd or an ancestor, the most recently
  registered live engine in the home db (`CONCIV_HOME`), then port 5173. The home db is checked with 300 ms
  (`PROBE_MS`), and engines that stayed silent are asked once more with `ENGINE_READ_MS` (2 s) before the CLI reports
  `<root> did not answer (<error>)` (`engine-read.ts`).
- Outside calls ask first: a `--tab` call, or one to an engine found through the home db, carries `conciv-origin: hub`
  and `conciv-client: <agent>`, where the agent is the first harness whose `hub.shellEnv` is set in the CLI's env
  (`CLAUDECODE`, `CODEX_THREAD_ID`, `GEMINI_CLI`, `OPENCODE`), else `terminal`, so the engine asks the user for Allow
  and refuses a disconnected agent (`request.ts`). `conciv plugin call` and `conciv auth link` send none of these
  headers: the terminal calls as the owner.
- `conciv mcp serve --agent <agent>` is the stdio MCP server each harness's `hub.add` installs (`hubServeCommand` in
  `@conciv/harness/init/hub`, the one owner of the command, also used by the engine's connect and the update hint: `npx -y @conciv/cli@latest mcp serve --agent <agent>`; plain `npx -y` starts from npm's cache and still sees a new
  `latest` through one quick revalidation, which `--prefer-offline` would skip). It is a pass-through (`hub.ts`): it
  offers exactly four tools, `execute_typescript`, `discover_tools` and `wait_jobs` (each with an optional `tab`) and
  `list_tabs`, and talks to each engine only through the engine's own MCP server at the `mcpUrl` its home db row
  names, with TanStack's MCP client (`createMCPClient`, one client per `mcpUrl` held in an Effect `RcMap` that connects on first use, closes after 5 idle minutes and is dropped on any failure, which negotiates the newest protocol both sides speak:
  `versionNegotiation: {mode: 'auto'}`) and the `conciv-origin: hub` and `conciv-client: <agent>` headers. The three tab
  tools take their description and input schema from the engine's `tools/list` at start (one built-in sentence each when no engine answers); the hub validates only `tab`, forwards the arguments unchanged
  to the engine that holds the tab, looked up on every call by `tabOwner` (`engine-read.ts`, the one lookup
  `conciv tools --tab` uses too: the engine whose `list_tabs` with that `tab` does not answer `isError`), or to the
  first usable engine when there is no tab and returns the engine's result
  unchanged; the agent's cancellation aborts the forwarded call (the server tool's `abortSignal`). The engine's MCP
  server sends no progress notifications, so there is none to relay. `list_tabs` asks every usable engine's
  `list_tabs` and concatenates their `content` blocks unread, plus one `unreachable: <root> (<error>)` text block per
  engine it could not use; `conciv tools tabs` prints the same blocks (`makeEngineReach` in `engine-read.ts`). A
  script still running after 10 s
  answers the engine's `{job, status: 'running', wait}`; the agent reads it with `wait_jobs`. A tab open nowhere
  answers `tab <id> is not open in any of the <n> running conciv dev servers` only when every engine answered; otherwise the reply
  names each engine that did not answer and runs nothing.
- The hub uses an engine only when its row passed the home db's `/health` identity check (`checkEngines`), its `mcpUrl`
  is on loopback (`127.0.0.1`, `localhost`, `::1`) and has the same origin as its `apiBase` (the address `/health`
  answered on), and its `hubProtocol` is not above `HUB_PROTOCOL`
  (`@conciv/home`); any other engine is listed under `unreachable` with the reason, a newer protocol naming both
  numbers and the command that updates the hub. A row with no `mcpUrl` (an engine from before the pass-through) is
  listed as too old (`HUB_ENGINE_TOO_OLD`).
- The hub re-sends a call only when it never reached the engine: connecting failed (`MCPConnectionError`) because the
  connection was refused (`ECONNREFUSED` in its cause chain) or the engine answered 401 (an engine restarted with a new
  token). It is then sent once more after a fresh pick (one `Effect.retry`). Any other failure, a dropped connection
  included, is never re-sent, since the block may already have acted on a page (`hub.ts`).
- `conciv mcp disconnect` revokes like the widget's: the disconnect it records in the home db voids every running
  engine's outside Allow (`mcp.ts`, `@conciv/harness/init/hub`).
- Errors: oRPC-defined errors, 4xx responses and an `APPROVAL_DENIED` refusal become user failures with no stack or
  bug hint; network failures read `No conciv dev server on <host>.`; any other error is 'unexpected' with a bug-report
  hint (`request.ts`, `failure.ts`). Unknown commands and flags name the closest match (`arguments.ts`).
- Option flags accept camelCase and kebab-case; toggles accept `--x` and `--no-x`; arguments after `--` are not bound;
  `-h`/`--help` and `-v`/`--version` are claimed anywhere in argv, and only the root supports version.

## Side Effects

- `bin.ts` sets `NO_COLOR=1` when stdout is not a TTY and `FORCE_COLOR` is unset, and sets `process.exitCode`.
- Reads `CONCIV_PORT`, `CONCIV_SESSION_ID`, `.conciv/server.json` walking up from cwd and the home db.
- `conciv mcp serve` serves on stdio until stdin ends; `conciv mcp connect` / `disconnect` run the agent CLI's own
  `hub.add` / `hub.remove` and write the home db.
- `conciv init` writes files and installs packages.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/cli` from the repo root (turbo builds the package and its
  dependencies first)
