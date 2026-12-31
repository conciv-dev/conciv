# cli/src

## Overview

The `conciv` CLI, routed with `@bomb.sh/router` (`main.ts`, `run.ts`). Five top-level commands: `init`, which sets up a
project (see [init/README.md](./init/README.md)), `tools`, which inspects and drives a running conciv engine over oRPC,
`auth`, which logs browsers in and manages the trusted ones, `mcp`, which connects outside agents to conciv and runs the
MCP server they use (`hub.ts`), and `plugin`, which calls a plugin's RPC methods on the running engine. Every engine
call goes through the typed oRPC client from `@conciv/client` (`makeRpcClient`). A parse failure becomes one JSON error
envelope with a suggested fix.

## Invariants

- The CLI carries no tool declarations of its own: `conciv tools` builds its commands from the running engine's
  registry catalog (`registry.catalog`), one group per tool-name prefix (`page_snapshot` is `page snapshot`) plus the
  fixed `tabs` command, which asks each live engine's own MCP `list_tabs` (`engine-read.ts`, the hub's loopback check
  and answer parsing), so it prints the rows an agent reads, unauthorized pages included; every group verb calls `registry.invoke` (`tools.ts`), sending `CONCIV_SESSION_ID` (set by the engine for the chat agent's CLI process) as `agentSession`. With no engine running, `conciv tools ...`
  (help included) fails with the `No conciv dev server` envelope.
- Engine lookup (`engine-origin.ts`): with `--tab`, the live engine whose core tab list (`tabs.list` with that `tabId`)
  has the page open, whatever session it shows; with `--session`, the one whose `tabs.list` with that `sessionId` has a
  tab of it open; else a user failure naming the id; otherwise `CONCIV_PORT`, `.conciv/server.json` in cwd or an ancestor, the most recently
  registered live engine in the home db (`CONCIV_HOME`), then port 5173. The home db is checked with 300 ms
  (`PROBE_MS`), and engines that stayed silent are asked once more with `ENGINE_READ_MS` (2 s) before the CLI reports
  `<root> did not answer (<error>)` (`engine-read.ts`).
- Who calls is one oRPC client context (`whoCalls` in `request.ts`), handed to `makeRpcClient` as every call's
  default; the client's `callHeaders` turns it into headers. A call sends `x-conciv-session-id` from `--session`, else `CONCIV_SESSION_ID` (the chat agent's own CLI), else,
  when it is not an outside call, the resolved session; an outside call sends none, so the engine runs it in the
  caller's own session and never in the chat a page shows. A call's own page is the page its socket shows and an
  outside caller has none, so `--tab` rides the call's own input (`tabId` on `registry.invoke`, `tools.ts`) and the
  engine runs its in-tab tools on that page.
- Outside calls ask first: a `--tab` or `--session` call, one to an engine found through the home db, or one run
  inside an agent (a harness whose `hub.shellEnv` is set in the CLI's env: `CLAUDECODE`, `CODEX_THREAD_ID`,
  `GEMINI_CLI`, `OPENCODE`) with no `CONCIV_SESSION_ID`, carries `x-conciv-origin: hub` and `x-conciv-client: <agent>`,
  where the agent is the first such harness, else `terminal`, so the engine asks the user for Allow and refuses a
  disconnected agent (`request.ts`). Run inside an agent, it also sends that agent's `hub.sessionEnv` value
  (`CLAUDE_CODE_SESSION_ID`, `CODEX_THREAD_ID`, `OPENCODE_SESSION_ID`) as `x-conciv-harness-session-id`, so the call
  runs in the agent's own conciv session, the one its MCP calls run in. `conciv plugin call` and `conciv auth link` send none of these
  headers: the terminal calls as the owner.
- `conciv mcp serve --agent <agent>` is the stdio MCP server each harness's `hub.add` installs, as
  `npx --prefix <home>/npx -y @conciv/cli@latest mcp serve --agent <agent>` (`hubServeArgv`,
  `@conciv/harness/init/hub`), under the server name `conciv`. Every call it forwards carries a harness session id as
  `x-conciv-harness-session-id`, built per call: the agent's `hub.sessionMeta` read on that call's `_meta` (Codex's
  `x-codex-turn-metadata.session_id`, opencode's `ai.opencode/sessionID`), else its `hub.sessionEnv` at start-up
  (Claude Code's `CLAUDE_CODE_SESSION_ID`), else one id the process makes at start-up. The engine runs a call that
  names no session in the conciv session of that id and keeps the id on every job a call starts, so each agent
  conversation's `wait_jobs` reads only its own jobs, and one hub process with no id of its own keeps one session. It is a
  pass-through (`hub.ts`): it offers four fixed tools, `list_tabs`, `execute_typescript`, `discover_tools` and
  `wait_jobs` (`HUB_TOOLS`, its own descriptions and input schemas; `tools/list` reads no engine). It sends
  `instructions` (`HUB_INSTRUCTIONS`: what the tools are for and the order to call them) when a session opens, and
  `tools/list` marks every tool `_meta: {'anthropic/alwaysLoad': true}`, so Claude Code loads them up front instead of
  deferring them behind its tool search. A call goes,
  arguments unchanged, to the engine that holds its `tab` (a `BrowserTabId`, the page) or its `session` (a `SessionId`)
  (found by `list_tabs` with that `tab` or `session` on each usable engine, which answers a row for a session it holds
  even after its page closed, `state: 'closed'`, so `wait_jobs` with the session reaches the engine after the user
  closed the page: `HUB_TAB_NOT_OPEN` when none holds it, `TAB_LOOKUP_FAILED` naming every engine it could not ask (unreachable, unusable, or failing the lookup) when none it
  asked holds it, which it answers only after asking every engine whose lookup failed a second time, and which states
  that the call was never sent so the caller can send it again, `NO_ENGINE_RUNNING` when no engine runs,
  `TAB_ON_TWO_ENGINES` when two do). With neither it goes to the only usable engine, to act outside any tab;
  `TAB_NEEDED` when more than one runs. The engine's result comes back unchanged. Each call opens its own MCP client
  and closes it after; it has no timeout (an Allow may take any time), progress comes back through the client's
  `onprogress`, and the agent's cancel (`notifications/cancelled`) aborts the call's own request signal on the one
  server `serveStdio` pins for the connection, which aborts its engine request, so the engine stops it and takes its
  Allow card away, and the hub sends no answer to the cancelled call.
  `list_tabs` with neither `tab` nor `session` asks every usable engine and concatenates their `structuredContent.tabs` (each row as the
  engine wrote it, the project's `instructions` included), plus under `unreachable` the engines it cannot use and
  each engine whose answer was not a tab list, with that answer's text (an agent the engine refuses, such as a
  disconnected one). The hub validates only `tab` and `session`.
- An engine is usable when `/health` answers its row id (`checkEngines`), its row records a loopback `mcpUrl` and its
  `hubProtocol` is not above the hub's (`HUB_PROTOCOL`, `@conciv/home`); otherwise it is listed as unreachable with the
  reason (`NO_MCP_URL`, `MCP_NOT_LOOPBACK`, `HUB_PROTOCOL_NEWER` naming both numbers and the update command), and a
  call with no usable engine is answered `NO_USABLE_RUNNER` naming each one and why.
- The hub re-sends a call only when it never ran: a connection refused (`ECONNREFUSED`) or a `401` (an engine
  restarted with a new token) is sent once more after the engines are read again; any other failure is answered as
  `CALL_FAILED` and never re-sent, since the block may already have acted on a page; a re-sent call that fails again is answered `CALL_RESENT_FAILED`.
- `conciv mcp disconnect` revokes like the widget's: the disconnect it records in the home db voids every running
  engine's outside Allow (`mcp.ts`, `@conciv/harness/init/hub`).
- Errors: oRPC-defined errors, 4xx responses and an `APPROVAL_DENIED` refusal are taken as the engine's answer, and the
  rejection carries that engine error's status. A cli catalog failure under status 500 becomes a `user` failure, one at
  500 or above an `unexpected` one; either keeps its own message and its own `fix` as the hint, with no stack. The
  bug-report hint is the fallback, never a replacement: an `unexpected` catalog failure that carries no `fix` of its own
  takes it, and so does a failure that is no catalog error at all. Network failures read
  `No conciv dev server on <host>.` (`request.ts`, `failure.ts`). Unknown commands and flags name the closest match
  (`arguments.ts`).
- Output: results print as one JSON envelope on stdout, except `logs`, `logs query` and `logs fields`, which in a
  terminal without `--json` print a table (rows: time, level by colour, service, message and the set columns and data
  as `key=value`, cut to the terminal width; groups: keys, bucket, count; fields: field or value with count;
  `logs-view.ts`). Errors in a terminal without `--json` print through clack on stderr: the message, then evlog's
  detail lines; a failure that carries a `where` with its `position`..`end` (`logs query`, `logs fields`) adds the
  predicate and a caret under that span first (`envelope.ts`). With `--json` or a stdout that is not a terminal,
  errors print as the envelope; a `LOGS_WHERE` error there carries `position` and `end`.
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
